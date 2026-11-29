package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"

	"sundayfunday.erp/go-engine/internal/anomaly"
	"sundayfunday.erp/go-engine/internal/backsolver"
	"sundayfunday.erp/go-engine/internal/cutoff"
	"sundayfunday.erp/go-engine/internal/debtopt"
	"sundayfunday.erp/go-engine/internal/doctor"
	"sundayfunday.erp/go-engine/internal/envelopes"
	"sundayfunday.erp/go-engine/internal/forecaster"
	"sundayfunday.erp/go-engine/internal/formula"
	"sundayfunday.erp/go-engine/internal/lifeenergy"
	"sundayfunday.erp/go-engine/internal/montecarlo"
	"sundayfunday.erp/go-engine/internal/networth"
	"sundayfunday.erp/go-engine/internal/notifier"
	"sundayfunday.erp/go-engine/internal/optimizer"
	"sundayfunday.erp/go-engine/internal/paycycle"
	"sundayfunday.erp/go-engine/internal/portfolio"
	"sundayfunday.erp/go-engine/internal/reconciler"
	"sundayfunday.erp/go-engine/internal/report"
	"sundayfunday.erp/go-engine/internal/rules"
	"sundayfunday.erp/go-engine/internal/splitsolve"
	"sundayfunday.erp/go-engine/internal/tax"
	"sundayfunday.erp/go-engine/internal/timeline"
	"sundayfunday.erp/go-engine/internal/tripbudget"
)

type intelligenceBatchRequest struct {
	Paycycle   paycycle.HorizonRequest       `json:"paycycle"`
	Networth   networth.NetWorthRequest      `json:"networth"`
	Forecaster forecaster.ForecasterRequest  `json:"forecaster"`
	Anomaly    anomaly.AnomalyRequest        `json:"anomaly"`
	Envelopes  envelopes.EnvelopesRequest    `json:"envelopes"`
	Debtopt    debtopt.DebtOptRequest        `json:"debtopt"`
	Lifeenergy lifeenergy.LifeEnergyRequest  `json:"lifeenergy"`
	Formula    formula.FormulaSuiteRequest   `json:"formula"`
}

type intelligenceBatchResult struct {
	Paycycle          paycycle.HorizonResult     `json:"paycycle"`
	Networth          networth.NetWorthResult    `json:"networth"`
	Forecaster        forecaster.ForecasterResult `json:"forecaster"`
	Anomaly           anomaly.AnomalyResult      `json:"anomaly"`
	Envelopes         envelopes.EnvelopesResult  `json:"envelopes"`
	Debtopt           debtopt.DebtOptResult      `json:"debtopt"`
	Lifeenergy        lifeenergy.LifeEnergyResult `json:"lifeenergy"`
	Formula           formula.FormulaSuiteResult `json:"formula"`
	WorkerGoroutines  int                        `json:"workerGoroutines"`
	ComputeDurationUs int64                      `json:"computeDurationUs"`
}

type workerEnvelopeRequest struct {
	ID      string          `json:"id"`
	Cmd     string          `json:"cmd"`
	Payload json.RawMessage `json:"payload"`
}

