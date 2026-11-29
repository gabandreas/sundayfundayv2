package backsolver

import (
	"math"
	"testing"
)

func TestSolveGoalTargetWithoutYieldMatchesExactGap(t *testing.T) {
	res := SolveGoalTarget(GoalBacksolveRequest{
		TargetAmountRp:            24000000,
		CurrentSavedRp:            12000000,
		TargetMonths:              12,
		MonthlyNetIncomeRp:        10000000,
		MonthlyFixedObligationsRp: 3500000,
		CurrentMonthlyLivingRp:    5000000,
		MonthlyBaselineSavingsRp:  1500000,
		ExpectedAnnualYieldPct:    0,
		MinSafeDailyLivingRp:      50000,
	})

	if res.RequiredMonthlySavingsRp != 1000000 {
		t.Fatalf("expected RequiredMonthlySavingsRp 1000000, got %d", res.RequiredMonthlySavingsRp)
	}
	if !res.FeasibleBySpendingAlone {
		t.Fatalf("expected FeasibleBySpendingAlone true")
	}
	if res.ExtraMonthlyIncomeNeededRp != 0 {
		t.Fatalf("expected 0 extra income needed, got %d", res.ExtraMonthlyIncomeNeededRp)
	}
	if len(res.Points) != 12 {
		t.Fatalf("expected 12 monthly points, got %d", len(res.Points))
	}
	last := res.Points[len(res.Points)-1]
	if math.Abs(float64(last.RequiredBalanceRp-24000000)) > 100 {
		t.Fatalf("expected final required balance near 24000000, got %d", last.RequiredBalanceRp)
	}
}

func TestSolveGoalTargetWithYieldAndTightBudgetRequiresExtraIncome(t *testing.T) {
	// Saving 12M -> 120M in 12 months requires ~8.8M/mo even at 6% yield,
	// whereas net income 10M - 3.5M fixed - min living (1.5M) leaves only 5.0M/mo.
	res := SolveGoalTarget(GoalBacksolveRequest{
		TargetAmountRp:            120000000,
		CurrentSavedRp:            12000000,
		TargetMonths:              12,
		MonthlyNetIncomeRp:        10000000,
		MonthlyFixedObligationsRp: 3500000,
		CurrentMonthlyLivingRp:    4000000,
		MonthlyBaselineSavingsRp:  1500000,
		ExpectedAnnualYieldPct:    6.0,
		MinSafeDailyLivingRp:      50000,
	})

	if res.FeasibleBySpendingAlone {
		t.Fatalf("expected FeasibleBySpendingAlone false when target requires > max disposable capacity")
	}
	if res.ExtraMonthlyIncomeNeededRp <= 0 {
		t.Fatalf("expected positive ExtraMonthlyIncomeNeededRp, got %d", res.ExtraMonthlyIncomeNeededRp)
	}
	if res.RequiredMonthlySavingsRp >= 9000000 || res.RequiredMonthlySavingsRp <= 8500000 {
		t.Fatalf("expected compounded required savings around 8.7M-8.85M, got %d", res.RequiredMonthlySavingsRp)
	}
	if res.RecommendedDailyLivingCapRp != 50000 {
		t.Fatalf("expected RecommendedDailyLivingCapRp clamped at floor 50000, got %d", res.RecommendedDailyLivingCapRp)
	}
}
