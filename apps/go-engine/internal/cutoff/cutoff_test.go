package cutoff

import (
	"strings"
	"testing"
)

func TestLosslessSplit92kOver3(t *testing.T) {
	slices, total := ComputeSlices(92000, 0, 3, AmountModePrincipalSplit)
	if total != 92000 {
		t.Fatalf("expected total 92000, got %d", total)
	}
	if len(slices) != 3 {
		t.Fatalf("expected 3 slices, got %d", len(slices))
	}
	if slices[0] != 30667 || slices[1] != 30667 || slices[2] != 30666 {
		t.Fatalf("expected [30667 30667 30666], got %v", slices)
	}
	var sum int64
	for _, s := range slices {
		sum += s
	}
	if sum != 92000 {
		t.Fatalf("lossy sum: %d", sum)
	}
}

func TestSPayLaterCutoffRouting(t *testing.T) {
	// User-confirmed Shopee SPayLater H-15 convention:
	// cutoffFormula = DAYS_IN_MONTH - 15 (15th in 30d, 16th in 31d, 13th in non-leap Feb, 14th in leap Feb)
	// >= cutoff rolls +1 month; < cutoff stays in current maturity month (0 offset)

	// 1. 30-day Nov (cutoff = 15): Nov 14 (< 15) -> 11/2026 (due Nov 25); Nov 15 & Nov 23 (>= 15) -> 12/2026 (due Dec 25)
	resNov14 := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 75000,
		TenorMonths:     1,
		PurchaseDate:    "2026-11-14",
	})
	if resNov14.CrossedCutoff || resNov14.CutoffDay != 15 || resNov14.StartPeriodMonth != 11 || resNov14.StartPeriodYear != 2026 || resNov14.FirstDueDateIso != "2026-11-25" {
		t.Fatalf("Nov 14 (< 15) should stay in 11/2026 (due 2026-11-25), got %+v", resNov14)
	}

	resNov15 := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 75000,
		TenorMonths:     1,
		PurchaseDate:    "2026-11-15",
	})
	if !resNov15.CrossedCutoff || resNov15.CutoffDay != 15 || resNov15.StartPeriodMonth != 12 || resNov15.FirstDueDateIso != "2026-12-25" {
		t.Fatalf("Nov 15 (>= 15) should cross cutoff into 12/2026 (due 2026-12-25), got %+v", resNov15)
	}

	resNov23 := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 52000,
		TenorMonths:     1,
		PurchaseDate:    "2026-11-23",
	})
	if !resNov23.CrossedCutoff || resNov23.CutoffDay != 15 || resNov23.StartPeriodMonth != 12 || resNov23.StartPeriodYear != 2026 || resNov23.FirstDueDateIso != "2026-12-25" {
		t.Fatalf("Nov 23 (>= 15) must route to 12/2026 (due 2026-12-25), got %+v", resNov23)
	}

	// 2. 31-day Dec (31 - 15 = 16th cutoff): Dec 15 (< 16) -> 12/2026; Dec 16 (>= 16) -> 01/2027
	resDec15 := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 100000,
		TenorMonths:     1,
		PurchaseDate:    "2026-12-15",
	})
	if resDec15.CrossedCutoff || resDec15.CutoffDay != 16 || resDec15.StartPeriodMonth != 12 || resDec15.FirstDueDateIso != "2026-12-25" {
		t.Fatalf("Dec 15 (< 16) should stay in 12/2026 (due 2026-12-25), got %+v", resDec15)
	}
	resDec16 := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 100000,
		TenorMonths:     1,
		PurchaseDate:    "2026-12-16",
	})
	if !resDec16.CrossedCutoff || resDec16.CutoffDay != 16 || resDec16.StartPeriodMonth != 1 || resDec16.StartPeriodYear != 2027 || resDec16.FirstDueDateIso != "2027-01-25" {
		t.Fatalf("Dec 16 (>= 16) should cross into 01/2027 (due 2027-01-25), got %+v", resDec16)
	}

	// 3. 28-day Feb 2027 (28 - 15 = 13th cutoff) & 29-day leap Feb 2028 (29 - 15 = 14th cutoff)
	resFeb27Pre := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 100000,
		TenorMonths:     1,
		PurchaseDate:    "2027-02-12",
	})
	if resFeb27Pre.CrossedCutoff || resFeb27Pre.CutoffDay != 13 || resFeb27Pre.StartPeriodMonth != 2 || resFeb27Pre.FirstDueDateIso != "2027-02-25" {
		t.Fatalf("Feb 12 2027 (< 13) should stay 02/2027 (due 2027-02-25), got %+v", resFeb27Pre)
	}
	resFeb27Post := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 100000,
		TenorMonths:     1,
		PurchaseDate:    "2027-02-13",
	})
	if !resFeb27Post.CrossedCutoff || resFeb27Post.CutoffDay != 13 || resFeb27Post.StartPeriodMonth != 3 || resFeb27Post.FirstDueDateIso != "2027-03-25" {
		t.Fatalf("Feb 13 2027 (>= 13) should cross 13th cutoff into 03/2027, got %+v", resFeb27Post)
	}
	resFeb28Leap := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		PrincipalAmount: 100000,
		TenorMonths:     1,
		PurchaseDate:    "2028-02-13",
	})
	if resFeb28Leap.CrossedCutoff || resFeb28Leap.CutoffDay != 14 || resFeb28Leap.StartPeriodMonth != 2 {
		t.Fatalf("Feb 13 2028 (leap year, < 14) should stay in 02/2028, got %+v", resFeb28Leap)
	}

	// 4. Modular UI CutoffFormula + DueDay 31 clamping in Feb 2027 (28) & Leap Feb 2028 (29)
	preOff := 0
	postOff := 1
	incFalse := false
	customRes := SimulateCutoff(CutoffRequest{
		Instrument:              InstrumentSPayLater,
		PrincipalAmount:         200000,
		TenorMonths:             1,
		PurchaseDate:            "2027-01-20",
		CutoffFormula:           "MIN(20, DAYS_IN_MONTH - 8)",
		CutoffBoundaryInclusive: &incFalse,
		PreCutoffOffsetMonths:   &preOff,
		PostCutoffOffsetMonths:  &postOff,
		DueDayOverride:          31,
	})
	if customRes.CutoffDay != 20 || customRes.CrossedCutoff || customRes.StartPeriodMonth != 1 || customRes.FirstDueDateIso != "2027-01-31" {
		t.Fatalf("custom formula non-inclusive day 20 <= 20 should stay 01/2027, got %+v", customRes)
	}
	customFeb := SimulateCutoff(CutoffRequest{
		Instrument:              InstrumentSPayLater,
		PrincipalAmount:         200000,
		TenorMonths:             1,
		PurchaseDate:            "2027-02-15",
		CutoffFormula:           "MIN(20, DAYS_IN_MONTH - 8)",
		CutoffBoundaryInclusive: &incFalse,
		PreCutoffOffsetMonths:   &preOff,
		PostCutoffOffsetMonths:  &postOff,
		DueDayOverride:          31,
	})
	if customFeb.CutoffDay != 20 || customFeb.FirstDueDateIso != "2027-02-28" {
		t.Fatalf("Feb 2027 should compute cutoff=20 and clamp dueDay 31 -> 2027-02-28, got %+v", customFeb)
	}
}

