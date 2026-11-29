package backsolver

import "math"

type GoalBacksolveRequest struct {
	TargetAmountRp            int64   `json:"targetAmountRp"`
	CurrentSavedRp            int64   `json:"currentSavedRp"`
	TargetMonths              int     `json:"targetMonths"`
	MonthlyNetIncomeRp        int64   `json:"monthlyNetIncomeRp"`
	MonthlyFixedObligationsRp int64   `json:"monthlyFixedObligationsRp"`
	CurrentMonthlyLivingRp    int64   `json:"currentMonthlyLivingRp"`
	MonthlyBaselineSavingsRp  int64   `json:"monthlyBaselineSavingsRp"`
	ExpectedAnnualYieldPct    float64 `json:"expectedAnnualYieldPct"`
	MinSafeDailyLivingRp      int64   `json:"minSafeDailyLivingRp"`
}

type GoalMonthlyPoint struct {
	MonthIndex        int   `json:"monthIndex"`
	BaselineBalanceRp int64 `json:"baselineBalanceRp"`
	RequiredBalanceRp int64 `json:"requiredBalanceRp"`
	TargetRp          int64 `json:"targetRp"`
}

type GoalBacksolveResult struct {
	TargetAmountRp             int64              `json:"targetAmountRp"`
	CurrentSavedRp             int64              `json:"currentSavedRp"`
	TargetMonths               int                `json:"targetMonths"`
	RequiredMonthlySavingsRp   int64              `json:"requiredMonthlySavingsRp"`
	MonthlyGapRp               int64              `json:"monthlyGapRp"`
	RecommendedDailyLivingCapRp int64             `json:"recommendedDailyLivingCapRp"`
	CurrentDailyLivingRp       int64              `json:"currentDailyLivingRp"`
	DailyCutNeededRp           int64              `json:"dailyCutNeededRp"`
	FeasibleBySpendingAlone    bool               `json:"feasibleBySpendingAlone"`
	ExtraMonthlyIncomeNeededRp int64              `json:"extraMonthlyIncomeNeededRp"`
	BaselineMonthsToTarget     int                `json:"baselineMonthsToTarget"`
	Points                     []GoalMonthlyPoint `json:"points"`
}

func simulateFinalBalance(initialRp float64, monthlyAdd float64, monthlyRate float64, months int) float64 {
	bal := initialRp
	for m := 0; m < months; m++ {
		bal = bal*(1.0+monthlyRate) + monthlyAdd
	}
	return bal
}

func SolveGoalTarget(req GoalBacksolveRequest) GoalBacksolveResult {
	months := req.TargetMonths
	if months < 1 {
		months = 1
	}
	if months > 120 {
		months = 120
	}

	target := req.TargetAmountRp
	if target < 0 {
		target = 0
	}
	current := req.CurrentSavedRp
	if current < 0 {
		current = 0
	}

	yieldPct := req.ExpectedAnnualYieldPct
	if yieldPct < 0 {
		yieldPct = 0
	}
	if yieldPct > 60 {
		yieldPct = 60
	}
	monthlyRate := yieldPct / 100.0 / 12.0

	minDaily := req.MinSafeDailyLivingRp
	if minDaily <= 0 {
		minDaily = 50000
	}
	minMonthlyLiving := minDaily * 30

	var requiredMonthly float64
	if simulateFinalBalance(float64(current), 0, monthlyRate, months) >= float64(target) {
		requiredMonthly = 0
	} else {
		lo := 0.0
		hi := float64(target - current)
		if hi < 1000000 {
			hi = 1000000
		}
		for i := 0; i < 64; i++ {
			mid := (lo + hi) * 0.5
			if simulateFinalBalance(float64(current), mid, monthlyRate, months) >= float64(target) {
				hi = mid
			} else {
				lo = mid
			}
		}
		requiredMonthly = hi
	}

	reqMonthlyRp := int64(math.Round(requiredMonthly))
	baselineSavings := req.MonthlyBaselineSavingsRp
	if baselineSavings < 0 {
		baselineSavings = 0
	}
	monthlyGap := reqMonthlyRp - baselineSavings
	if monthlyGap < 0 {
		monthlyGap = 0
	}

	maxDisposableBeforeLiving := req.MonthlyNetIncomeRp - req.MonthlyFixedObligationsRp
	if maxDisposableBeforeLiving < 0 {
		maxDisposableBeforeLiving = 0
	}
	maxPossibleSavings := maxDisposableBeforeLiving - minMonthlyLiving
	if maxPossibleSavings < 0 {
		maxPossibleSavings = 0
	}

	feasibleBySpendingAlone := reqMonthlyRp <= maxPossibleSavings
	extraIncomeNeeded := int64(0)
	if !feasibleBySpendingAlone {
		extraIncomeNeeded = reqMonthlyRp - maxPossibleSavings
	}

	targetMonthlyLiving := req.CurrentMonthlyLivingRp - monthlyGap
	if targetMonthlyLiving < minMonthlyLiving {
		targetMonthlyLiving = minMonthlyLiving
	}
	recommendedDailyCap := int64(math.Round(float64(targetMonthlyLiving) / 30.0))
	if recommendedDailyCap < minDaily {
		recommendedDailyCap = minDaily
	}

	currentDailyLiving := int64(math.Round(float64(req.CurrentMonthlyLivingRp) / 30.0))
	dailyCutNeeded := currentDailyLiving - recommendedDailyCap
	if dailyCutNeeded < 0 {
		dailyCutNeeded = 0
	}

	// Simulate baseline months to target (cap at 360 months, -1 if unreachable)
	baselineMonths := -1
	if current >= target {
		baselineMonths = 0
	} else if baselineSavings > 0 || (current > 0 && monthlyRate > 0) {
		sim := float64(current)
		for m := 1; m <= 360; m++ {
			sim = sim*(1.0+monthlyRate) + float64(baselineSavings)
			if sim >= float64(target) {
				baselineMonths = m
				break
			}
		}
	}

	points := make([]GoalMonthlyPoint, 0, months)
	baseBal := float64(current)
	reqBal := float64(current)
	for m := 1; m <= months; m++ {
		baseBal = baseBal*(1.0+monthlyRate) + float64(baselineSavings)
		reqBal = reqBal*(1.0+monthlyRate) + float64(reqMonthlyRp)
		points = append(points, GoalMonthlyPoint{
			MonthIndex:        m,
			BaselineBalanceRp: int64(math.Round(baseBal)),
			RequiredBalanceRp: int64(math.Round(reqBal)),
			TargetRp:          target,
		})
	}

	return GoalBacksolveResult{
		TargetAmountRp:              target,
		CurrentSavedRp:              current,
		TargetMonths:                months,
		RequiredMonthlySavingsRp:    reqMonthlyRp,
		MonthlyGapRp:                monthlyGap,
		RecommendedDailyLivingCapRp: recommendedDailyCap,
		CurrentDailyLivingRp:        currentDailyLiving,
		DailyCutNeededRp:            dailyCutNeeded,
		FeasibleBySpendingAlone:     feasibleBySpendingAlone,
		ExtraMonthlyIncomeNeededRp:  extraIncomeNeeded,
		BaselineMonthsToTarget:      baselineMonths,
		Points:                      points,
	}
}
