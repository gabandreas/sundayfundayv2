package cutoff

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"sundayfunday.erp/go-engine/internal/format"
	"sundayfunday.erp/go-engine/internal/formula"
)

type Instrument string

const (
	InstrumentSPayLater    Instrument = "SPAYLATER"
	InstrumentCreditCard   Instrument = "CREDIT_CARD"
	InstrumentSPinjam      Instrument = "SPINJAM"
	InstrumentPersonalDebt Instrument = "PERSONAL_DEBT"
	InstrumentCash         Instrument = "CASH"
)

type AmountMode string

const (
	AmountModePrincipalSplit AmountMode = "PRINCIPAL_SPLIT"
	AmountModeFixedMonthly   AmountMode = "FIXED_MONTHLY"
)

type CutoffMonthSnapshot struct {
	Month                 int    `json:"month"`
	Year                  int    `json:"year"`
	Label                 string `json:"label"`
	NetIncomeRp           int64  `json:"netIncomeRp"`
	ExistingObligationsRp int64  `json:"existingObligationsRp"`
	EssentialLivingRp     int64  `json:"essentialLivingRp"`
	SavingsTargetRp       int64  `json:"savingsTargetRp"`
	CurrentSelfRewardRp   int64  `json:"currentSelfRewardRp"`
	IsLocked              bool   `json:"isLocked,omitempty"`
}

type CutoffMonthImpact struct {
	Month                   int     `json:"month"`
	Year                    int     `json:"year"`
	Label                   string  `json:"label"`
	SliceBadge              string  `json:"sliceBadge"`
	SliceAmountRp           int64   `json:"sliceAmountRp"`
	ExistingObligationsRp   int64   `json:"existingObligationsRp"`
	TotalObligationsAfterRp int64   `json:"totalObligationsAfterRp"`
	NetIncomeRp             int64   `json:"netIncomeRp"`
	SavingsTargetRp         int64   `json:"savingsTargetRp"`
	SavingsAfterRp          int64   `json:"savingsAfterRp"`
	SelfRewardAfterRp       int64   `json:"selfRewardAfterRp"`
	DeficitAfterRp          int64   `json:"deficitAfterRp"`
	DsrBeforePct            float64 `json:"dsrBeforePct"`
	DsrAfterPct             float64 `json:"dsrAfterPct"`
	Status                  string  `json:"status"` // SAFE | TIGHT | ERODES_SAVINGS | DEFICIT | LOCKED
}

type CutoffRequest struct {
	Title                    string                `json:"title"`
	Instrument               Instrument            `json:"instrument"`
	AmountMode               AmountMode            `json:"amountMode"`
	PrincipalAmount          int64                 `json:"principalAmount"`
	MonthlyAmount            int64                 `json:"monthlyAmount"`
	TenorMonths              int                   `json:"tenorMonths"`
	InterestRateMonthlyPct   float64               `json:"interestRateMonthlyPct,omitempty"`
	HandlingFeePct           float64               `json:"handlingFeePct,omitempty"`
	FixedAdminFeeRp          int64                 `json:"fixedAdminFeeRp,omitempty"`
	PurchaseDate             string                `json:"purchaseDate"` // YYYY-MM-DD
	DueDayOverride           int                   `json:"dueDayOverride"`
	CutoffFormula            string                `json:"cutoffFormula,omitempty"`
	CutoffBoundaryInclusive  *bool                 `json:"cutoffBoundaryInclusive,omitempty"`
	PreCutoffOffsetMonths    *int                  `json:"preCutoffOffsetMonths,omitempty"`
	PostCutoffOffsetMonths   *int                  `json:"postCutoffOffsetMonths,omitempty"`
	DueShiftRule             string                `json:"dueShiftRule,omitempty"`
	AnchorDay                int                   `json:"anchorDay,omitempty"`
	HoldPastCutoff           bool                  `json:"holdPastCutoff"`
	StartMonthOverride       int                   `json:"startMonthOverride"`
	StartYearOverride        int                   `json:"startYearOverride"`
	PeriodNetIncome          int64                 `json:"periodNetIncome"`
	CurrentPeriodObligations int64                 `json:"currentPeriodObligations"`
	NextPeriodObligations    int64                 `json:"nextPeriodObligations"`
	NextPeriodNetIncome      int64                 `json:"nextPeriodNetIncome"`
	SafeHeadroom             int64                 `json:"safeHeadroom"`
	MonthlyContext           []CutoffMonthSnapshot `json:"monthlyContext,omitempty"`
}

type ScheduleSlice struct {
	Index      int    `json:"index"`
	TotalTenor int    `json:"totalTenor"`
	SliceBadge string `json:"sliceBadge"`
	PeriodMonth int   `json:"periodMonth"`
	PeriodYear  int   `json:"periodYear"`
	PeriodLabel string `json:"periodLabel"`
	DueMonth   int    `json:"dueMonth"`
	DueYear    int    `json:"dueYear"`
	DueDay     int    `json:"dueDay"`
	DueDateIso string `json:"dueDateIso"`
	Amount     int64  `json:"amount"`
}