type workerEnvelopeResponse struct {
	ID     string `json:"id"`
	Ok     bool   `json:"ok"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

func main() {
	cmdFlag := flag.String("cmd", "", "Engine subcommand")
	flag.Parse()

	cmd := *cmdFlag
	if cmd == "" && flag.NArg() > 0 {
		cmd = flag.Arg(0)
	}

	if cmd == "version" {
		_ = json.NewEncoder(os.Stdout).Encode(map[string]string{"engine": "sundayfunday-go-engine", "version": "2.1.0"})
		return
	}

	if cmd == "worker" {
		if err := runWorkerLoop(os.Stdin, os.Stdout); err != nil {
			fmt.Fprintf(os.Stderr, "worker loop failed: %v\n", err)
			os.Exit(1)
		}
		return
	}

	raw, err := io.ReadAll(os.Stdin)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed reading stdin: %v\n", err)
		os.Exit(1)
	}

	out, err := dispatchCommand(cmd, raw)
	if err != nil {
		fmt.Fprintln(os.Stderr, err.Error())
		if strings.HasPrefix(err.Error(), "unknown command:") {
			os.Exit(2)
		}
		os.Exit(1)
	}

	enc := json.NewEncoder(os.Stdout)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(out); err != nil {
		fmt.Fprintf(os.Stderr, "failed writing stdout: %v\n", err)
		os.Exit(1)
	}
}

func runWorkerLoop(r io.Reader, w io.Writer) error {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 16*1024*1024)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)

	for scanner.Scan() {
		line := bytes.TrimSpace(scanner.Bytes())
		if len(line) == 0 {
			continue
		}

		var req workerEnvelopeRequest
		if err := json.Unmarshal(line, &req); err != nil {
			_ = enc.Encode(workerEnvelopeResponse{
				ID:    "",
				Ok:    false,
				Error: fmt.Sprintf("invalid worker envelope: %v", err),
			})
			continue
		}

		payload := req.Payload
		if len(bytes.TrimSpace(payload)) == 0 {
			payload = []byte("{}")
		}

		res, err := dispatchCommand(req.Cmd, payload)
		if err != nil {
			_ = enc.Encode(workerEnvelopeResponse{
				ID:    req.ID,
				Ok:    false,
				Error: err.Error(),
			})
			continue
		}

		if err := enc.Encode(workerEnvelopeResponse{
			ID:     req.ID,
			Ok:     true,
			Result: res,
		}); err != nil {
			return err
		}
	}

	return scanner.Err()
}

func decodePayload[T any](raw []byte, cmd string) (T, error) {
	var dst T
	if err := json.Unmarshal(raw, &dst); err != nil {
		return dst, fmt.Errorf("invalid %s payload: %w", cmd, err)
	}
	return dst, nil
}

func dispatchCommand(cmd string, raw []byte) (any, error) {
	switch cmd {
	case "version":
		return map[string]string{"engine": "sundayfunday-go-engine", "version": "2.1.0"}, nil
	case "cutoff-simulate":
		req, err := decodePayload[cutoff.CutoffRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return cutoff.SimulateCutoff(req), nil
	case "timeline-simulate":
		req, err := decodePayload[timeline.TimelineSimulateRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return timeline.SimulateTimeline(req), nil
	case "cash-radar":
		req, err := decodePayload[timeline.CashRadarRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return timeline.BuildCashRadar(req), nil
	case "payday-playbook":
		req, err := decodePayload[timeline.PaydayPlaybookRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return timeline.BuildPaydayPlaybook(req), nil
	case "wallet-guard":
		req, err := decodePayload[timeline.WalletGuardRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return timeline.EvaluateWalletGuard(req), nil
	case "executive-horizon":
		req, err := decodePayload[report.HorizonRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return report.BuildExecutiveHorizon(req), nil
	case "doctor-audit":
		req, err := decodePayload[doctor.AuditRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return doctor.RunAudit(req), nil
	case "paycycle", "paycycle-horizon":
		req, err := decodePayload[paycycle.HorizonRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return paycycle.ComputePaycycleHorizon(req), nil
	case "paycycle-waterfall":
		req, err := decodePayload[paycycle.WaterfallConfigRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return paycycle.EvaluateConfiguredWaterfall(req), nil
	case "paycycle-route":
		req, err := decodePayload[paycycle.RouteTxRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return paycycle.RouteTransactionToPaycycle(req), nil
	case "networth":
		req, err := decodePayload[networth.NetWorthRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return networth.ComputeNetWorth(req), nil
	case "forecaster":
		req, err := decodePayload[forecaster.ForecasterRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return forecaster.RunForecast(req), nil
	case "anomaly":
		req, err := decodePayload[anomaly.AnomalyRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return anomaly.EvaluateAnomalies(req), nil
	case "envelopes":
		req, err := decodePayload[envelopes.EnvelopesRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return envelopes.EvaluateEnvelopes(req), nil
	case "debtopt":
		req, err := decodePayload[debtopt.DebtOptRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return debtopt.OptimizeDebtPayoff(req), nil
	case "lifeenergy":
		req, err := decodePayload[lifeenergy.LifeEnergyRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return lifeenergy.ComputeLifeEnergy(req), nil
	case "reconciler":
		req, err := decodePayload[reconciler.ParseRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return reconciler.ParseStatementBatch(req), nil
	case "statement-diff":
		req, err := decodePayload[reconciler.StatementDiffRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return reconciler.DiffStatementItems(req), nil
	case "formula-eval":
		req, err := decodePayload[formula.FormulaSuiteRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return formula.EvaluateFormulaSuite(req), nil
	case "monte-carlo":
		req, err := decodePayload[montecarlo.MonteCarloRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return montecarlo.RunMonteCarlo(req), nil
	case "allocation-optimize":
		req, err := decodePayload[optimizer.AllocationOptRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return optimizer.OptimizeAllocationFrontier(req), nil
	case "trip-optimize":
		req, err := decodePayload[tripbudget.TripOptimizeRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return tripbudget.OptimizeTripBudget(req), nil
	case "notifier":
		req, err := decodePayload[notifier.NotifierRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return notifier.EvaluateNotifications(req), nil
	case "rules":
		req, err := decodePayload[rules.RulesMatchRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return rules.MatchTransactionRules(req), nil
	case "goal-backsolve":
		req, err := decodePayload[backsolver.GoalBacksolveRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return backsolver.SolveGoalTarget(req), nil
	case "portfolio-analyze":
		req, err := decodePayload[portfolio.PortfolioAnalyzeRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return portfolio.AnalyzePortfolio(req), nil
	case "tax-estimate":
		req, err := decodePayload[tax.TaxEstimateRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return tax.EstimateAnnualTax(req), nil
	case "split-simplify":
		req, err := decodePayload[splitsolve.SplitSimplifyRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return splitsolve.SimplifyGroupDebts(req), nil
	case "intelligence-batch":
		req, err := decodePayload[intelligenceBatchRequest](raw, cmd)
		if err != nil {
			return nil, err
		}
		return runIntelligenceBatch(req), nil
	default:
		return nil, fmt.Errorf("unknown command: %s", cmd)
	}
}

func runIntelligenceBatch(req intelligenceBatchRequest) intelligenceBatchResult {
	started := time.Now()
	var res intelligenceBatchResult
	var wg sync.WaitGroup
	wg.Add(8)
	go func() { defer wg.Done(); res.Paycycle = paycycle.ComputePaycycleHorizon(req.Paycycle) }()
	go func() { defer wg.Done(); res.Networth = networth.ComputeNetWorth(req.Networth) }()
	go func() { defer wg.Done(); res.Forecaster = forecaster.RunForecast(req.Forecaster) }()
	go func() { defer wg.Done(); res.Anomaly = anomaly.EvaluateAnomalies(req.Anomaly) }()
	go func() { defer wg.Done(); res.Envelopes = envelopes.EvaluateEnvelopes(req.Envelopes) }()
	go func() { defer wg.Done(); res.Debtopt = debtopt.OptimizeDebtPayoff(req.Debtopt) }()
	go func() { defer wg.Done(); res.Lifeenergy = lifeenergy.ComputeLifeEnergy(req.Lifeenergy) }()
	go func() { defer wg.Done(); res.Formula = formula.EvaluateFormulaSuite(req.Formula) }()
	wg.Wait()
	elapsedUs := time.Since(started).Microseconds()
	if elapsedUs <= 0 {
		elapsedUs = 1
	}
	res.WorkerGoroutines = 8
	res.ComputeDurationUs = elapsedUs
	return res
}
