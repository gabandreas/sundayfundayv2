import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  BadRequestException,
  Inject,
  forwardRef,
  Optional,
  Req,
  UseInterceptors,
} from '@nestjs/common';
import { FinanceService } from './finance.service';
import { FinanceSelectors } from './finance.selectors';
import { CreditService } from '../credit/credit.service';
import { RulesSelectors } from '../rules/rules.selectors';
import { IdempotencyInterceptor } from '../common/idempotency/idempotency.interceptor';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import {
  PreviewReconcileBalanceDto,
  ExecuteReconcileBalanceDto,
} from './dto/reconcile-balance.dto';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { RateLimiterService } from '../auth/rate-limiter.service';
import { getPayrollPeriodForDate } from '../calculator/pacing';
import { parseQuickAddLine } from '../calculator/quick-add-parser';
import {
  ApplyStatementDiffDto,
  CommitReconcilerDto,
  EvaluateFormulaSuiteDto,
  ExtractVisualStatementDto,
  GoalBacksolveDto,
  ParseReconcilerDto,
  PaydayPlaybookDto,
  QuickAddInputDto,
  SimulateCutoffDto,
  SimulateScenarioDto,
  SimulateTimelineDto,
  StressTestScenarioDto,
  WalletGuardEvaluateDto,
} from './dto/hybrid-finance.dto';

@Controller('api/finance')
export class FinanceController {
  constructor(
    private readonly financeService: FinanceService,
    private readonly financeSelectors: FinanceSelectors,
    @Inject(forwardRef(() => CreditService))
    private readonly creditService: CreditService,
    @Optional() private readonly rulesSelectors?: RulesSelectors,
    @Optional() private readonly rateLimiter?: RateLimiterService,
  ) {}

  @Get('mobile-boot')
  async getMobileBoot(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    const month = monthStr ? parseInt(monthStr, 10) : undefined;
    const year = yearStr ? parseInt(yearStr, 10) : undefined;
    if (month !== undefined && (Number.isNaN(month) || month < 1 || month > 12)) {
      throw new BadRequestException('Valid month (1-12) is required');
    }
    if (year !== undefined && (Number.isNaN(year) || year < 2020)) {
      throw new BadRequestException('Valid year (>= 2020) is required');
    }
    return this.financeSelectors.getMobileBoot(userId, month, year);
  }