type CutoffResult struct {
	Instrument                 Instrument          `json:"instrument"`
	AmountMode                 AmountMode          `json:"amountMode"`
	TotalPrincipal             int64               `json:"totalPrincipal"`
	InterestRateMonthlyPct     float64             `json:"interestRateMonthlyPct"`
	HandlingFeePct             float64             `json:"handlingFeePct"`
	HandlingFeeRp              int64               `json:"handlingFeeRp"`
	TotalInterestRp            int64               `json:"totalInterestRp"`
	FixedAdminFeeRp            int64               `json:"fixedAdminFeeRp"`
	TotalFinancingCostRp       int64               `json:"totalFinancingCostRp"`
	TotalPayableRp             int64               `json:"totalPayableRp"`
	MonthlySliceFirst          int64               `json:"monthlySliceFirst"`
	MonthlySliceLast           int64               `json:"monthlySliceLast"`
	TenorMonths                int                 `json:"tenorMonths"`
	CutoffDay                  int                 `json:"cutoffDay"`
	DueDay                     int                 `json:"dueDay"`
	CrossedCutoff              bool                `json:"crossedCutoff"`
	StartPeriodMonth           int                 `json:"startPeriodMonth"`
	StartPeriodYear            int                 `json:"startPeriodYear"`
	StartPeriodLabel           string              `json:"startPeriodLabel"`
	FirstDueMonth              int                 `json:"firstDueMonth"`
	FirstDueYear               int                 `json:"firstDueYear"`
	FirstDueDateIso            string              `json:"firstDueDateIso"`
	EndPeriodMonth             int                 `json:"endPeriodMonth"`
	EndPeriodYear              int                 `json:"endPeriodYear"`
	EndPeriodLabel             string              `json:"endPeriodLabel"`
	DsrBeforePercent           float64             `json:"dsrBeforePercent"`
	DsrAfterPercent            float64             `json:"dsrAfterPercent"`
	NextDsrAfterPercent        float64             `json:"nextDsrAfterPercent"`
	PeakDsrAfterPct            float64             `json:"peakDsrAfterPct"`
	MinSelfRewardAfterRp       int64               `json:"minSelfRewardAfterRp"`
	TotalDeficitCreatedRp      int64               `json:"totalDeficitCreatedRp"`
	ErodesSavingsMonths        int                 `json:"erodesSavingsMonths"`
	SafeHeadroomRemaining      int64               `json:"safeHeadroomRemaining"`
	DaysUntilCutoff            int                 `json:"daysUntilCutoff"`
	Verdict                    string              `json:"verdict"` // SAFE | CAUTION | WAIT_PAST_CUTOFF | OVER_LIMIT
	Advice                     string              `json:"advice"`
	RoutingSummary             string              `json:"routingSummary"`
	RecommendedSafeDateIso     string              `json:"recommendedSafeDateIso"`
	RecommendedSafePeriodLabel string              `json:"recommendedSafePeriodLabel"`
	RecommendedStartMonth      int                 `json:"recommendedStartMonth"`
	RecommendedStartYear       int                 `json:"recommendedStartYear"`
	RecommendedWaitDays        int                 `json:"recommendedWaitDays"`
	Slices                     []ScheduleSlice     `json:"slices"`
	MonthImpacts               []CutoffMonthImpact `json:"monthImpacts"`
}

var monthShort = []string{
	"JAN", "FEB", "MAR", "APR", "MAY", "JUN",
	"JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
}

func FormatPeriodLabel(m, y int) string {
	if m < 1 || m > 12 {
		return fmt.Sprintf("%02d/%d", m, y)
	}
	return fmt.Sprintf("%s '%02d", monthShort[m-1], y%100)
}

func AddMonths(m, y, offset int) (int, int) {
	total := y*12 + (m - 1) + offset
	newY := total / 12
	newM := (total % 12)
	if newM < 0 {
		newM += 12
		newY--
	}
	return newM + 1, newY
}

func daysInMonth(m, y int) int {
	switch m {
	case 1, 3, 5, 7, 8, 10, 12:
		return 31
	case 4, 6, 9, 11:
		return 30
	case 2:
		if (y%4 == 0 && y%100 != 0) || (y%400 == 0) {
			return 29
		}
		return 28
	default:
		return 30
	}
}

func parseDateParts(iso string) (int, int, int, bool) {
	datePart := strings.Split(strings.TrimSpace(iso), "T")[0]
	parts := strings.Split(datePart, "-")
	if len(parts) != 3 {
		return 0, 0, 0, false
	}
	y, err1 := strconv.Atoi(parts[0])
	m, err2 := strconv.Atoi(parts[1])
	d, err3 := strconv.Atoi(parts[2])
	if err1 != nil || err2 != nil || err3 != nil || m < 1 || m > 12 || d < 1 || d > 31 {
		return 0, 0, 0, false
	}
	return y, m, d, true
}

