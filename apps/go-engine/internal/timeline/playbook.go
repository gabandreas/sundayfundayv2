package timeline

import (
	"fmt"
	"sort"

	"sundayfunday.erp/go-engine/internal/format"
)

type PlaybookBillItem struct {
	Id          int    `json:"id,omitempty"`
	Title       string `json:"title"`
	Category    string `json:"category"` // PAYLATER | CREDIT_CARD | PERSONAL_DEBT | COMMITMENT
	DueDay      int    `json:"dueDay"`
	DueDateIso  string `json:"dueDateIso"`
	AmountRp    int64  `json:"amountRp"`
	IsSettled   bool   `json:"isSettled"`
	IsEssential bool   `json:"isEssential,omitempty"`
}

type PaydayPlaybookRequest struct {
	Month                     int                `json:"month"`
	Year                      int                `json:"year"`
	CycleDays                 int                `json:"cycleDays"`
	Wave1DateIso              string             `json:"wave1DateIso"`
	Wave1InflowRp             int64              `json:"wave1InflowRp"`
	Wave2DateIso              string             `json:"wave2DateIso,omitempty"`
	Wave2InflowRp             int64              `json:"wave2InflowRp,omitempty"`
	RoutineBillsTotalRp       int64              `json:"routineBillsTotalRp"`
	PlannedDailyLivingRp      int64              `json:"plannedDailyLivingRp"`
	MinimumSurvivalDailyRp    int64              `json:"minimumSurvivalDailyRp"`
	CoreSavingsTargetRp       int64              `json:"coreSavingsTargetRp"`
	SpaylaterEarlyPayAmountRp int64              `json:"spaylaterEarlyPayAmountRp,omitempty"`
	Bills                     []PlaybookBillItem `json:"bills"`
}

type PaydayPlaybookStrategy struct {
	Key                    string `json:"key"`
	Title                  string `json:"title"`
	Subtitle               string `json:"subtitle"`
	Recommended            bool   `json:"recommended"`
	DailyLivingRateRp      int64  `json:"dailyLivingRateRp"`
	LowestCashPointRp      int64  `json:"lowestCashPointRp"`
	BillsCoveredRp         int64  `json:"billsCoveredRp"`
	ShortfallRp            int64  `json:"shortfallRp"`
	SurvivalGuardTriggered bool   `json:"survivalGuardTriggered"`
	SummaryNote            string `json:"summaryNote"`
}

type PlaybookActionItem struct {
	Id                int    `json:"id,omitempty"`
	Title             string `json:"title"`
	Category          string `json:"category"`
	DueDateIso        string `json:"dueDateIso"`
	AmountRp          int64  `json:"amountRp"`
	IsSettled         bool   `json:"isSettled"`
	RecommendedAction string `json:"recommendedAction"` // PAY_NOW | HOLD_FOR_DUE | COMPRESS_OR_PARTIAL | SHIELD
	Reason            string `json:"reason"`
}

type PaydayPlaybookGroup struct {
	Key   string               `json:"key"` // LIVING_AND_ROUTINE_SHIELD | PAY_NOW_WAVE1 | WAIT_WAVE2_OR_DUE | SAVINGS_AND_SURPLUS
	Total int64                `json:"totalRp"`
	Items []PlaybookActionItem `json:"items"`
}

type PaydayPlaybookResult struct {
	Regime                       string                   `json:"regime"` // MULTI_WAVE | TIGHT_DEFICIT | HEALTHY_SURPLUS
	OperationalShieldRp          int64                    `json:"operationalShieldRp"`
	TotalObligationsRp           int64                    `json:"totalObligationsRp"`
	UnsettledObligationsRp       int64                    `json:"unsettledObligationsRp"`
	MinLivingPoolRp              int64                    `json:"minLivingPoolRp"`
	RecommendedCompressionSaveRp int64                    `json:"recommendedCompressionSaveRp"`
	Strategies                   []PaydayPlaybookStrategy `json:"strategies"`
	Groups                       []PaydayPlaybookGroup    `json:"groups"`
	SurplusActionHint            string                   `json:"surplusActionHint"`
}

