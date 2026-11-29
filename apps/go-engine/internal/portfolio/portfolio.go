package portfolio

import (
	"math"
	"sort"
	"strings"
	"time"
)

type PortfolioTxInput struct {
	Type      string `json:"type"` // BUY | SELL | DIVIDEND | COUPON
	TxDateIso string `json:"txDateIso"`
	AmountIdr int64  `json:"amountIdr"`
	FeeIdr    int64  `json:"feeIdr"`
}

type PortfolioHoldingInput struct {
	Id              int                `json:"id"`
	Name            string             `json:"name"`
	AssetClass      string             `json:"assetClass"`
	CurrencyCode    string             `json:"currencyCode"`
	FxRateToIdr     float64            `json:"fxRateToIdr"`
	CostBasisRp     int64              `json:"costBasisRp"`
	CurrentValueRp  int64              `json:"currentValueRp"`
	TargetWeightPct float64            `json:"targetWeightPct"`
	AcquiredDateIso string             `json:"acquiredDateIso"`
	Transactions    []PortfolioTxInput `json:"transactions"`
}

type PortfolioAnalyzeRequest struct {
	AsOfDateIso    string                  `json:"asOfDateIso"`
	PlannedTopUpRp int64                   `json:"plannedTopUpRp"`
	Holdings       []PortfolioHoldingInput `json:"holdings"`
}

type HoldingMetric struct {
	HoldingId           int     `json:"holdingId"`
	Name                string  `json:"name"`
	AssetClass          string  `json:"assetClass"`
	CurrencyCode        string  `json:"currencyCode"`
	CurrentValueRp      int64   `json:"currentValueRp"`
	CostBasisRp         int64   `json:"costBasisRp"`
	GainRp              int64   `json:"gainRp"`
	SimpleReturnPct     float64 `json:"simpleReturnPct"`
	AnnualizedReturnPct float64 `json:"annualizedReturnPct"`
	ActualWeightPct     float64 `json:"actualWeightPct"`
	TargetWeightPct     float64 `json:"targetWeightPct"`
	DriftPct            float64 `json:"driftPct"`
}

type TopUpSuggestion struct {
	HoldingId         int     `json:"holdingId"`
	Name              string  `json:"name"`
	SuggestedTopUpRp  int64   `json:"suggestedTopUpRp"`
	PostTopUpWeightPct float64 `json:"postTopUpWeightPct"`
}

type PortfolioAnalyzeResult struct {
	TotalValueRp               int64             `json:"totalValueRp"`
	TotalCostBasisRp           int64             `json:"totalCostBasisRp"`
	TotalGainRp                int64             `json:"totalGainRp"`
	OverallAnnualizedReturnPct float64           `json:"overallAnnualizedReturnPct"`
	Holdings                   []HoldingMetric   `json:"holdings"`
	TopUpSuggestions           []TopUpSuggestion `json:"topUpSuggestions"`
}

type datedCashflow struct {
	days   float64
	amount float64
}

func parseDateOr(iso string, fallback time.Time) time.Time {
	s := strings.TrimSpace(iso)
	if len(s) >= 10 {
		if t, err := time.Parse("2006-01-02", s[:10]); err == nil {
			return t
		}
	}
	return fallback
}

func round2(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*100) / 100
}

func xirrPct(flows []datedCashflow, fallbackSimplePct float64) float64 {
	if len(flows) < 2 {
		return round2(fallbackSimplePct)
	}
	minD := flows[0].days
	maxD := flows[0].days
	hasPos := false
	hasNeg := false
	for _, f := range flows {
		if f.days < minD {
			minD = f.days
		}
		if f.days > maxD {
			maxD = f.days
		}
		if f.amount > 0 {
			hasPos = true
		}
		if f.amount < 0 {
			hasNeg = true
		}
	}
	if !hasPos || !hasNeg || (maxD-minD) < 30.0 {
		return round2(fallbackSimplePct)
	}

	npv := func(rate float64) float64 {
		sum := 0.0
		base := 1.0 + rate
		if base <= 1e-6 {
			return math.NaN()
		}
		for _, f := range flows {
			yr := (f.days - minD) / 365.0
			sum += f.amount / math.Pow(base, yr)
		}
		return sum
	}

	// Bisection inside [-0.95, 5.0]
	lo := -0.95
	hi := 5.0
	fLo := npv(lo)
	fHi := npv(hi)
	if math.IsNaN(fLo) || math.IsNaN(fHi) || fLo*fHi > 0 {
		return round2(fallbackSimplePct)
	}
	for i := 0; i < 80; i++ {
		mid := (lo + hi) * 0.5
		fMid := npv(mid)
		if math.IsNaN(fMid) {
			break
		}
		if math.Abs(fMid) < 1e-4 {
			lo = mid
			hi = mid
			break
		}
		if fLo*fMid <= 0 {
			hi = mid
			fHi = fMid
		} else {
			lo = mid
			fLo = fMid
		}
	}
	rate := ((lo + hi) * 0.5) * 100.0
	if rate > 500 {
		rate = 500
	}
	if rate < -95 {
		rate = -95
	}
	return round2(rate)
}