// ComputeSlices performs exact int64 lossless distribution.
// Remainder (+1 Rp) is assigned to the earliest slices so sum(slices) == principalAmount exactly.
func ComputeSlices(principal int64, monthly int64, tenor int, mode AmountMode) ([]int64, int64) {
	if tenor < 1 {
		tenor = 1
	}
	slices := make([]int64, tenor)
	if mode == AmountModeFixedMonthly && monthly > 0 {
		for i := 0; i < tenor; i++ {
			slices[i] = monthly
		}
		return slices, monthly * int64(tenor)
	}

	if principal <= 0 && monthly > 0 {
		for i := 0; i < tenor; i++ {
			slices[i] = monthly
		}
		return slices, monthly * int64(tenor)
	}

	if principal < 0 {
		principal = 0
	}
	base := principal / int64(tenor)
	rem := int(principal % int64(tenor))
	for i := 0; i < tenor; i++ {
		if i < rem {
			slices[i] = base + 1
		} else {
			slices[i] = base
		}
	}
	return slices, principal
}

func roundHalfUp(v float64) int64 {
	return int64(math.Floor(v + 0.5))
}

func ComputeInstallmentPricing(principal int64, monthly int64, tenor int, mode AmountMode, inst Instrument, rateMonthlyPct float64, handlingFeePct float64, fixedAdminFeeRp int64) ([]int64, int64, float64, float64, int64, int64, int64, int64, int64) {
	if tenor < 1 {
		tenor = 1
	}
	rate := rateMonthlyPct
	if rate < 0 {
		rate = 0
	} else if rate > 20 {
		rate = 20
	}
	rate = math.Round(rate*100) / 100

	fee := handlingFeePct
	if fee < 0 {
		fee = 0
	} else if fee > 15 {
		fee = 15
	}
	fee = math.Round(fee*100) / 100

	fixedFee := fixedAdminFeeRp
	if fixedFee < 0 {
		fixedFee = 0
	} else if fixedFee > 10000000 {
		fixedFee = 10000000
	}

	if inst == InstrumentCash {
		rate = 0
		fee = 0
		fixedFee = 0
	}

	if mode == AmountModeFixedMonthly && monthly > 0 {
		slices, basePrincipal := ComputeSlices(principal, monthly, tenor, mode)
		return slices, basePrincipal, 0, 0, 0, 0, 0, 0, basePrincipal
	}

	if principal <= 0 && monthly > 0 {
		slices, basePrincipal := ComputeSlices(0, monthly, tenor, mode)
		return slices, basePrincipal, 0, 0, 0, 0, 0, 0, basePrincipal
	}

	basePrincipal := principal
	if basePrincipal < 0 {
		basePrincipal = 0
	}
	handlingFeeRp := roundHalfUp(float64(basePrincipal) * (fee / 100.0))
	totalInterestRp := roundHalfUp(float64(basePrincipal) * (rate / 100.0) * float64(tenor))
	baseTotal := basePrincipal + handlingFeeRp + totalInterestRp
	slices, _ := ComputeSlices(baseTotal, monthly, tenor, AmountModePrincipalSplit)
	if fixedFee > 0 && len(slices) > 0 {
		slices[0] += fixedFee
	}
	totalFinancingCostRp := handlingFeeRp + totalInterestRp + fixedFee
	totalPayableRp := basePrincipal + totalFinancingCostRp
	return slices, basePrincipal, rate, fee, handlingFeeRp, totalInterestRp, fixedFee, totalFinancingCostRp, totalPayableRp
}

