package portfolio

import (
	"math"
	"testing"
)

func TestAnalyzePortfolioComputesAnnualizedReturnFxAndRebalance(t *testing.T) {
	res := AnalyzePortfolio(PortfolioAnalyzeRequest{
		AsOfDateIso:   "2026-11-29",
		PlannedTopUpRp: 10000000,
		Holdings: []PortfolioHoldingInput{
			{
				Id:              1,
				Name:            "RDPU Pasar Uang",
				AssetClass:      "MONEY_MARKET",
				CurrencyCode:    "IDR",
				FxRateToIdr:     1,
				CostBasisRp:     20000000,
				CurrentValueRp:  21200000,
				TargetWeightPct: 50,
				AcquiredDateIso: "2025-11-29",
				Transactions: []PortfolioTxInput{
					{Type: "BUY", TxDateIso: "2025-11-29", AmountIdr: 20000000},
				},
			},
			{
				Id:              2,
				Name:            "US ETF VOO",
				AssetClass:      "EQUITY",
				CurrencyCode:    "USD",
				FxRateToIdr:     16000,
				CostBasisRp:     8000000,
				CurrentValueRp:  9200000,
				TargetWeightPct: 50,
				AcquiredDateIso: "2025-11-29",
				Transactions: []PortfolioTxInput{
					{Type: "BUY", TxDateIso: "2025-11-29", AmountIdr: 8000000},
				},
			},
		},
	})

	if res.TotalValueRp != 30400000 {
		t.Fatalf("expected TotalValueRp 30400000, got %d", res.TotalValueRp)
	}
	if res.TotalCostBasisRp != 28000000 {
		t.Fatalf("expected TotalCostBasisRp 28000000, got %d", res.TotalCostBasisRp)
	}
	// Exact ~8.57% annualized 1-year return across both assets
	if math.Abs(res.OverallAnnualizedReturnPct-8.57) > 0.3 {
		t.Fatalf("expected OverallAnnualizedReturnPct near 8.57%%, got %.2f%%", res.OverallAnnualizedReturnPct)
	}
	if len(res.TopUpSuggestions) != 2 {
		t.Fatalf("expected 2 top-up rows, got %d", len(res.TopUpSuggestions))
	}
	// Holding 2 is severely underweight (30.3% vs 50%), so it should receive the majority of planned top-up
	var topUp1, topUp2 int64
	for _, s := range res.TopUpSuggestions {
		if s.HoldingId == 1 {
			topUp1 = s.SuggestedTopUpRp
		}
		if s.HoldingId == 2 {
			topUp2 = s.SuggestedTopUpRp
		}
	}
	if topUp2 <= topUp1 {
		t.Fatalf("expected underweight holding #2 to receive more top-up (%d) than #1 (%d)", topUp2, topUp1)
	}
	if topUp1+topUp2 != 10000000 {
		t.Fatalf("expected lossless top-up sum 10000000, got %d", topUp1+topUp2)
	}
}