func TestCreditCardCutoffRouting(t *testing.T) {
	// Bank Permata CC: statement closes 25th, due 11th of following month
	// 1. Nov 25 -> <= 25th -> due Dec 11 -> DEC '26 (12/2026)
	resBefore := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentCreditCard,
		PrincipalAmount: 77000,
		TenorMonths:     1,
		PurchaseDate:    "2026-11-25",
	})
	if resBefore.CrossedCutoff || resBefore.CutoffDay != 25 || resBefore.DueDay != 11 || resBefore.StartPeriodMonth != 12 || resBefore.FirstDueDateIso != "2026-12-11" {
		t.Fatalf("unexpected Nov 25 Permata CC route: %+v", resBefore)
	}

	// 2. Nov 26 -> >= 26th -> crosses 25th cutoff -> due Jan 11 -> JAN '27 (01/2027)
	resAfter := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentCreditCard,
		PrincipalAmount: 350000,
		TenorMonths:     1,
		PurchaseDate:    "2026-11-26",
	})
	if !resAfter.CrossedCutoff || resAfter.CutoffDay != 25 || resAfter.StartPeriodMonth != 1 || resAfter.StartPeriodYear != 2027 || resAfter.FirstDueDateIso != "2027-01-11" {
		t.Fatalf("unexpected Nov 26 Permata CC route: %+v", resAfter)
	}

	// 3. Weekend 11th due date (2027-03-10 -> due 2027-04-11 Sunday -> H-1 working day Friday 2027-04-09 advisory)
	resWeekendDue := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentCreditCard,
		PrincipalAmount: 250000,
		TenorMonths:     1,
		PurchaseDate:    "2027-03-10",
	})
	if resWeekendDue.FirstDueDateIso != "2027-04-11" || !strings.Contains(resWeekendDue.Advice, "2027-04-09") {
		t.Fatalf("expected H-1 working day advisory (2027-04-09) when 11th falls on Sunday 2027-04-11, got: %s", resWeekendDue.Advice)
	}
}

