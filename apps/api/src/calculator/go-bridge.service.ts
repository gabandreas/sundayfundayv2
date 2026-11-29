import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ChildProcessWithoutNullStreams, execFile, spawn } from 'child_process';
import { accessSync, chmodSync, constants, copyFileSync, existsSync } from 'fs';
import { join } from 'path';
import * as readline from 'readline';
import { promisify } from 'util';
import {
  CashRadarRequest,
  CashRadarResult,
  CutoffSimulateRequest,
  CutoffSimulateResult,
  ExecutiveHorizonRequest,
  ExecutiveHorizonResult,
  PaydayPlaybookRequest,
  PaydayPlaybookResult,
  TimelineSimulateRequest,
  TimelineSimulateResult,
  WalletGuardRequest,
  WalletGuardResult,
  buildCashRadarTs,
  buildExecutiveHorizonTs,
  buildPaydayPlaybookTs,
  evaluateWalletGuardTs,
  simulateCutoffTs,
  simulateTimelineTs,
} from './hybrid-engine';
import {
  AllocationOptRequest,
  AllocationOptResult,
  AnomalyRequest,
  AnomalyResult,
  DebtOptRequest,
  DebtOptResult,
  DoctorAuditRequest,
  DoctorAuditResult,
  EnvelopesRequest,
  EnvelopesResult,
  ForecasterRequest,
  ForecasterResult,
  FormulaSuiteRequest,
  FormulaSuiteResult,
  GoalBacksolveRequest,
  GoalBacksolveResult,
  IntelligenceBatchRequest,
  IntelligenceBatchResult,
  LifeEnergyRequest,
  LifeEnergyResult,
  MonteCarloRequest,
  MonteCarloResult,
  NetWorthRequest,
  NetWorthResult,
  NotifierRequest,
  NotifierResult,
  PaycycleHorizonRequest,
  PaycycleHorizonResult,
  PortfolioAnalyzeRequest,
  PortfolioAnalyzeResult,
  ReconcilerParseRequest,
  ReconcilerParseResult,
  RouteTxRequest,
  RouteTxResult,
  RulesMatchRequest,
  RulesMatchResult,
  SplitSimplifyRequest,
  SplitSimplifyResult,
  StatementDiffRequest,
  StatementDiffResult,
  TaxEstimateRequest,
  TaxEstimateResult,
  WaterfallConfigRequest,
  WaterfallConfigResult,
  TripOptimizeRequest,
  TripOptimizeResult,
  analyzePortfolioTs,
  diffStatementItemsTs,
  computeLifeEnergyTs,
  computeNetWorthTs,
  computePaycycleHorizonTs,
  estimateAnnualTaxTs,
  evaluateAnomaliesTs,
  evaluateConfiguredWaterfallTs,
  evaluateEnvelopesTs,
  evaluateFormulaSuiteTs,
  evaluateNotificationsTs,
  matchTransactionRulesTs,
  optimizeAllocationFrontierTs,
  optimizeDebtPayoffTs,
  optimizeTripBudgetTs,
  parseStatementBatchTs,
  routeTransactionToPaycycleTs,
  runDoctorAuditTs,
  runForecastTs,
  runIntelligenceBatchTs,
  runMonteCarloTs,
  simplifyGroupDebtsTs,
  solveGoalTargetTs,
} from './erp-engines';

const execFileAsync = promisify(execFile);

export type HybridEngineSource = 'GO_BINARY' | 'TS_MIRROR';

export type WithEngineMeta<T> = T & {
  engineSource: HybridEngineSource;
};

interface PendingWorkerRequest {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: NodeJS.Timeout;
}

@Injectable()
export class GoBridgeService implements OnModuleDestroy {
  private readonly logger = new Logger(GoBridgeService.name);
  private resolvedBinPath: string | null | undefined = undefined;

  private workerProc: ChildProcessWithoutNullStreams | null = null;
  private workerRl: readline.Interface | null = null;
  private workerSeq = 0;
  private readonly pendingWorker = new Map<string, PendingWorkerRequest>();
  private idleShutdownTimer: NodeJS.Timeout | null = null;

  onModuleDestroy(): void {
    this.shutdownWorker();
  }