func evalImpactsForStart(
	startM int,
	startY int,
	inst Instrument,
	rawAmounts []int64,
	ctxMap map[string]CutoffMonthSnapshot,
	lastCtx CutoffMonthSnapshot,
) ([]CutoffMonthImpact, float64, int64, int64, int, bool, bool) {
	tenor := len(rawAmounts)
	impacts := make([]CutoffMonthImpact, 0, tenor)
	var peakDsr float64
	var minSelfReward int64
	var totalDeficit int64
	var erodesSavingsCount int
	hasCriticalIssue := false

	for i := 0; i < tenor; i++ {
		pM, pY := AddMonths(startM, startY, i)
		key := fmt.Sprintf("%d-%d", pY, pM)
		snap, ok := ctxMap[key]
		if !ok {
			snap = lastCtx
			snap.Month = pM
			snap.Year = pY
			snap.Label = FormatPeriodLabel(pM, pY)
			snap.IsLocked = false
		}
		netInc := snap.NetIncomeRp
		if netInc < 0 {
			netInc = 0
		}
		exObl := snap.ExistingObligationsRp
		if exObl < 0 {
			exObl = 0
		}
		ess := snap.EssentialLivingRp
		if ess < 0 {
			ess = 0
		}
		savTarget := snap.SavingsTargetRp
		if savTarget < 0 {
			savTarget = 0
		}
		sliceAmt := rawAmounts[i]
		totalOblAfter := exObl + sliceAmt
		if inst == InstrumentCash {
			totalOblAfter = exObl
		}

		dsrBefore := 0.0
		dsrAfter := 0.0
		if netInc > 0 {
			dsrBefore = round1Decimal((float64(exObl) / float64(netInc)) * 100.0)
			dsrAfter = round1Decimal((float64(totalOblAfter) / float64(netInc)) * 100.0)
		}

		freeAfter := netInc - ess - exObl - sliceAmt
		var savingsAfter int64
		if freeAfter > 0 {
			if freeAfter >= savTarget {
				savingsAfter = savTarget
			} else {
				savingsAfter = freeAfter
			}
		}
		var selfRewardAfter int64
		if freeAfter > savTarget {
			selfRewardAfter = freeAfter - savTarget
		}
		var deficitAfter int64
		if freeAfter < 0 {
			deficitAfter = -freeAfter
		}

		status := "SAFE"
		if snap.IsLocked {
			status = "LOCKED"
			hasCriticalIssue = true
		} else if deficitAfter > 0 {
			status = "DEFICIT"
			hasCriticalIssue = true
		} else if savTarget > 0 && savingsAfter < savTarget {
			status = "ERODES_SAVINGS"
			hasCriticalIssue = true
			erodesSavingsCount++
		} else if (inst != InstrumentCash && dsrAfter >= 35.0) || selfRewardAfter < 100000 {
			status = "TIGHT"
		}

		if i == 0 || dsrAfter > peakDsr {
			peakDsr = dsrAfter
		}
		if i == 0 || selfRewardAfter < minSelfReward {
			minSelfReward = selfRewardAfter
		}
		totalDeficit += deficitAfter

		label := snap.Label
		if strings.TrimSpace(label) == "" {
			label = FormatPeriodLabel(pM, pY)
		}
		impacts = append(impacts, CutoffMonthImpact{
			Month:                   pM,
			Year:                    pY,
			Label:                   label,
			SliceBadge:              fmt.Sprintf("%d/%d", i+1, tenor),
			SliceAmountRp:           sliceAmt,
			ExistingObligationsRp:   exObl,
			TotalObligationsAfterRp: totalOblAfter,
			NetIncomeRp:             netInc,
			SavingsTargetRp:         savTarget,
			SavingsAfterRp:          savingsAfter,
			SelfRewardAfterRp:       selfRewardAfter,
			DeficitAfterRp:          deficitAfter,
			DsrBeforePct:            dsrBefore,
			DsrAfterPct:             dsrAfter,
			Status:                  status,
		})
	}

	allStrictHealthy := !hasCriticalIssue && minSelfReward >= 100000 && (inst == InstrumentCash || peakDsr < 35.0)
	return impacts, peakDsr, minSelfReward, totalDeficit, erodesSavingsCount, hasCriticalIssue, allStrictHealthy
}

func resolveSafeBuyDateIso(
	inst Instrument,
	candM int,
	candY int,
	cutoffFormula string,
	inclusive bool,
	preOffset int,
	dueDay int,
	paydayAnchor int,
) string {
	switch inst {
	case InstrumentCreditCard:
		p2M, p2Y := AddMonths(candM, candY, -2)
		cut := 25
		if !inclusive {
			safeDay := cut + 1
			if safeDay > daysInMonth(p2M, p2Y) {
				safeDay = daysInMonth(p2M, p2Y)
			}
			return fmt.Sprintf("%04d-%02d-%02d", p2Y, p2M, safeDay)
		}
		return fmt.Sprintf("%04d-%02d-%02d", p2Y, p2M, cut)
	case InstrumentSPayLater:
		prevM, prevY := AddMonths(candM, candY, -1)
		fallbackCut := daysInMonth(prevM, prevY) - 15
		cut, _ := formula.ResolveCutoffDayForMonth(cutoffFormula, fallbackCut, 1, prevM, prevY, dueDay, paydayAnchor)
		safeDay := cut
		if !inclusive {
			safeDay = cut + 1
		}
		if safeDay > daysInMonth(prevM, prevY) {
			safeDay = daysInMonth(prevM, prevY)
		}
		return fmt.Sprintf("%04d-%02d-%02d", prevY, prevM, safeDay)
	default:
		if preOffset == 1 {
			prevM, prevY := AddMonths(candM, candY, -1)
			return fmt.Sprintf("%04d-%02d-01", prevY, prevM)
		}
		return fmt.Sprintf("%04d-%02d-01", candY, candM)
	}
}

func calendarDaysBetween(fromY, fromM, fromD int, toIso string) int {
	tY, tM, tD, ok := parseDateParts(toIso)
	if !ok {
		return 0
	}
	t1 := time.Date(fromY, time.Month(fromM), fromD, 0, 0, 0, 0, time.UTC)
	t2 := time.Date(tY, time.Month(tM), tD, 0, 0, 0, 0, time.UTC)
	diff := int(t2.Sub(t1).Hours() / 24)
	if diff < 0 {
		return 0
	}
	return diff
}

func round1Decimal(v float64) float64 {
	return math.Round(v*10) / 10
}

func isIndonesianHolidayIso(iso string) bool {
	return iso == "2026-12-25" || iso == "2027-01-01"
}