  @Get('transactions')
  async listTransactions(
    @Query('month') monthStr: string,
    @Query('year') yearStr: string,
    @Req() req?: any,
  ) {
    const month = parseInt(monthStr, 10);
    const year = parseInt(yearStr, 10);

    if (!month || !year || month < 1 || month > 12) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }

    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.listTransactions(month, year, userId, {
      includeSavingsTransfers: true,
    });
  }

  @Post('transactions')
  @UseInterceptors(IdempotencyInterceptor)
  async createTransaction(@Body() dto: CreateTransactionDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.createTransaction(dto, userId);
  }

  @Patch('transactions/:id')
  async updateTransaction(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTransactionDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.updateTransaction(id, dto, userId);
  }

  @Delete('transactions/:id')
  async deleteTransaction(@Param('id', ParseIntPipe) id: number, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.deleteTransaction(id, userId);
  }

  @Get('payroll-horizon')
  async getPayrollHorizon(
    @Query('startMonth') startMonthStr?: string,
    @Query('startYear') startYearStr?: string,
    @Query('count') countStr?: string,
    @Req() req?: any,
  ) {
    const startMonth = startMonthStr ? parseInt(startMonthStr, 10) : undefined;
    const startYear = startYearStr ? parseInt(startYearStr, 10) : undefined;
    const count = countStr ? parseInt(countStr, 10) : 12;
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.listHorizonPayrolls(startMonth, startYear, count, userId);
  }

  @Get('payroll')
  async getPayroll(
    @Query('month') monthStr: string,
    @Query('year') yearStr: string,
    @Req() req?: any,
  ) {
    const month = parseInt(monthStr, 10);
    const year = parseInt(yearStr, 10);

    if (!month || !year || month < 1 || month > 12) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }

    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.getPayroll(month, year, userId);
  }

  @Get('pacing')
  async getPacing(
    @Query('month') monthStr: string,
    @Query('year') yearStr: string,
    @Query('referenceDate') referenceDateStr?: string,
    @Query('weekendMultiplier') weekendMultiplierStr?: string,
    @Req() req?: any,
  ) {
    const month = parseInt(monthStr, 10);
    const year = parseInt(yearStr, 10);

    if (!month || !year || month < 1 || month > 12) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }

    const referenceDate = referenceDateStr
      ? new Date(referenceDateStr)
      : undefined;
    const weekendMultiplier = weekendMultiplierStr
      ? parseFloat(weekendMultiplierStr)
      : undefined;

    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.getPacing(
      month,
      year,
      referenceDate,
      weekendMultiplier,
      userId,
    );
  }

  @Post('reconcile/preview')
  async previewReconcile(@Body() dto: PreviewReconcileBalanceDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.previewCashReconciliation({ ...dto, userId });
  }

  @Post('reconcile-balance/preview')
  async previewReconcileBalance(@Body() dto: PreviewReconcileBalanceDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.previewCashReconciliation({ ...dto, userId });
  }

  @Post('reconcile')
  async executeReconcile(@Body() dto: ExecuteReconcileBalanceDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.executeCashReconciliation(dto, userId);
  }

  @Post('reconcile-balance')
  async executeReconcileBalance(@Body() dto: ExecuteReconcileBalanceDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.executeCashReconciliation(dto, userId);
  }

  @Get('search')
  async searchTransactions(
    @Query('q') q?: string,
    @Query('type') type?: string,
    @Query('sourceType') sourceType?: string,
    @Query('fixedEssentialCategory') fixedEssentialCategory?: string,
    @Query('limit') limitStr?: string,
    @Req() req?: any,
  ) {
    const limit = limitStr ? parseInt(limitStr, 10) : 50;
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.searchTransactions({
      q,
      type,
      sourceType,
      fixedEssentialCategory,
      limit: Number.isNaN(limit) ? 50 : limit,
      userId,
    });
  }

  @Patch('credit-card/:id/stop-recurring')
  async stopRecurringSubscription(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { stopFromMonth: number; stopFromYear: number },
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.creditService.stopRecurringSubscription(
      id,
      dto.stopFromMonth,
      dto.stopFromYear,
      userId,
    );
  }

  @Patch('credit-card/:id/resume-recurring')
  async resumeRecurringSubscription(
    @Param('id', ParseIntPipe) id: number,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.creditService.resumeRecurringSubscription(id, userId);
  }

  @Post('cutoff-simulate')
  async simulateCutoff(@Body() dto: SimulateCutoffDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.simulateCutoffForUser(dto, userId);
  }

  @Get('cash-radar')
  async getCashRadar(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Req() req?: any,
  ) {
    const def = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : def.month;
    const year = yearStr ? parseInt(yearStr, 10) : def.year;
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.getCashRadarProjection(month, year, userId);
  }

  @Post('timeline-simulate')
  async simulateTimeline(@Body() dto: SimulateTimelineDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.simulateTimelineForUser(dto, userId);
  }

  @Get('contracts-burndown')
  async getContractsBurndown(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Req() req?: any,
  ) {
    const def = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : def.month;
    const year = yearStr ? parseInt(yearStr, 10) : def.year;
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.getContractsBurndown(month, year, userId);
  }

  @Get('wallet-guard')
  async getWalletGuardStatus(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Req() req?: any,
  ) {
    const def = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : def.month;
    const year = yearStr ? parseInt(yearStr, 10) : def.year;
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.getWalletGuardStatus(month, year, userId);
  }

  @Post('wallet-guard')
  @UseInterceptors(IdempotencyInterceptor)
  async evaluateWalletGuard(
    @Body() dto: WalletGuardEvaluateDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.evaluateAndPersistWalletGuard(dto, userId);
  }

  @Get('intelligence')
  async getIntelligenceBundle(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Query('extraLumpSum') lumpStr?: string,
    @Req() req?: any,
  ) {
    const def = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : def.month;
    const year = yearStr ? parseInt(yearStr, 10) : def.year;
    const extraLumpSum = lumpStr ? parseInt(lumpStr, 10) : 0;
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.getIntelligenceBundle(
      month,
      year,
      userId,
      Number.isNaN(extraLumpSum) ? 0 : extraLumpSum,
    );
  }

  @Post('reconciler/parse')
  async parseReconciler(@Body() dto: ParseReconcilerDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.parseStatementForUser(dto, userId);
  }

  @Post('reconciler/commit')
  async commitReconciler(@Body() dto: CommitReconcilerDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.commitReconcilerRows(dto, userId);
  }

  @Post('formula/evaluate')
  async evaluateFormulaSuite(@Body() dto: EvaluateFormulaSuiteDto, @Req() req?: any) {
    const def = getPayrollPeriodForDate();
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.evaluateFormulaSuiteForUser(
      dto.month ?? def.month,
      dto.year ?? def.year,
      dto.formulas,
      dto.overrideVariables,
      userId,
    );
  }

  @Post('scenarios/simulate')
  async simulateScenario(@Body() dto: SimulateScenarioDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.simulateScenarioForUser(dto, userId);
  }

  @Post('scenarios/stress-test')
  async runStressTest(@Body() dto: StressTestScenarioDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.runStressTestForUser(dto, userId);
  }

  @Post('scenarios/goal-backsolve')
  async solveGoalTarget(@Body() dto: GoalBacksolveDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.solveGoalTargetForUser(dto, userId);
  }

  @Post('payday-playbook')
  async buildPaydayPlaybook(@Body() dto: PaydayPlaybookDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeSelectors.buildPaydayPlaybookForUser(dto, userId);
  }

  @Post('reconciler/extract-visual')
  async extractVisualStatement(@Body() dto: ExtractVisualStatementDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    if (process.env.NODE_ENV !== 'test' && this.rateLimiter) {
      this.rateLimiter.checkEndpointQuota(
        `finance:extract-visual:user:${userId}`,
        20,
        15 * 60 * 1000,
        'Statement scan rate limit reached (20 scans per 15 minutes). Please wait a moment and try again.',
      );
    }
    return this.financeSelectors.extractVisualStatementDiff(dto, userId);
  }

  @Post('reconciler/apply-diff')
  @UseInterceptors(IdempotencyInterceptor)
  async applyStatementDiff(@Body() dto: ApplyStatementDiffDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.applyStatementDiff(dto, userId);
  }

  @Post('quick-add/parse')
  async parseQuickAdd(@Body() dto: QuickAddInputDto, @Req() req?: any) {
    const rawParsed = parseQuickAddLine(dto.input);
    const kind = dto.overrideKind ?? rawParsed.kind;
    const paymentMethod =
      kind === 'INCOME' ? 'CASH' : dto.overridePaymentMethod ?? rawParsed.paymentMethod;
    const tenorMonths = dto.overrideTenorMonths ?? rawParsed.tenorMonths;
    const dateIso =
      dto.overrideDateIso && /^\d{4}-\d{2}-\d{2}$/.test(dto.overrideDateIso)
        ? dto.overrideDateIso
        : rawParsed.dateIso;

    let category = dto.overrideCategory?.trim() || rawParsed.category;
    let fixedEssentialCategory =
      dto.overrideFixedEssentialCategory !== undefined
        ? dto.overrideFixedEssentialCategory
        : rawParsed.fixedEssentialCategory;
    let bucketKey: string | null = null;
    let matchedRule: Record<string, any> | undefined;

    const baseParsed = {
      ...rawParsed,
      kind,
      paymentMethod,
      tenorMonths,
      dateIso,
      category,
      fixedEssentialCategory,
    };

    if (!rawParsed.valid) {
      return baseParsed;
    }

    try {
      const userId = req ? getUserIdOrThrow(req) : undefined;
      if (!userId) return baseParsed;

      if (kind === 'EXPENSE' && this.rulesSelectors) {
        const match = await this.rulesSelectors.matchSingleForUser(userId, rawParsed.label);
        if (match.matched) {
          if (!dto.overrideCategory && match.targetCategory) {
            category = match.targetCategory;
          }
          if (dto.overrideFixedEssentialCategory === undefined && match.fixedEssentialCategory) {
            fixedEssentialCategory = match.fixedEssentialCategory as any;
          }
          if (match.targetBucketKey) bucketKey = match.targetBucketKey;
          matchedRule = {
            ruleId: match.ruleId,
            ruleName: match.ruleName,
            targetCategory: match.targetCategory,
            targetType: match.targetType,
            fixedEssentialCategory: match.fixedEssentialCategory ?? null,
            targetBucketKey: match.targetBucketKey ?? null,
            markRecurring: match.markRecurring,
          };
        }
      }

      const activePeriod =
        dto.month && dto.year
          ? { month: dto.month, year: dto.year }
          : getPayrollPeriodForDate();

      let impactPreview: Record<string, any> | undefined;
      if (kind !== 'RECEIVABLE') {
        if (paymentMethod === 'CASH') {
          const pacing = await this.financeSelectors
            .getPacing(activePeriod.month, activePeriod.year, undefined, undefined, userId)
            .catch(() => null);
          if (pacing) {
            const beforeRp = Math.round(
              Number(pacing.weightedSafeToSpendToday ?? pacing.safeToSpendToday ?? 0),
            );
            const daysRem = Math.max(1, Number(pacing.daysRemaining ?? 1));
            const signedAmt = kind === 'INCOME' ? rawParsed.amountRp : -rawParsed.amountRp;
            const deltaPerDayRp = fixedEssentialCategory
              ? 0
              : Math.round(signedAmt / daysRem);
            impactPreview = {
              mode: 'PACING_DELTA',
              safeToSpendBeforeRp: beforeRp,
              safeToSpendAfterRp: Math.max(0, beforeRp + deltaPerDayRp),
              deltaPerDayRp,
              daysRemaining: daysRem,
            };
          }
        } else {
          const sim = await this.financeSelectors
            .simulateCutoffForUser(
              {
                amountRp: rawParsed.amountRp,
                instrument: paymentMethod === 'PAYLATER' ? 'PAYLATER' : 'CREDIT_CARD',
                purchaseDate: dateIso,
                tenorMonths,
                label: rawParsed.label,
              } as any,
              userId,
            )
            .catch(() => null);
          if (sim) {
            const mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const mLbl = mNames[((sim as any).firstBillingMonth ?? activePeriod.month) - 1] ?? '';
            const yLbl = String((sim as any).firstBillingYear ?? activePeriod.year).slice(2);
            impactPreview = {
              mode: 'CREDIT_CUTOFF',
              landingPeriodLabel: `${mLbl} '${yLbl}`,
              monthlyInstallmentRp: Math.round(rawParsed.amountRp / Math.max(1, tenorMonths)),
              postPurchaseDsrPct: (sim as any).postPurchaseDebtRatioPct ?? null,
            };
          }
        }
      }

      return {
        ...baseParsed,
        category,
        fixedEssentialCategory,
        bucketKey,
        ...(matchedRule ? { matchedRule } : {}),
        ...(impactPreview ? { impactPreview } : {}),
      };
    } catch {
      return baseParsed;
    }
  }

  @Post('quick-add/commit')
  @UseInterceptors(IdempotencyInterceptor)
  async commitQuickAdd(@Body() dto: QuickAddInputDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.financeService.commitQuickAdd(dto, userId);
  }
}
