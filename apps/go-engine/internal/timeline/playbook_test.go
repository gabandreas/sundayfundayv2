package timeline

import "testing"

func TestBuildPaydayPlaybookMultiWaveDec2026(t *testing.T) {
	res := BuildPaydayPlaybook(PaydayPlaybookRequest{
		Month:                     12,
		Year:                      2026,
		CycleDays:                 31,
		Wave1DateIso:              "2026-11-27",
		Wave1InflowRp:             5543500,
		Wave2DateIso:              "2026-12-18",
		Wave2InflowRp:             3833425,
		RoutineBillsTotalRp:       300000,
		PlannedDailyLivingRp:      1500000,
		MinimumSurvivalDailyRp:    35000,
		CoreSavingsTargetRp:       1000000,
		SpaylaterEarlyPayAmountRp: 1200000,
		Bills: []PlaybookBillItem{
			{Id: 733, Title: "Pinjaman Teman — Nov 26", Category: "PERSONAL_DEBT", DueDay: 1, DueDateIso: "2026-12-01", AmountRp: 100000},
			{Id: 732, Title: "SPinjam Rp 200k Emergency Payoff", Category: "PERSONAL_DEBT", DueDay: 1, DueDateIso: "2026-12-01", AmountRp: 226719},
			{Id: 36, Title: "SPinjam Rp 900k (1/3)", Category: "PERSONAL_DEBT", DueDay: 8, DueDateIso: "2026-12-08", AmountRp: 335578},
			{Id: 901, Title: "Permata Credit Card", Category: "CREDIT_CARD", DueDay: 11, DueDateIso: "2026-12-11", AmountRp: 704196},
			{Id: 39, Title: "SPinjam Rp 500k (1/3)", Category: "PERSONAL_DEBT", DueDay: 17, DueDateIso: "2026-12-17", AmountRp: 186432},
			{Id: 32, Title: "SPinjam Oct 23 (2/3)", Category: "PERSONAL_DEBT", DueDay: 23, DueDateIso: "2026-12-23", AmountRp: 73387},
			{Id: 34, Title: "SPinjam Oct 24 (2/3)", Category: "PERSONAL_DEBT", DueDay: 24, DueDateIso: "2026-12-24", AmountRp: 74573},
			{Id: 8, Title: "SPayLater Bill (25th)", Category: "PAYLATER", DueDay: 25, DueDateIso: "2026-12-25", AmountRp: 3066136},
		},
	})

	if res.Regime != "MULTI_WAVE" {
		t.Fatalf("expected MULTI_WAVE regime, got %s", res.Regime)
	}
	if len(res.Strategies) != 2 {
		t.Fatalf("expected 2 comparison strategies, got %d", len(res.Strategies))
	}
	if !res.Strategies[0].Recommended || res.Strategies[0].Key != "PROTECT_CASHFLOW" {
		t.Fatalf("expected Strategy 0 PROTECT_CASHFLOW recommended, got %+v", res.Strategies[0])
	}
	if res.Strategies[0].LowestCashPointRp != 2190575 {
		t.Fatalf("expected Protect Cashflow min cushion 2190575, got %d", res.Strategies[0].LowestCashPointRp)
	}
	if res.Strategies[1].Key != "PARTIAL_SPLIT" {
		t.Fatalf("expected Strategy 1 PARTIAL_SPLIT, got %s", res.Strategies[1].Key)
	}
	if res.Strategies[1].LowestCashPointRp != 990575 {
		t.Fatalf("expected Split min cushion 990575 (2190575 - 1200000), got %d", res.Strategies[1].LowestCashPointRp)
	}
	if res.OperationalShieldRp != 1800000 {
		t.Fatalf("expected OperationalShieldRp 1800000, got %d", res.OperationalShieldRp)
	}
}

func TestBuildPaydayPlaybookTightDeficitProtectsSurvivalFloor(t *testing.T) {
	res := BuildPaydayPlaybook(PaydayPlaybookRequest{
		Month:                  11,
		Year:                   2026,
		CycleDays:              30,
		Wave1DateIso:           "2026-10-28",
		Wave1InflowRp:          5891000,
		RoutineBillsTotalRp:    400000,
		PlannedDailyLivingRp:   1720316,
		MinimumSurvivalDailyRp: 35000,
		CoreSavingsTargetRp:    1000000,
		Bills: []PlaybookBillItem{
			{Id: 10, Title: "Permata CC", Category: "CREDIT_CARD", DueDay: 11, DueDateIso: "2026-11-11", AmountRp: 1060900},
			{Id: 11, Title: "SPinjam Legacy", Category: "PERSONAL_DEBT", DueDay: 20, DueDateIso: "2026-11-20", AmountRp: 197960},
			{Id: 12, Title: "SPayLater Bill", Category: "PAYLATER", DueDay: 25, DueDateIso: "2026-11-25", AmountRp: 3264116},
		},
	})

	if res.Regime != "TIGHT_DEFICIT" {
		t.Fatalf("expected TIGHT_DEFICIT regime, got %s", res.Regime)
	}
	// Force-pay all debt leaves: 5,891,000 - 4,522,976 - 400,000 = 968,024 / 30 = 32,267/day (< 35,000 survival threshold)
	if !res.Strategies[1].SurvivalGuardTriggered {
		t.Fatalf("expected Force-Pay strategy to trigger SurvivalGuard when daily rate drops to %d < 35000", res.Strategies[1].DailyLivingRateRp)
	}
	if !res.Strategies[0].Recommended || res.Strategies[0].Key != "PROTECT_LIVING" {
		t.Fatalf("expected Protect Living recommended in tight deficit, got %+v", res.Strategies[0])
	}
	// Protect living shields routine (400,000) + min survival living (35,000 * 30 = 1,050,000) -> max debt funded safely without borrowing = 4,441,000
	if res.Strategies[0].DailyLivingRateRp < 35000 {
		t.Fatalf("expected Protect Living daily rate >= 35000, got %d", res.Strategies[0].DailyLivingRateRp)
	}
}

func TestBuildPaydayPlaybookHealthySurplusInsights(t *testing.T) {
	res := BuildPaydayPlaybook(PaydayPlaybookRequest{
		Month:                  3,
		Year:                   2027,
		CycleDays:              31,
		Wave1DateIso:           "2027-02-26",
		Wave1InflowRp:          5891000,
		RoutineBillsTotalRp:    300000,
		PlannedDailyLivingRp:   1500000,
		MinimumSurvivalDailyRp: 35000,
		CoreSavingsTargetRp:    1000000,
		Bills: []PlaybookBillItem{
			{Id: 20, Title: "Permata CC", Category: "CREDIT_CARD", DueDay: 11, DueDateIso: "2027-03-11", AmountRp: 626256},
			{Id: 21, Title: "SPayLater Bill", Category: "PAYLATER", DueDay: 25, DueDateIso: "2027-03-25", AmountRp: 207740},
		},
	})

	if res.Regime != "HEALTHY_SURPLUS" {
		t.Fatalf("expected HEALTHY_SURPLUS regime, got %s", res.Regime)
	}
	if res.SurplusActionHint == "" {
		t.Fatal("expected non-empty SurplusActionHint on healthy surplus month")
	}
	if len(res.Strategies) != 2 || res.Strategies[0].Key != "BALANCED" || res.Strategies[1].Key != "ACCELERATED_CLEARANCE" {
		t.Fatalf("unexpected strategies for surplus month: %+v", res.Strategies)
	}
}