func TestWaitPastCutoffAdvice(t *testing.T) {
	res := SimulateCutoff(CutoffRequest{
		Instrument:               InstrumentCreditCard,
		PrincipalAmount:          500000,
		TenorMonths:              1,
		PurchaseDate:             "2026-11-22",
		PeriodNetIncome:          5904000,
		CurrentPeriodObligations: 4017341,
		NextPeriodNetIncome:      9840917,
		NextPeriodObligations:    3171115,
		SafeHeadroom:             86659,
	})
	if res.Verdict != "WAIT_PAST_CUTOFF" {
		t.Fatalf("expected WAIT_PAST_CUTOFF on Nov 22 (3d before 25th Permata CC cutoff), got %s (%s)", res.Verdict, res.Advice)
	}
}

func TestSPayLaterFlatInterestAndHandlingFeePricing(t *testing.T) {
	// 1. 0% Promo + 0% fee: Rp 150,000 / 3x = Rp 50,000/mo exact
	promo := SimulateCutoff(CutoffRequest{
		Instrument:             InstrumentSPayLater,
		AmountMode:             AmountModePrincipalSplit,
		PrincipalAmount:        150000,
		TenorMonths:            3,
		PurchaseDate:           "2026-12-03",
		InterestRateMonthlyPct: 0,
		HandlingFeePct:         0,
	})
	if promo.TotalPrincipal != 150000 || promo.HandlingFeeRp != 0 || promo.TotalInterestRp != 0 || promo.TotalPayableRp != 150000 {
		t.Fatalf("unexpected 0%% promo pricing: %+v", promo)
	}
	if promo.MonthlySliceFirst != 50000 || promo.MonthlySliceLast != 50000 {
		t.Fatalf("expected 50000/mo slices, got first=%d last=%d", promo.MonthlySliceFirst, promo.MonthlySliceLast)
	}

	// 2. 2.45% flat/mo + 0% fee: 150,000 * 2.45% * 3 = 11,025 -> total 161,025 -> 53,675/mo
	flatOnly := SimulateCutoff(CutoffRequest{
		Instrument:             InstrumentSPayLater,
		AmountMode:             AmountModePrincipalSplit,
		PrincipalAmount:        150000,
		TenorMonths:            3,
		PurchaseDate:           "2026-12-03",
		InterestRateMonthlyPct: 2.45,
		HandlingFeePct:         0,
	})
	if flatOnly.TotalInterestRp != 11025 || flatOnly.HandlingFeeRp != 0 || flatOnly.TotalPayableRp != 161025 || flatOnly.MonthlySliceFirst != 53675 {
		t.Fatalf("unexpected 2.45%% flat pricing: %+v", flatOnly)
	}

	// 3. 2.45% flat/mo + 1% handling fee: 1,500 + 11,025 = 12,525 -> total 162,525 -> 54,175/mo
	withFee := SimulateCutoff(CutoffRequest{
		Instrument:             InstrumentSPayLater,
		AmountMode:             AmountModePrincipalSplit,
		PrincipalAmount:        150000,
		TenorMonths:            3,
		PurchaseDate:           "2026-12-03",
		InterestRateMonthlyPct: 2.45,
		HandlingFeePct:         1,
	})
	if withFee.HandlingFeeRp != 1500 || withFee.TotalInterestRp != 11025 || withFee.TotalFinancingCostRp != 12525 || withFee.TotalPayableRp != 162525 {
		t.Fatalf("unexpected 2.45%% + 1%% fee pricing: %+v", withFee)
	}
	if withFee.MonthlySliceFirst != 54175 || withFee.MonthlySliceLast != 54175 {
		t.Fatalf("expected 54175/mo, got first=%d last=%d", withFee.MonthlySliceFirst, withFee.MonthlySliceLast)
	}
}