func resolvePreviousBusinessDayIso(y, m, d int) (string, bool) {
	dt := time.Date(y, time.Month(m), d, 0, 0, 0, 0, time.UTC)
	iso := dt.Format("2006-01-02")
	isNonWorking := dt.Weekday() == time.Saturday || dt.Weekday() == time.Sunday || isIndonesianHolidayIso(iso)
	if !isNonWorking {
		return iso, false
	}
	for {
		dt = dt.AddDate(0, 0, -1)
		candIso := dt.Format("2006-01-02")
		if dt.Weekday() != time.Saturday && dt.Weekday() != time.Sunday && !isIndonesianHolidayIso(candIso) {
			return candIso, true
		}
	}
}

func SimulateCutoff(req CutoffRequest) CutoffResult {
	tenor := req.TenorMonths
	if tenor < 1 {
		tenor = 1
	}
	if tenor > 60 {
		tenor = 60
	}

	inst := req.Instrument
	if inst == "" {
		inst = InstrumentSPayLater
	}

	mode := req.AmountMode
	if mode == "" {
		if req.PrincipalAmount > 0 {
			mode = AmountModePrincipalSplit
		} else {
			mode = AmountModeFixedMonthly
		}
	}

	rawAmounts, totalPrincipal, effRate, effFee, handlingFeeRp, totalInterestRp, effFixedAdminFeeRp, totalFinancingCostRp, totalPayableRp := ComputeInstallmentPricing(
		req.PrincipalAmount,
		req.MonthlyAmount,
		tenor,
		mode,
		inst,
		req.InterestRateMonthlyPct,
		req.HandlingFeePct,
		req.FixedAdminFeeRp,
	)
	firstSlice := rawAmounts[0]
	lastSlice := rawAmounts[tenor-1]

	pY, pM, pD, hasDate := parseDateParts(req.PurchaseDate)
	if !hasDate {
		pY, pM, pD = 2026, 11, 18
	}

	var cutoffDay int
	var dueDay int
	var crossedCutoff bool
	var startPeriodM, startPeriodY int
	var daysUntilCutoff int

	var cutoffFormula string
	var fallbackCutoff int
	var inclusive bool
	var preOffset, postOffset int
	switch inst {
	case InstrumentCreditCard:
		cutoffFormula = "25"
		fallbackCutoff = 25
		inclusive = false
		preOffset = 1
		postOffset = 2
		dueDay = 11
	case InstrumentSPinjam, InstrumentPersonalDebt:
		cutoffFormula = ""
		fallbackCutoff = pD
		inclusive = false
		preOffset = 1
		postOffset = 1
		dueDay = pD
	case InstrumentCash:
		cutoffFormula = ""
		fallbackCutoff = 0
		inclusive = false
		preOffset = 0
		postOffset = 0
		dueDay = pD
	default: // SPAYLATER
		// Dynamic book-closing cutoff: DAYS_IN_MONTH - 15 (15th on 30d, 16th on 31d, 13th/14th on Feb)
		cutoffFormula = "DAYS_IN_MONTH - 15"
		fallbackCutoff = daysInMonth(pM, pY) - 15
		inclusive = true
		preOffset = 0
		postOffset = 1
		dueDay = 25
	}

	if req.DueDayOverride >= 1 && req.DueDayOverride <= 31 {
		dueDay = req.DueDayOverride
	}
	if strings.TrimSpace(req.CutoffFormula) != "" {
		cutoffFormula = strings.TrimSpace(req.CutoffFormula)
	}
	if req.CutoffBoundaryInclusive != nil {
		inclusive = *req.CutoffBoundaryInclusive
	}
	if req.PreCutoffOffsetMonths != nil {
		preOffset = *req.PreCutoffOffsetMonths
	}
	if req.PostCutoffOffsetMonths != nil {
		postOffset = *req.PostCutoffOffsetMonths
	}

	paydayAnchor := req.AnchorDay
	if paydayAnchor <= 0 {
		paydayAnchor = 27
	}

	if inst == InstrumentSPinjam || inst == InstrumentPersonalDebt || inst == InstrumentCash {
		cutoffDay = fallbackCutoff
		crossedCutoff = false
		startPeriodM, startPeriodY = AddMonths(pM, pY, preOffset)
		daysUntilCutoff = 0
	} else {
		cutoffDay, _ = formula.ResolveCutoffDayForMonth(cutoffFormula, fallbackCutoff, pD, pM, pY, dueDay, paydayAnchor)
		if inclusive {
			crossedCutoff = pD >= cutoffDay
		} else {
			crossedCutoff = pD > cutoffDay
		}
		if crossedCutoff {
			startPeriodM, startPeriodY = AddMonths(pM, pY, postOffset)
			nextM, nextY := AddMonths(pM, pY, 1)
			nextCutoff, _ := formula.ResolveCutoffDayForMonth(cutoffFormula, fallbackCutoff, 1, nextM, nextY, dueDay, paydayAnchor)
			daysUntilCutoff = (daysInMonth(pM, pY) - pD) + nextCutoff
		} else {
			startPeriodM, startPeriodY = AddMonths(pM, pY, preOffset)
			daysUntilCutoff = cutoffDay - pD
		}
	}

	if req.StartMonthOverride >= 1 && req.StartMonthOverride <= 12 && req.StartYearOverride >= 2000 {
		startPeriodM = req.StartMonthOverride
		startPeriodY = req.StartYearOverride
	}

	if req.HoldPastCutoff {
		startPeriodM, startPeriodY = AddMonths(startPeriodM, startPeriodY, 1)
		crossedCutoff = true
	}

	slices := make([]ScheduleSlice, tenor)
	for i := 0; i < tenor; i++ {
		pMonth, pYear := AddMonths(startPeriodM, startPeriodY, i)
		// Under Consumption & Bill-Maturity Month = Period M: DueMonth == PeriodMonth
		dMonth, dYear := pMonth, pYear
		clampedDay := dueDay
		dim := daysInMonth(dMonth, dYear)
		if clampedDay > dim {
			clampedDay = dim
		}
		slices[i] = ScheduleSlice{
			Index:       i + 1,
			TotalTenor:  tenor,
			SliceBadge:  fmt.Sprintf("%d/%d", i+1, tenor),
			PeriodMonth: pMonth,
			PeriodYear:  pYear,
			PeriodLabel: FormatPeriodLabel(pMonth, pYear),
			DueMonth:    dMonth,
			DueYear:     dYear,
			DueDay:      clampedDay,
			DueDateIso:  fmt.Sprintf("%04d-%02d-%02d", dYear, dMonth, clampedDay),
			Amount:      rawAmounts[i],
		}
	}

	firstSliceInfo := slices[0]
	lastSliceInfo := slices[tenor-1]

	dsrBefore := 0.0
	dsrAfter := 0.0
	if req.PeriodNetIncome > 0 {
		dsrBefore = round1Decimal((float64(req.CurrentPeriodObligations) / float64(req.PeriodNetIncome)) * 100.0)
		dsrAfter = round1Decimal((float64(req.CurrentPeriodObligations+firstSlice) / float64(req.PeriodNetIncome)) * 100.0)
	}
	nextIncome := req.NextPeriodNetIncome
	if nextIncome <= 0 {
		nextIncome = req.PeriodNetIncome
	}
	nextDsrAfter := 0.0
	if nextIncome > 0 {
		nextDsrAfter = round1Decimal((float64(req.NextPeriodObligations+firstSlice) / float64(nextIncome)) * 100.0)
	}

	safeHeadroomRemaining := req.SafeHeadroom - firstSlice
	verdict := "SAFE"
	advice := "Fits within current period safe debt envelope."

	if inst != InstrumentCash && firstSlice > 0 {
		waitDays := daysUntilCutoff + 1
		if inclusive && daysUntilCutoff > 0 {
			waitDays = daysUntilCutoff
		}
		waitAvailable := !crossedCutoff && waitDays > 0 && waitDays <= 5
		if req.SafeHeadroom > 0 && firstSlice > req.SafeHeadroom {
			if waitAvailable && (req.NextPeriodObligations+firstSlice) < req.CurrentPeriodObligations {
				nm, ny := AddMonths(firstSliceInfo.PeriodMonth, firstSliceInfo.PeriodYear, 1)
				verdict = "WAIT_PAST_CUTOFF"
				advice = fmt.Sprintf("Wait %d day(s) past the %dth cutoff to defer billing into %s.", waitDays, cutoffDay, FormatPeriodLabel(nm, ny))
			} else {
				verdict = "OVER_LIMIT"
				advice = fmt.Sprintf("Exceeds safe headroom by Rp %s. Defer or extend tenor.", format.Rp(firstSlice-req.SafeHeadroom))
			}
		} else if dsrAfter >= 45.0 {
			if waitAvailable {
				verdict = "WAIT_PAST_CUTOFF"
				nm, ny := AddMonths(firstSliceInfo.PeriodMonth, firstSliceInfo.PeriodYear, 1)
				advice = fmt.Sprintf("DSR reaches %.1f%%. Waiting %d day(s) past the %dth cutoff shifts 1st charge to %s.", dsrAfter, waitDays, cutoffDay, FormatPeriodLabel(nm, ny))
			} else {
				verdict = "CAUTION"
				advice = fmt.Sprintf("First slice lifts DSR to %.1f%% in %s.", dsrAfter, firstSliceInfo.PeriodLabel)
			}
		} else if dsrAfter >= 32.0 {
			verdict = "CAUTION"
			advice = fmt.Sprintf("Manageable, lifts %s DSR from %.1f%% to %.1f%%.", firstSliceInfo.PeriodLabel, dsrBefore, dsrAfter)
		} else if crossedCutoff {
			verdict = "SAFE"
			advice = fmt.Sprintf("Post-%dth cutoff purchase: bills in %s (due %s).", cutoffDay, firstSliceInfo.PeriodLabel, firstSliceInfo.DueDateIso)
		}
		shouldShiftWeekend := req.DueShiftRule == "SHIFT_PREVIOUS_FRIDAY" || (req.DueShiftRule == "" && inst == InstrumentCreditCard)
		if shouldShiftWeekend {
			if earlyIso, shiftedEarly := resolvePreviousBusinessDayIso(firstSliceInfo.DueYear, firstSliceInfo.DueMonth, firstSliceInfo.DueDay); shiftedEarly {
				advice = fmt.Sprintf("%s Pay H-1 business day earlier by %s (due %s falls on a weekend/holiday) to keep 0%% interest.", advice, earlyIso, firstSliceInfo.DueDateIso)
			}
		}
	}

	routingSummary := fmt.Sprintf("%s (%s) · %s -> %s (due %s)",
		firstSliceInfo.PeriodLabel,
		firstSliceInfo.SliceBadge,
		FormatPeriodLabel(pM, pY),
		firstSliceInfo.PeriodLabel,
		firstSliceInfo.DueDateIso,
	)
	if tenor > 1 {
		routingSummary = fmt.Sprintf("%dx slices (%s -> %s), 1st due %s",
			tenor,
			firstSliceInfo.PeriodLabel,
			lastSliceInfo.PeriodLabel,
			firstSliceInfo.DueDateIso,
		)
	}

	monthImpacts := make([]CutoffMonthImpact, 0)
	peakDsrAfterPct := dsrAfter
	var minSelfRewardAfterRp int64
	var totalDeficitCreatedRp int64
	erodesSavingsMonths := 0
	recommendedSafeDateIso := ""
	recommendedSafePeriodLabel := ""
	recommendedStartMonth := 0
	recommendedStartYear := 0
	recommendedWaitDays := 0

	if len(req.MonthlyContext) > 0 {
		ctxMap := make(map[string]CutoffMonthSnapshot, len(req.MonthlyContext))
		for _, c := range req.MonthlyContext {
			ctxMap[fmt.Sprintf("%d-%d", c.Year, c.Month)] = c
		}
		lastCtx := req.MonthlyContext[len(req.MonthlyContext)-1]

		impacts, peakDsr, minSR, totDef, erodesCount, hasCrit, allStrict := evalImpactsForStart(
			firstSliceInfo.PeriodMonth,
			firstSliceInfo.PeriodYear,
			inst,
			rawAmounts,
			ctxMap,
			lastCtx,
		)
		monthImpacts = impacts
		peakDsrAfterPct = peakDsr
		minSelfRewardAfterRp = minSR
		totalDeficitCreatedRp = totDef
		erodesSavingsMonths = erodesCount
		if len(impacts) > 0 {
			dsrBefore = impacts[0].DsrBeforePct
			dsrAfter = impacts[0].DsrAfterPct
			if len(impacts) > 1 {
				nextDsrAfter = impacts[1].DsrAfterPct
			} else {
				nextDsrAfter = impacts[0].DsrAfterPct
			}
		}
		if req.SafeHeadroom <= 0 {
			safeHeadroomRemaining = minSR
		}

		if !hasCrit && allStrict {
			verdict = "SAFE"
			if crossedCutoff {
				advice = fmt.Sprintf("Post-%dth cutoff purchase: bills in %s (due %s), saving targets and all %d cycle(s) stay safe.", cutoffDay, firstSliceInfo.PeriodLabel, firstSliceInfo.DueDateIso, tenor)
			} else {
				advice = fmt.Sprintf("Safe across all %d cycle(s): peak DSR %.1f%% and lowest remaining surplus Rp %s.", tenor, peakDsr, format.Rp(minSR))
			}
		} else {
			if hasCrit {
				verdict = "OVER_LIMIT"
			} else {
				verdict = "CAUTION"
			}

			firstProblem := impacts[0]
			for _, imp := range impacts {
				if imp.Status == "LOCKED" || imp.Status == "DEFICIT" || imp.Status == "ERODES_SAVINGS" {
					firstProblem = imp
					break
				}
			}
			if !hasCrit {
				for _, imp := range impacts {
					if imp.Status == "TIGHT" {
						firstProblem = imp
						break
					}
				}
			}

			bestOffset := 0
			for offset := 1; offset <= 6; offset++ {
				candM, candY := AddMonths(firstSliceInfo.PeriodMonth, firstSliceInfo.PeriodYear, offset)
				_, _, _, _, _, candCrit, candStrict := evalImpactsForStart(candM, candY, inst, rawAmounts, ctxMap, lastCtx)
				if candStrict && !candCrit {
					bestOffset = offset
					break
				}
			}
			if bestOffset == 0 && hasCrit {
				for offset := 1; offset <= 6; offset++ {
					candM, candY := AddMonths(firstSliceInfo.PeriodMonth, firstSliceInfo.PeriodYear, offset)
					_, _, _, _, _, candCrit, _ := evalImpactsForStart(candM, candY, inst, rawAmounts, ctxMap, lastCtx)
					if !candCrit {
						bestOffset = offset
						break
					}
				}
			}

			if bestOffset > 0 {
				candM, candY := AddMonths(firstSliceInfo.PeriodMonth, firstSliceInfo.PeriodYear, bestOffset)
				candLabel := FormatPeriodLabel(candM, candY)
				safeIso := resolveSafeBuyDateIso(inst, candM, candY, cutoffFormula, inclusive, preOffset, dueDay, paydayAnchor)
				waitDays := calendarDaysBetween(pY, pM, pD, safeIso)
				recommendedStartMonth = candM
				recommendedStartYear = candY
				recommendedSafePeriodLabel = candLabel
				recommendedSafeDateIso = safeIso
				recommendedWaitDays = waitDays

				if bestOffset == 1 {
					verdict = "WAIT_PAST_CUTOFF"
					advice = fmt.Sprintf("%s is stretched (%s). Buy on or after %s (%dd wait) so billing starts in %s.", firstProblem.Label, firstProblem.Status, safeIso, waitDays, candLabel)
				} else if hasCrit {
					advice = fmt.Sprintf("%s exceeds safe capacity (%s). Earliest safe buy date is %s (%s billing start).", firstProblem.Label, firstProblem.Status, safeIso, candLabel)
				} else {
					advice = fmt.Sprintf("%s is tight (peak DSR %.1f%%). Waiting until %s (%s start) keeps extra headroom.", firstProblem.Label, peakDsr, safeIso, candLabel)
				}
			} else if hasCrit {
				advice = fmt.Sprintf("%s reaches %s across the next 6 cycles. Lower amount or extend tenor.", firstProblem.Label, firstProblem.Status)
			} else {
				advice = fmt.Sprintf("Peak DSR hits %.1f%% (%s). Tight across upcoming cycles.", peakDsr, firstProblem.Label)
			}
		}

		shouldShiftWeekend := req.DueShiftRule == "SHIFT_PREVIOUS_FRIDAY" || (req.DueShiftRule == "" && inst == InstrumentCreditCard)
		if shouldShiftWeekend {
			if earlyIso, shiftedEarly := resolvePreviousBusinessDayIso(firstSliceInfo.DueYear, firstSliceInfo.DueMonth, firstSliceInfo.DueDay); shiftedEarly {
				advice = fmt.Sprintf("%s Pay H-1 business day earlier by %s (due %s falls on a weekend/holiday) to keep 0%% interest.", advice, earlyIso, firstSliceInfo.DueDateIso)
			}
		}
	}

	return CutoffResult{
		Instrument:                 inst,
		AmountMode:                 mode,
		TotalPrincipal:             totalPrincipal,
		InterestRateMonthlyPct:     effRate,
		HandlingFeePct:             effFee,
		HandlingFeeRp:              handlingFeeRp,
		TotalInterestRp:            totalInterestRp,
		FixedAdminFeeRp:            effFixedAdminFeeRp,
		TotalFinancingCostRp:       totalFinancingCostRp,
		TotalPayableRp:             totalPayableRp,
		MonthlySliceFirst:          firstSlice,
		MonthlySliceLast:           lastSlice,
		TenorMonths:                tenor,
		CutoffDay:                  cutoffDay,
		DueDay:                     dueDay,
		CrossedCutoff:              crossedCutoff,
		StartPeriodMonth:           firstSliceInfo.PeriodMonth,
		StartPeriodYear:            firstSliceInfo.PeriodYear,
		StartPeriodLabel:           firstSliceInfo.PeriodLabel,
		FirstDueMonth:              firstSliceInfo.DueMonth,
		FirstDueYear:               firstSliceInfo.DueYear,
		FirstDueDateIso:            firstSliceInfo.DueDateIso,
		EndPeriodMonth:             lastSliceInfo.PeriodMonth,
		EndPeriodYear:              lastSliceInfo.PeriodYear,
		EndPeriodLabel:             lastSliceInfo.PeriodLabel,
		DsrBeforePercent:           dsrBefore,
		DsrAfterPercent:            dsrAfter,
		NextDsrAfterPercent:        nextDsrAfter,
		PeakDsrAfterPct:            peakDsrAfterPct,
		MinSelfRewardAfterRp:       minSelfRewardAfterRp,
		TotalDeficitCreatedRp:      totalDeficitCreatedRp,
		ErodesSavingsMonths:        erodesSavingsMonths,
		SafeHeadroomRemaining:      safeHeadroomRemaining,
		DaysUntilCutoff:            daysUntilCutoff,
		Verdict:                    verdict,
		Advice:                     advice,
		RoutingSummary:             routingSummary,
		RecommendedSafeDateIso:     recommendedSafeDateIso,
		RecommendedSafePeriodLabel: recommendedSafePeriodLabel,
		RecommendedStartMonth:      recommendedStartMonth,
		RecommendedStartYear:       recommendedStartYear,
		RecommendedWaitDays:        recommendedWaitDays,
		Slices:                     slices,
		MonthImpacts:               monthImpacts,
	}
}