func BuildPaydayPlaybook(req PaydayPlaybookRequest) PaydayPlaybookResult {
	cycleDays := req.CycleDays
	if cycleDays <= 0 {
		cycleDays = 30
	}
	minDaily := req.MinimumSurvivalDailyRp
	if minDaily <= 0 {
		minDaily = 35000
	}
	minLivingPool := minDaily * int64(cycleDays)
	opShield := req.RoutineBillsTotalRp + req.PlannedDailyLivingRp

	sortedBills := make([]PlaybookBillItem, len(req.Bills))
	copy(sortedBills, req.Bills)
	sort.SliceStable(sortedBills, func(i, j int) bool {
		if sortedBills[i].DueDateIso == sortedBills[j].DueDateIso {
			return sortedBills[i].DueDay < sortedBills[j].DueDay
		}
		if sortedBills[i].DueDateIso != "" && sortedBills[j].DueDateIso != "" {
			return sortedBills[i].DueDateIso < sortedBills[j].DueDateIso
		}
		return sortedBills[i].DueDay < sortedBills[j].DueDay
	})

	var totalObligations int64
	var unsettledObligations int64
	var paylaterTotal int64
	var wave1Bills []PlaybookBillItem
	var wave2Bills []PlaybookBillItem
	var wave1BillsTotal int64

	hasWave2 := req.Wave2InflowRp > 0 && req.Wave2DateIso != ""
	for _, b := range sortedBills {
		totalObligations += b.AmountRp
		if !b.IsSettled {
			unsettledObligations += b.AmountRp
		}
		if b.Category == "PAYLATER" {
			paylaterTotal += b.AmountRp
		}
		isWave1 := false
		if hasWave2 {
			isWave1 = b.DueDateIso != "" && b.DueDateIso < req.Wave2DateIso
		} else {
			isWave1 = b.DueDay <= 17 || b.IsEssential
		}
		if isWave1 {
			wave1Bills = append(wave1Bills, b)
			wave1BillsTotal += b.AmountRp
		} else {
			wave2Bills = append(wave2Bills, b)
		}
	}

	totalInflows := req.Wave1InflowRp + req.Wave2InflowRp
	regime := "HEALTHY_SURPLUS"
	if hasWave2 {
		regime = "MULTI_WAVE"
	} else if totalInflows < opShield+totalObligations {
		regime = "TIGHT_DEFICIT"
	}

	plannedDailyRate := req.PlannedDailyLivingRp / int64(cycleDays)
	var compressionSave int64
	var strategies []PaydayPlaybookStrategy
	var surplusHint string

	switch regime {
	case "MULTI_WAVE":
		bridgeZeroSplit := req.Wave1InflowRp - opShield - wave1BillsTotal
		totalAfterAll := totalInflows - opShield - totalObligations
		safeZero := bridgeZeroSplit >= 0
		shortfallZero := int64(0)
		if bridgeZeroSplit < 0 {
			shortfallZero = -bridgeZeroSplit
		}

		earlyPay := req.SpaylaterEarlyPayAmountRp
		if earlyPay < 0 {
			earlyPay = 0
		}
		if earlyPay > paylaterTotal {
			earlyPay = paylaterTotal
		}
		bridgeWithSplit := bridgeZeroSplit - earlyPay
		shortfallSplit := int64(0)
		if bridgeWithSplit < 0 {
			shortfallSplit = -bridgeWithSplit
		}

		totalAfterWithSavings := totalAfterAll - req.CoreSavingsTargetRp
		if totalAfterWithSavings > 0 && paylaterTotal > 0 {
			surplusHint = fmt.Sprintf(
				"After Wave 2 clears all bills and Core Savings, Rp %s stays flexible.",
				format.Rp(totalAfterWithSavings),
			)
		}

		strategies = []PaydayPlaybookStrategy{
			{
				Key:                    "PROTECT_CASHFLOW",
				Title:                  "Hold Late Bills for Wave 2",
				Subtitle:               "Pay early obligations first; clear PayLater once bonus/THR lands.",
				Recommended:            safeZero,
				DailyLivingRateRp:      plannedDailyRate,
				LowestCashPointRp:      bridgeZeroSplit,
				BillsCoveredRp:         totalObligations,
				ShortfallRp:            shortfallZero,
				SurvivalGuardTriggered: plannedDailyRate < minDaily,
				SummaryNote:            fmt.Sprintf("Keeps a Rp %s liquidity cushion across the bridge window.", format.Rp(maxInt64(0, bridgeZeroSplit))),
			},
			{
				Key:                    "PARTIAL_SPLIT",
				Title:                  "Split PayEarly Anti-Temptation",
				Subtitle:               "Set aside a partial PayLater payment on payday without starving cashflow.",
				Recommended:            !safeZero && bridgeWithSplit >= 0,
				DailyLivingRateRp:      plannedDailyRate,
				LowestCashPointRp:      bridgeWithSplit,
				BillsCoveredRp:         totalObligations,
				ShortfallRp:            shortfallSplit,
				SurvivalGuardTriggered: bridgeWithSplit < 0,
				SummaryNote:            fmt.Sprintf("Pre-commits Rp %s on Wave 1, leaving a Rp %s minimum bridge cushion.", format.Rp(earlyPay), format.Rp(bridgeWithSplit)),
			},
		}

	case "TIGHT_DEFICIT":
		remAfterAllDebt := totalInflows - totalObligations - req.RoutineBillsTotalRp
		forceDailyRate := int64(0)
		if remAfterAllDebt > 0 {
			forceDailyRate = remAfterAllDebt / int64(cycleDays)
		}
		maxPossibleCompress := maxInt64(0, req.PlannedDailyLivingRp-minLivingPool)
		rawDeficit := maxInt64(0, opShield+totalObligations-totalInflows)
		compressionSave = rawDeficit
		if compressionSave > maxPossibleCompress {
			compressionSave = maxPossibleCompress
		}
		compressedLivingPool := req.PlannedDailyLivingRp - compressionSave
		if compressedLivingPool < minLivingPool && totalInflows-req.RoutineBillsTotalRp >= minLivingPool {
			compressedLivingPool = minLivingPool
		}
		safeDailyRate := compressedLivingPool / int64(cycleDays)
		safeDebtCapacity := maxInt64(0, totalInflows-req.RoutineBillsTotalRp-compressedLivingPool)
		coveredDebt := totalObligations
		if coveredDebt > safeDebtCapacity {
			coveredDebt = safeDebtCapacity
		}
		unfundedDebt := maxInt64(0, totalObligations-coveredDebt)
		forceShortfall := maxInt64(0, req.PlannedDailyLivingRp-maxInt64(0, remAfterAllDebt))

		strategies = []PaydayPlaybookStrategy{
			{
				Key:                    "PROTECT_LIVING",
				Title:                  "Protect Living & Triage Late Bills",
				Subtitle:               "Lock transport/work bills and a humane daily floor before paying late-cycle debt.",
				Recommended:            true,
				DailyLivingRateRp:      safeDailyRate,
				LowestCashPointRp:      unfundedDebt * -1,
				BillsCoveredRp:         coveredDebt,
				ShortfallRp:            unfundedDebt,
				SurvivalGuardTriggered: safeDailyRate < minDaily,
				SummaryNote:            fmt.Sprintf("Trims discretionary daily spend by Rp %s to fund Rp %s/day safely.", format.Rp(compressionSave), format.Rp(safeDailyRate)),
			},
			{
				Key:                    "FORCE_PAY_ALL",
				Title:                  "Force-Pay All Debt Upfront",
				Subtitle:               "Pay 100% of obligations on payday and live strictly on whatever remains.",
				Recommended:            false,
				DailyLivingRateRp:      forceDailyRate,
				LowestCashPointRp:      remAfterAllDebt,
				BillsCoveredRp:         totalObligations,
				ShortfallRp:            forceShortfall,
				SurvivalGuardTriggered: forceDailyRate < minDaily,
				SummaryNote:            fmt.Sprintf("Leaves Rp %s/day for food & daily life (high risk of re-borrowing mid-cycle).", format.Rp(forceDailyRate)),
			},
		}

	default: // HEALTHY_SURPLUS
		afterAllZeroDebt := totalInflows - opShield - totalObligations - req.CoreSavingsTargetRp
		accelPrepay := int64(0)
		if afterAllZeroDebt > 0 {
			accelPrepay = afterAllZeroDebt / 2
		}
		if accelPrepay > 0 {
			surplusHint = fmt.Sprintf(
				"You have Rp %s post-savings surplus; allocating Rp %s can knock out upcoming installments early.",
				format.Rp(afterAllZeroDebt),
				format.Rp(accelPrepay),
			)
		} else {
			surplusHint = "Balanced cycle: all obligations and Core Savings are covered cleanly."
		}

		strategies = []PaydayPlaybookStrategy{
			{
				Key:                    "BALANCED",
				Title:                  "Balanced Pay-Yourself-First",
				Subtitle:               "Shield living & transport, fund Core Savings, and clear bills on schedule.",
				Recommended:            true,
				DailyLivingRateRp:      plannedDailyRate,
				LowestCashPointRp:      afterAllZeroDebt,
				BillsCoveredRp:         totalObligations,
				ShortfallRp:            0,
				SurvivalGuardTriggered: false,
				SummaryNote:            fmt.Sprintf("Leaves Rp %s flexible cash after Core Savings.", format.Rp(maxInt64(0, afterAllZeroDebt))),
			},
			{
				Key:                    "ACCELERATED_CLEARANCE",
				Title:                  "Surplus Debt Acceleration",
				Subtitle:               "Put 50% of remaining flexible surplus toward remaining principal reduction.",
				Recommended:            false,
				DailyLivingRateRp:      plannedDailyRate,
				LowestCashPointRp:      afterAllZeroDebt - accelPrepay,
				BillsCoveredRp:         totalObligations,
				ShortfallRp:            0,
				SurvivalGuardTriggered: false,
				SummaryNote:            fmt.Sprintf("Deploys Rp %s extra while keeping Rp %s buffer.", format.Rp(accelPrepay), format.Rp(afterAllZeroDebt-accelPrepay)),
			},
		}
	}

	payNowItems := make([]PlaybookActionItem, 0, len(wave1Bills))
	for _, b := range wave1Bills {
		payNowItems = append(payNowItems, PlaybookActionItem{
			Id:                b.Id,
			Title:             b.Title,
			Category:          b.Category,
			DueDateIso:        b.DueDateIso,
			AmountRp:          b.AmountRp,
			IsSettled:         b.IsSettled,
			RecommendedAction: "PAY_NOW",
			Reason:            "Due inside Wave 1 window",
		})
	}

	waitItems := make([]PlaybookActionItem, 0, len(wave2Bills))
	for _, b := range wave2Bills {
		act := "HOLD_FOR_DUE"
		reason := "Hold until due date or Wave 2 inflow"
		if regime == "TIGHT_DEFICIT" {
			act = "COMPRESS_OR_PARTIAL"
			reason = "Latest-due candidate if cash gap exceeds compressed living savings"
		}
		waitItems = append(waitItems, PlaybookActionItem{
			Id:                b.Id,
			Title:             b.Title,
			Category:          b.Category,
			DueDateIso:        b.DueDateIso,
			AmountRp:          b.AmountRp,
			IsSettled:         b.IsSettled,
			RecommendedAction: act,
			Reason:            reason,
		})
	}

	shieldItems := []PlaybookActionItem{
		{
			Title:             "Routine Bills (Transport & Work Essentials)",
			Category:          "ROUTINE",
			DueDateIso:        req.Wave1DateIso,
			AmountRp:          req.RoutineBillsTotalRp,
			RecommendedAction: "SHIELD",
			Reason:            "Locked upfront for daily commute",
		},
		{
			Title:             "Daily Living Cash Allowance",
			Category:          "LIVING",
			DueDateIso:        req.Wave1DateIso,
			AmountRp:          req.PlannedDailyLivingRp - compressionSave,
			RecommendedAction: "SHIELD",
			Reason:            fmt.Sprintf("Protected across %d-day cycle", cycleDays),
		},
	}

	var waitTotal int64
	for _, w := range waitItems {
		waitTotal += w.AmountRp
	}

	groups := []PaydayPlaybookGroup{
		{
			Key:   "LIVING_AND_ROUTINE_SHIELD",
			Total: req.RoutineBillsTotalRp + (req.PlannedDailyLivingRp - compressionSave),
			Items: shieldItems,
		},
		{
			Key:   "PAY_NOW_WAVE1",
			Total: wave1BillsTotal,
			Items: payNowItems,
		},
		{
			Key:   "WAIT_WAVE2_OR_DUE",
			Total: waitTotal,
			Items: waitItems,
		},
		{
			Key:   "SAVINGS_AND_SURPLUS",
			Total: req.CoreSavingsTargetRp,
			Items: []PlaybookActionItem{
				{
					Title:             "Core Savings Reserve Transfer",
					Category:          "SAVINGS",
					DueDateIso:        req.Wave2DateIso,
					AmountRp:          req.CoreSavingsTargetRp,
					RecommendedAction: "SHIELD",
					Reason:            "Execute once mandatory bills and daily cash are covered",
				},
			},
		},
	}

	return PaydayPlaybookResult{
		Regime:                       regime,
		OperationalShieldRp:          opShield,
		TotalObligationsRp:           totalObligations,
		UnsettledObligationsRp:       unsettledObligations,
		MinLivingPoolRp:              minLivingPool,
		RecommendedCompressionSaveRp: compressionSave,
		Strategies:                   strategies,
		Groups:                       groups,
		SurplusActionHint:            surplusHint,
	}
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}