func TestMultiMonthAffordabilityAndSafeDateFinder(t *testing.T) {
	// Case A: 6x Rp 1,200,000 (0% promo = Rp 200k/mo) bought 2026-12-03 (before Dec 16 cutoff).
	// Dec '26 has THR surplus, Jan '27 has underfunded savings (794,983 / 1,000,000), Feb..Jul '27 are healthy (<35% DSR, SelfReward > 100k).
	ctxJanTight := []CutoffMonthSnapshot{
		{Month: 12, Year: 2026, Label: "DEC '26", NetIncomeRp: 9376925, ExistingObligationsRp: 5102594, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 1474331},
		{Month: 1, Year: 2027, Label: "JAN '27", NetIncomeRp: 5941000, ExistingObligationsRp: 3111017, EssentialLivingRp: 2035000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 0},
		{Month: 2, Year: 2027, Label: "FEB '27", NetIncomeRp: 5891000, ExistingObligationsRp: 1500000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 1591000},
		{Month: 3, Year: 2027, Label: "MAR '27", NetIncomeRp: 5891000, ExistingObligationsRp: 940325, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2150675},
		{Month: 4, Year: 2027, Label: "APR '27", NetIncomeRp: 5891000, ExistingObligationsRp: 804055, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2286945},
		{Month: 5, Year: 2027, Label: "MAY '27", NetIncomeRp: 5891000, ExistingObligationsRp: 400000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2691000},
		{Month: 6, Year: 2027, Label: "JUN '27", NetIncomeRp: 5891000, ExistingObligationsRp: 400000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2691000},
		{Month: 7, Year: 2027, Label: "JUL '27", NetIncomeRp: 5891000, ExistingObligationsRp: 400000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2691000},
	}

	resJanTight := SimulateCutoff(CutoffRequest{
		Instrument:     InstrumentSPayLater,
		AmountMode:     AmountModePrincipalSplit,
		PrincipalAmount: 1200000,
		TenorMonths:    6,
		PurchaseDate:   "2026-12-03",
		MonthlyContext: ctxJanTight,
	})
	if len(resJanTight.MonthImpacts) != 6 {
		t.Fatalf("expected 6 monthImpacts, got %d", len(resJanTight.MonthImpacts))
	}
	if resJanTight.MonthImpacts[1].Month != 1 || resJanTight.MonthImpacts[1].Status != "ERODES_SAVINGS" {
		t.Fatalf("expected JAN '27 to have Status=ERODES_SAVINGS, got %+v", resJanTight.MonthImpacts[1])
	}
	if resJanTight.Verdict != "OVER_LIMIT" {
		t.Fatalf("expected OVER_LIMIT when Jan erodes savings and requires jumping 2 cycles to Feb, got %s", resJanTight.Verdict)
	}
	if resJanTight.RecommendedSafeDateIso != "2027-01-16" || resJanTight.RecommendedSafePeriodLabel != "FEB '27" {
		t.Fatalf("expected safe buy date 2027-01-16 (FEB '27), got date=%s period=%s", resJanTight.RecommendedSafeDateIso, resJanTight.RecommendedSafePeriodLabel)
	}

	// Case B: Current Dec '26 alone erodes savings / tight, while starting Jan '27 (1 cycle shift) is all SAFE -> WAIT_PAST_CUTOFF on 2026-12-16
	ctxWaitOneCycle := []CutoffMonthSnapshot{
		{Month: 12, Year: 2026, Label: "DEC '26", NetIncomeRp: 5900000, ExistingObligationsRp: 3300000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 0},
		{Month: 1, Year: 2027, Label: "JAN '27", NetIncomeRp: 6500000, ExistingObligationsRp: 1000000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2700000},
		{Month: 2, Year: 2027, Label: "FEB '27", NetIncomeRp: 6500000, ExistingObligationsRp: 1000000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2700000},
		{Month: 3, Year: 2027, Label: "MAR '27", NetIncomeRp: 6500000, ExistingObligationsRp: 1000000, EssentialLivingRp: 1800000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2700000},
	}
	resWait := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		AmountMode:      AmountModePrincipalSplit,
		PrincipalAmount: 600000,
		TenorMonths:     3,
		PurchaseDate:    "2026-12-12",
		MonthlyContext:  ctxWaitOneCycle,
	})
	if resWait.Verdict != "WAIT_PAST_CUTOFF" || resWait.RecommendedSafeDateIso != "2026-12-16" || resWait.RecommendedSafePeriodLabel != "JAN '27" {
		t.Fatalf("expected WAIT_PAST_CUTOFF -> 2026-12-16 (JAN '27), got verdict=%s date=%s period=%s", resWait.Verdict, resWait.RecommendedSafeDateIso, resWait.RecommendedSafePeriodLabel)
	}

	// Case C: Safe across all 6 months -> Verdict=SAFE and RecommendedSafeDateIso == ""
	resSafe := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentSPayLater,
		AmountMode:      AmountModePrincipalSplit,
		PrincipalAmount: 600000,
		TenorMonths:     3,
		PurchaseDate:    "2027-01-16",
		MonthlyContext:  ctxJanTight,
	})
	if resSafe.Verdict != "SAFE" || resSafe.RecommendedSafeDateIso != "" || resSafe.StartPeriodLabel != "FEB '27" {
		t.Fatalf("expected SAFE on 2027-01-16 (FEB '27) with empty safe date, got %+v", resSafe)
	}
}

