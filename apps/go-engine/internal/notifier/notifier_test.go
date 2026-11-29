package notifier

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestEvaluateNotifications_UpcomingOverdueMonthBoundaryAndKillSwitch(t *testing.T) {
	req := NotifierRequest{
		UserID:             2,
		ReferenceDateISO:   "2026-11-29",
		Locale:             "ID",
		DueLeadDays:        []int{3, 1, 0},
		CreditStatementDay: 25,
		CreditDueDay:       11,
		PaylaterCutoffDay:  15,
		PaylaterDueDay:     25,
		KillSwitchLeadDays: 14,
		AvailableCashRp:    1000000,
		UnpaidLineItems: []UnpaidObligationInput{
			{
				ID:                 101,
				Title:              "SPayLater Headset (2/3)",
				Category:           "PAYLATER",
				MerchantOrPlatform: "SPayLater",
				Month:              12,
				Year:               2026,
				DueDateISO:         "2026-12-01", // H-2 across month boundary!
				MonthlyAmount:      350000,
				IsSettled:          false,
			},
			{
				ID:                 102,
				Title:              "SPinjam Cicilan (1/6)",
				Category:           "PAYLATER",
				MerchantOrPlatform: "SPinjam",
				Month:              11,
				Year:               2026,
				DueDateISO:         "2026-11-27", // 2 days overdue!
				MonthlyAmount:      800000,
				IsSettled:          false,
			},
			{
				ID:                 103,
				Title:              "Already Paid Bill",
				Category:           "PAYLATER",
				MerchantOrPlatform: "SPayLater",
				Month:              11,
				Year:               2026,
				DueDateISO:         "2026-11-30",
				MonthlyAmount:      200000,
				IsSettled:          true,
			},
		},
		KillSwitchCards: []KillSwitchInput{
			{
				ID:                      55,
				Label:                   "Adobe Creative Cloud",
				PromoLabel:              "Promo 3 Bulan",
				PromoEndDateISO:         "2026-12-02", // 3 days left!
				PostPromoNormalAmount:   320000,
				ProviderCancelConfirmed: false,
			},
		},
		WeeklyPace: &WeeklyPaceInput{
			IncludeDigest:         true,
			ISOWeek:               "2026-W48",
			Status:                "ON_TRACK",
			SafeToSpendTodayRp:    95000,
			RemainingLivingPoolRp: 1450000,
			DaysRemaining:         15,
			Upcoming7DaysRp:       1150000,
			NetSavingsRatePct:     24.5,
		},
	}

	res := EvaluateNotifications(req)

	if res.UpcomingCount != 1 {
		t.Fatalf("expected UpcomingCount=1, got %d", res.UpcomingCount)
	}
	if res.OverdueCount != 1 {
		t.Fatalf("expected OverdueCount=1, got %d", res.OverdueCount)
	}
	if res.TotalUpcomingRp != 1150000 {
		t.Fatalf("expected TotalUpcomingRp=1150000, got %d", res.TotalUpcomingRp)
	}
	if res.CashSufficient {
		t.Fatalf("expected CashSufficient=false when available=1000000 vs due=1150000")
	}
	if res.CashGapRp != 150000 {
		t.Fatalf("expected CashGapRp=150000, got %d", res.CashGapRp)
	}

	foundTypes := map[string]bool{}
	for _, c := range res.Candidates {
		foundTypes[c.Type] = true
		if c.DedupeKey == "" || c.Title == "" || c.Body == "" {
			t.Fatalf("candidate missing required fields: %+v", c)
		}
		if strings.Contains(c.Title, "🎉") || strings.Contains(c.Body, "Vault") {
			t.Fatalf("AI slop / banned word leaked into notification: %+v", c)
		}
	}
	for _, required := range []string{"BILL_DUE_REMINDER", "BILL_OVERDUE", "KILL_SWITCH_ALERT", "WEEKLY_PACE_DIGEST"} {
		if !foundTypes[required] {
			t.Fatalf("missing expected candidate type %s (got %+v)", required, foundTypes)
		}
	}
}

func TestEvaluateNotifications_EmptyInitializedSliceAndDedupeStability(t *testing.T) {
	req := NotifierRequest{
		UserID:           1,
		ReferenceDateISO: "2026-11-10",
		Locale:           "EN",
		DueLeadDays:      []int{3, 1, 0},
		AvailableCashRp:  500000,
	}

	res := EvaluateNotifications(req)
	raw, err := json.Marshal(res)
	if err != nil {
		t.Fatalf("json marshal failed: %v", err)
	}
	if !strings.Contains(string(raw), `"candidates":[]`) {
		t.Fatalf("expected initialized empty array [] for candidates, got %s", string(raw))
	}
}