func AnalyzePortfolio(req PortfolioAnalyzeRequest) PortfolioAnalyzeResult {
	asOf := parseDateOr(req.AsOfDateIso, time.Date(2026, 11, 29, 0, 0, 0, 0, time.UTC))
	asOfDays := float64(asOf.Unix()) / 86400.0

	var totalVal, totalCost int64
	allFlows := make([]datedCashflow, 0, len(req.Holdings)*2+4)
	metrics := make([]HoldingMetric, 0, len(req.Holdings))

	for _, h := range req.Holdings {
		val := h.CurrentValueRp
		cost := h.CostBasisRp
		totalVal += val
		totalCost += cost

		simplePct := 0.0
		if cost > 0 {
			simplePct = (float64(val-cost) / float64(cost)) * 100.0
		}

		flows := make([]datedCashflow, 0, len(h.Transactions)+2)
		if len(h.Transactions) > 0 {
			for _, tx := range h.Transactions {
				txTime := parseDateOr(tx.TxDateIso, asOf)
				days := float64(txTime.Unix()) / 86400.0
				amt := float64(tx.AmountIdr)
				switch strings.ToUpper(strings.TrimSpace(tx.Type)) {
				case "BUY":
					cf := datedCashflow{days: days, amount: -(amt + float64(tx.FeeIdr))}
					flows = append(flows, cf)
					allFlows = append(allFlows, cf)
				case "SELL", "DIVIDEND", "COUPON":
					cf := datedCashflow{days: days, amount: amt - float64(tx.FeeIdr)}
					flows = append(flows, cf)
					allFlows = append(allFlows, cf)
				}
			}
		} else if cost > 0 && strings.TrimSpace(h.AcquiredDateIso) != "" {
			acq := parseDateOr(h.AcquiredDateIso, asOf)
			cf := datedCashflow{days: float64(acq.Unix()) / 86400.0, amount: -float64(cost)}
			flows = append(flows, cf)
			allFlows = append(allFlows, cf)
		}

		if val > 0 {
			flows = append(flows, datedCashflow{days: asOfDays, amount: float64(val)})
		}

		annPct := xirrPct(flows, simplePct)
		metrics = append(metrics, HoldingMetric{
			HoldingId:           h.Id,
			Name:                h.Name,
			AssetClass:          h.AssetClass,
			CurrencyCode:        h.CurrencyCode,
			CurrentValueRp:      val,
			CostBasisRp:         cost,
			GainRp:              val - cost,
			SimpleReturnPct:     round2(simplePct),
			AnnualizedReturnPct: annPct,
			TargetWeightPct:     round2(h.TargetWeightPct),
		})
	}

	if totalVal > 0 {
		allFlows = append(allFlows, datedCashflow{days: asOfDays, amount: float64(totalVal)})
	}

	overallSimple := 0.0
	if totalCost > 0 {
		overallSimple = (float64(totalVal-totalCost) / float64(totalCost)) * 100.0
	}
	overallAnn := xirrPct(allFlows, overallSimple)

	// Weights & drift
	totalTarget := 0.0
	for i := range metrics {
		if totalVal > 0 {
			metrics[i].ActualWeightPct = round2((float64(metrics[i].CurrentValueRp) / float64(totalVal)) * 100.0)
		}
		metrics[i].DriftPct = round2(metrics[i].ActualWeightPct - metrics[i].TargetWeightPct)
		if metrics[i].TargetWeightPct > 0 {
			totalTarget += metrics[i].TargetWeightPct
		}
	}

	// No-sell rebalancing suggestions for PlannedTopUpRp
	suggestions := make([]TopUpSuggestion, 0, len(metrics))
	planned := req.PlannedTopUpRp
	if planned < 0 {
		planned = 0
	}
	if len(metrics) > 0 {
		postTotal := float64(totalVal + planned)
		deficits := make([]float64, len(metrics))
		totalDeficit := 0.0
		for i, m := range metrics {
			normTarget := m.TargetWeightPct
			if totalTarget <= 0 {
				normTarget = 100.0 / float64(len(metrics))
			} else if math.Abs(totalTarget-100.0) > 1e-3 {
				normTarget = (m.TargetWeightPct / totalTarget) * 100.0
			}
			desiredVal := postTotal * (normTarget / 100.0)
			def := desiredVal - float64(m.CurrentValueRp)
			if def < 0 {
				def = 0
			}
			deficits[i] = def
			totalDeficit += def
		}

		allocated := make([]int64, len(metrics))
		var allocatedSum int64
		if planned > 0 && totalDeficit > 0 {
			type remPair struct {
				idx  int
				frac float64
			}
			rems := make([]remPair, len(metrics))
			for i := range metrics {
				exact := float64(planned) * (deficits[i] / totalDeficit)
				fl := int64(math.Floor(exact))
				allocated[i] = fl
				allocatedSum += fl
				rems[i] = remPair{idx: i, frac: exact - float64(fl)}
			}
			rem := planned - allocatedSum
			sort.SliceStable(rems, func(a, b int) bool {
				return rems[a].frac > rems[b].frac
			})
			for k := 0; k < len(rems) && rem > 0; k++ {
				allocated[rems[k].idx]++
				rem--
			}
		}

		for i, m := range metrics {
			postW := 0.0
			if postTotal > 0 {
				postW = round2((float64(m.CurrentValueRp+allocated[i]) / postTotal) * 100.0)
			}
			suggestions = append(suggestions, TopUpSuggestion{
				HoldingId:          m.HoldingId,
				Name:               m.Name,
				SuggestedTopUpRp:   allocated[i],
				PostTopUpWeightPct: postW,
			})
		}
	}

	return PortfolioAnalyzeResult{
		TotalValueRp:               totalVal,
		TotalCostBasisRp:           totalCost,
		TotalGainRp:                totalVal - totalCost,
		OverallAnnualizedReturnPct: overallAnn,
		Holdings:                   metrics,
		TopUpSuggestions:           suggestions,
	}
}