func TestPermataSimplePayInstallmentRulesAndMonth1AdminFee(t *testing.T) {
	ctx := []CutoffMonthSnapshot{
		{Month: 2, Year: 2027, Label: "FEB '27", NetIncomeRp: 5866000, ExistingObligationsRp: 3119045, EssentialLivingRp: 1500000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 0},
		{Month: 3, Year: 2027, Label: "MAR '27", NetIncomeRp: 5891000, ExistingObligationsRp: 1837207, EssentialLivingRp: 1500000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 1018793},
		{Month: 4, Year: 2027, Label: "APR '27", NetIncomeRp: 5766000, ExistingObligationsRp: 1246563, EssentialLivingRp: 1500000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 1484437},
		{Month: 5, Year: 2027, Label: "MAY '27", NetIncomeRp: 5916000, ExistingObligationsRp: 754740, EssentialLivingRp: 1500000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2126260},
		{Month: 6, Year: 2027, Label: "JUN '27", NetIncomeRp: 5891000, ExistingObligationsRp: 703833, EssentialLivingRp: 1500000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2152167},
		{Month: 7, Year: 2027, Label: "JUL '27", NetIncomeRp: 5841000, ExistingObligationsRp: 489634, EssentialLivingRp: 1500000, SavingsTargetRp: 1000000, CurrentSelfRewardRp: 2316366},
	}

	res := SimulateCutoff(CutoffRequest{
		Instrument:             InstrumentCreditCard,
		AmountMode:             AmountModePrincipalSplit,
		PrincipalAmount:        600000,
		TenorMonths:            12,
		PurchaseDate:           "2026-12-28",
		InterestRateMonthlyPct: 0.55,
		FixedAdminFeeRp:        25000,
		MonthlyContext:         ctx,
	})

	if !res.CrossedCutoff || res.CutoffDay != 25 || res.StartPeriodMonth != 2 || res.StartPeriodYear != 2027 || res.FirstDueDateIso != "2027-02-11" {
		t.Fatalf("unexpected SimplePay routing: %+v", res)
	}
	if res.EndPeriodMonth != 1 || res.EndPeriodYear != 2028 {
		t.Fatalf("expected EndPeriod 01/2028, got %02d/%d", res.EndPeriodMonth, res.EndPeriodYear)
	}
	if res.TotalPrincipal != 600000 || res.HandlingFeeRp != 0 || res.TotalInterestRp != 39600 || res.FixedAdminFeeRp != 25000 || res.TotalFinancingCostRp != 64600 || res.TotalPayableRp != 664600 {
		t.Fatalf("unexpected SimplePay pricing: %+v", res)
	}
	if res.MonthlySliceFirst != 78300 || res.MonthlySliceLast != 53300 {
		t.Fatalf("expected first=78300 last=53300, got first=%d last=%d", res.MonthlySliceFirst, res.MonthlySliceLast)
	}
	var sum int64
	for i, sl := range res.Slices {
		sum += sl.Amount
		if i == 0 && sl.Amount != 78300 {
			t.Fatalf("expected slice[0] == 78300, got %d", sl.Amount)
		}
		if i > 0 && sl.Amount != 53300 {
			t.Fatalf("expected slice[%d] == 53300, got %d", i, sl.Amount)
		}
	}
	if sum != 664600 {
		t.Fatalf("expected sum(Slices) == 664600, got %d", sum)
	}
	if len(res.MonthImpacts) != 12 || res.MonthImpacts[0].SliceAmountRp != 78300 || res.MonthImpacts[1].SliceAmountRp != 53300 {
		t.Fatalf("expected MonthImpacts[0]=78300 and [1]=53300, got %+v", res.MonthImpacts)
	}

	cashRes := SimulateCutoff(CutoffRequest{
		Instrument:      InstrumentCash,
		AmountMode:      AmountModePrincipalSplit,
		PrincipalAmount: 600000,
		TenorMonths:     1,
		PurchaseDate:    "2026-12-28",
		FixedAdminFeeRp: 25000,
	})
	if cashRes.FixedAdminFeeRp != 0 || cashRes.TotalFinancingCostRp != 0 || cashRes.TotalPayableRp != 600000 {
		t.Fatalf("expected CASH to force FixedAdminFeeRp=0, got %+v", cashRes)
	}
}