  private shutdownWorker(): void {
    if (this.idleShutdownTimer) {
      clearTimeout(this.idleShutdownTimer);
      this.idleShutdownTimer = null;
    }
    if (this.workerRl) {
      try {
        this.workerRl.close();
      } catch {}
      this.workerRl = null;
    }
    if (this.workerProc) {
      try {
        this.workerProc.kill();
      } catch {}
      this.workerProc = null;
    }
    for (const [id, pending] of this.pendingWorker.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Go worker shut down'));
      this.pendingWorker.delete(id);
    }
  }

  private scheduleIdleShutdown(): void {
    if (this.idleShutdownTimer) {
      clearTimeout(this.idleShutdownTimer);
    }
    const idleMs = process.env.JEST_WORKER_ID ? 1500 : 30_000;
    this.idleShutdownTimer = setTimeout(() => {
      if (this.pendingWorker.size === 0) {
        this.shutdownWorker();
      }
    }, idleMs);
    this.idleShutdownTimer.unref?.();
  }

  private ensureWorker(binPath: string): ChildProcessWithoutNullStreams | null {
    if (this.workerProc && !this.workerProc.killed && this.workerProc.stdin.writable) {
      return this.workerProc;
    }

    try {
      const proc = spawn(binPath, ['-cmd', 'worker'], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      proc.unref?.();

      const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        try {
          const parsed = JSON.parse(line) as {
            id?: string;
            ok?: boolean;
            result?: unknown;
            error?: string;
          };
          if (!parsed.id) return;
          const pending = this.pendingWorker.get(parsed.id);
          if (!pending) return;
          this.pendingWorker.delete(parsed.id);
          clearTimeout(pending.timer);
          if (parsed.ok) {
            pending.resolve(parsed.result);
          } else {
            pending.reject(new Error(parsed.error || 'Go worker command failed'));
          }
          if (this.pendingWorker.size === 0) {
            this.scheduleIdleShutdown();
          }
        } catch (parseErr) {
          this.logger.warn(`Failed parsing Go worker stdout line: ${String(parseErr)}`);
        }
      });

      const handleWorkerDown = (reason: string) => {
        if (this.workerProc === proc) {
          for (const [id, pending] of this.pendingWorker.entries()) {
            clearTimeout(pending.timer);
            pending.reject(new Error(reason));
            this.pendingWorker.delete(id);
          }
          try {
            rl.close();
          } catch {}
          this.workerRl = null;
          this.workerProc = null;
        }
      };

      proc.on('error', (err) => handleWorkerDown(`Go worker error: ${err.message}`));
      proc.on('exit', (code, signal) =>
        handleWorkerDown(`Go worker exited (code=${code}, signal=${signal})`),
      );
      proc.stderr.on('data', () => {
        // Drain stderr so pipe never blocks
      });

      this.workerProc = proc;
      this.workerRl = rl;
      this.scheduleIdleShutdown();
      return proc;
    } catch {
      return null;
    }
  }

  private runViaWorker<TReq, TRes>(binPath: string, cmd: string, payload: TReq): Promise<TRes> {
    return new Promise<TRes>((resolve, reject) => {
      const proc = this.ensureWorker(binPath);
      if (!proc) {
        reject(new Error('Failed to start persistent Go worker'));
        return;
      }

      if (this.idleShutdownTimer) {
        clearTimeout(this.idleShutdownTimer);
        this.idleShutdownTimer = null;
      }

      const id = `req-${++this.workerSeq}`;
      const timer = setTimeout(() => {
        if (this.pendingWorker.has(id)) {
          this.pendingWorker.delete(id);
          reject(new Error(`Go worker '${cmd}' timed out after 2500ms`));
          this.shutdownWorker();
        }
      }, 2500);
      timer.unref?.();

      this.pendingWorker.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });

      try {
        proc.stdin.write(`${JSON.stringify({ id, cmd, payload })}\n`);
      } catch (writeErr) {
        clearTimeout(timer);
        this.pendingWorker.delete(id);
        reject(writeErr);
      }
    });
  }

  private resolveBinaryPath(): string | null {
    if (this.resolvedBinPath !== undefined) {
      return this.resolvedBinPath;
    }

    const candidates = [
      process.env.GO_ENGINE_BIN,
      ...(process.platform === 'linux'
        ? [
            join(process.cwd(), 'bin', 'go-engine-linux'),
            join(process.cwd(), 'apps', 'api', 'bin', 'go-engine-linux'),
            join(__dirname, '..', '..', '..', 'bin', 'go-engine-linux'),
            join(__dirname, '..', '..', 'bin', 'go-engine-linux'),
          ]
        : []),
      join(process.cwd(), '..', 'go-engine', 'bin', process.platform === 'win32' ? 'go-engine.exe' : 'go-engine'),
      join(process.cwd(), 'apps', 'go-engine', 'bin', process.platform === 'win32' ? 'go-engine.exe' : 'go-engine'),
      join(__dirname, '..', '..', '..', '..', 'go-engine', 'bin', process.platform === 'win32' ? 'go-engine.exe' : 'go-engine'),
      join(process.cwd(), '..', 'go-engine', 'bin', process.platform === 'win32' ? 'erp-engine.exe' : 'erp-engine'),
      join(process.cwd(), 'apps', 'go-engine', 'bin', process.platform === 'win32' ? 'erp-engine.exe' : 'erp-engine'),
    ].filter((p): p is string => Boolean(p));

    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        if (process.platform === 'linux') {
          try {
            accessSync(candidate, constants.X_OK);
            this.resolvedBinPath = candidate;
            return candidate;
          } catch {
            // Read-only bundle or missing +x in serverless container -> stage to /tmp once
            const tmpBin = '/tmp/go-engine-linux';
            try {
              if (!existsSync(tmpBin)) {
                copyFileSync(candidate, tmpBin);
              }
              chmodSync(tmpBin, 0o755);
              this.resolvedBinPath = tmpBin;
              return tmpBin;
            } catch {
              // Ignore and try remaining candidates / TS fallback
            }
          }
        }
        this.resolvedBinPath = candidate;
        return candidate;
      }
    }

    this.resolvedBinPath = null;
    return null;
  }

  private async runCommand<TReq, TRes>(
    cmd: string,
    payload: TReq,
    fallback: (req: TReq) => TRes,
  ): Promise<WithEngineMeta<TRes>> {
    const binPath = this.resolveBinaryPath();
    if (!binPath) {
      return { ...fallback(payload), engineSource: 'TS_MIRROR' };
    }

    try {
      const parsed = await this.runViaWorker<TReq, TRes>(binPath, cmd, payload);
      return { ...parsed, engineSource: 'GO_BINARY' };
    } catch {
      try {
        const child = execFileAsync(binPath, ['-cmd', cmd], {
          timeout: 2500,
          maxBuffer: 4 * 1024 * 1024,
        });
        const proc = (child as any).child;
        if (proc?.stdin) {
          proc.stdin.write(JSON.stringify(payload));
          proc.stdin.end();
        }
        const { stdout } = await child;
        const parsed = JSON.parse(stdout) as TRes;
        return { ...parsed, engineSource: 'GO_BINARY' };
      } catch (err: any) {
        this.logger.warn(
          `Go engine '${cmd}' unavailable or failed (${err?.message ?? 'unknown'}), falling back to TS mirror`,
        );
        return { ...fallback(payload), engineSource: 'TS_MIRROR' };
      }
    }
  }

  simulateCutoff(req: CutoffSimulateRequest): Promise<WithEngineMeta<CutoffSimulateResult>> {
    return this.runCommand('cutoff-simulate', req, simulateCutoffTs);
  }

  simulateTimeline(req: TimelineSimulateRequest): Promise<WithEngineMeta<TimelineSimulateResult>> {
    return this.runCommand('timeline-simulate', req, simulateTimelineTs);
  }

  buildCashRadar(req: CashRadarRequest): Promise<WithEngineMeta<CashRadarResult>> {
    return this.runCommand('cash-radar', req, buildCashRadarTs);
  }

  evaluateWalletGuard(req: WalletGuardRequest): Promise<WithEngineMeta<WalletGuardResult>> {
    return this.runCommand('wallet-guard', req, evaluateWalletGuardTs);
  }

  buildExecutiveHorizon(req: ExecutiveHorizonRequest): Promise<WithEngineMeta<ExecutiveHorizonResult>> {
    return this.runCommand('executive-horizon', req, buildExecutiveHorizonTs);
  }

  runDoctorAudit(req: DoctorAuditRequest): Promise<WithEngineMeta<DoctorAuditResult>> {
    return this.runCommand('doctor-audit', req, runDoctorAuditTs);
  }

  computePaycycleHorizon(req: PaycycleHorizonRequest): Promise<WithEngineMeta<PaycycleHorizonResult>> {
    return this.runCommand('paycycle', req, computePaycycleHorizonTs);
  }

  evaluateConfiguredWaterfall(req: WaterfallConfigRequest): Promise<WithEngineMeta<WaterfallConfigResult>> {
    return this.runCommand('paycycle-waterfall', req, evaluateConfiguredWaterfallTs);
  }

  routeTransactionToPaycycle(req: RouteTxRequest): Promise<WithEngineMeta<RouteTxResult>> {
    return this.runCommand('paycycle-route', req, routeTransactionToPaycycleTs);
  }

  computeNetWorth(req: NetWorthRequest): Promise<WithEngineMeta<NetWorthResult>> {
    return this.runCommand('networth', req, computeNetWorthTs);
  }

  runForecast(req: ForecasterRequest): Promise<WithEngineMeta<ForecasterResult>> {
    return this.runCommand('forecaster', req, runForecastTs);
  }

  evaluateAnomalies(req: AnomalyRequest): Promise<WithEngineMeta<AnomalyResult>> {
    return this.runCommand('anomaly', req, evaluateAnomaliesTs);
  }

  evaluateEnvelopes(req: EnvelopesRequest): Promise<WithEngineMeta<EnvelopesResult>> {
    return this.runCommand('envelopes', req, evaluateEnvelopesTs);
  }

  optimizeDebtPayoff(req: DebtOptRequest): Promise<WithEngineMeta<DebtOptResult>> {
    return this.runCommand('debtopt', req, optimizeDebtPayoffTs);
  }

  computeLifeEnergy(req: LifeEnergyRequest): Promise<WithEngineMeta<LifeEnergyResult>> {
    return this.runCommand('lifeenergy', req, computeLifeEnergyTs);
  }

  parseStatementBatch(req: ReconcilerParseRequest): Promise<WithEngineMeta<ReconcilerParseResult>> {
    return this.runCommand('reconciler', req, parseStatementBatchTs);
  }

  evaluateFormulaSuite(req: FormulaSuiteRequest): Promise<WithEngineMeta<FormulaSuiteResult>> {
    return this.runCommand('formula-eval', req, evaluateFormulaSuiteTs);
  }

  runMonteCarlo(req: MonteCarloRequest): Promise<WithEngineMeta<MonteCarloResult>> {
    return this.runCommand('monte-carlo', req, runMonteCarloTs);
  }

  optimizeAllocationFrontier(req: AllocationOptRequest): Promise<WithEngineMeta<AllocationOptResult>> {
    return this.runCommand('allocation-optimize', req, optimizeAllocationFrontierTs);
  }

  optimizeTripBudget(req: TripOptimizeRequest): Promise<WithEngineMeta<TripOptimizeResult>> {
    return this.runCommand('trip-optimize', req, optimizeTripBudgetTs);
  }

  runIntelligenceBatch(req: IntelligenceBatchRequest): Promise<WithEngineMeta<IntelligenceBatchResult>> {
    return this.runCommand('intelligence-batch', req, runIntelligenceBatchTs);
  }

  buildPaydayPlaybook(req: PaydayPlaybookRequest): Promise<WithEngineMeta<PaydayPlaybookResult>> {
    return this.runCommand('payday-playbook', req, buildPaydayPlaybookTs);
  }

  diffStatementItems(req: StatementDiffRequest): Promise<WithEngineMeta<StatementDiffResult>> {
    return this.runCommand('statement-diff', req, diffStatementItemsTs);
  }

  evaluateNotifications(req: NotifierRequest): Promise<WithEngineMeta<NotifierResult>> {
    return this.runCommand('notifier', req, evaluateNotificationsTs);
  }

  matchTransactionRules(req: RulesMatchRequest): Promise<WithEngineMeta<RulesMatchResult>> {
    return this.runCommand('rules', req, matchTransactionRulesTs);
  }

  solveGoalTarget(req: GoalBacksolveRequest): Promise<WithEngineMeta<GoalBacksolveResult>> {
    return this.runCommand('goal-backsolve', req, solveGoalTargetTs);
  }

  analyzePortfolio(req: PortfolioAnalyzeRequest): Promise<WithEngineMeta<PortfolioAnalyzeResult>> {
    return this.runCommand('portfolio-analyze', req, analyzePortfolioTs);
  }

  estimateAnnualTax(req: TaxEstimateRequest): Promise<WithEngineMeta<TaxEstimateResult>> {
    return this.runCommand('tax-estimate', req, estimateAnnualTaxTs);
  }

  simplifyGroupDebts(req: SplitSimplifyRequest): Promise<WithEngineMeta<SplitSimplifyResult>> {
    return this.runCommand('split-simplify', req, simplifyGroupDebtsTs);
  }
}
