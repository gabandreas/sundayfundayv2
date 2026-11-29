package tax

import (
	"math"
	"strings"
)

type TaxEstimateRequest struct {
	Year                     int     `json:"year"`
	PtkpCode                 string  `json:"ptkpCode"`                 // TK/0, TK/1, TK/2, TK/3, K/0, K/1, K/2, K/3
	WorkMode                 string  `json:"workMode"`                 // EMPLOYEE | FREELANCE | BOTH
	HasNpwp                  bool    `json:"hasNpwp"`
	MonthlyGrossEmployeeRp   []int64 `json:"monthlyGrossEmployeeRp"`   // up to 12 entries
	AnnualEmployeeWithheldRp int64   `json:"annualEmployeeWithheldRp"` // optional actual slip PPh21 sum
	AnnualEmployeePensionRp  int64   `json:"annualEmployeePensionRp"`  // optional JHT/JP employee contribution
	AnnualFreelanceGrossRp   int64   `json:"annualFreelanceGrossRp"`
	FreelanceUseNorma        bool    `json:"freelanceUseNorma"`
	FreelanceNormaPct        float64 `json:"freelanceNormaPct"` // e.g., 50.0 if FreelanceUseNorma
	FreelanceWithheldRp      int64   `json:"freelanceWithheldRp"`
}

type TaxMonthlyRow struct {
	Month             int     `json:"month"`
	GrossRp           int64   `json:"grossRp"`
	TerRatePct        float64 `json:"terRatePct"`
	EstimatedTerTaxRp int64   `json:"estimatedTerTaxRp"`
}

type TaxEstimateResult struct {
	Year                        int             `json:"year"`
	PtkpCode                    string          `json:"ptkpCode"`
	PtkpRp                      int64           `json:"ptkpRp"`
	TerCategory                 string          `json:"terCategory"` // A | B | C
	WorkMode                    string          `json:"workMode"`
	AnnualGrossRp               int64           `json:"annualGrossRp"`
	JobExpenseDeductionRp       int64           `json:"jobExpenseDeductionRp"`
	TaxableIncomeRp             int64           `json:"taxableIncomeRp"`
	AnnualTaxDueRp              int64           `json:"annualTaxDueRp"`
	EstimatedWithheldRp         int64           `json:"estimatedWithheldRp"`
	YearEndDeltaRp              int64           `json:"yearEndDeltaRp"` // positive = estimated underpaid
	Status                      string          `json:"status"`         // SETTLED | UNDERPAID | OVERPAID
	RecommendedMonthlyReserveRp int64           `json:"recommendedMonthlyReserveRp"`
	MonthlyBreakdown            []TaxMonthlyRow `json:"monthlyBreakdown"`
}

type terBracket struct {
	maxRp int64
	rate  float64
}

// PP 58/2023 TER Category A (TK/0, TK/1, K/0)
var terCatA = []terBracket{
	{5400000, 0}, {5650000, 0.25}, {5950000, 0.5}, {6300000, 0.75}, {6750000, 1.0},
	{7500000, 1.25}, {8550000, 1.5}, {9650000, 1.75}, {10050000, 2.0}, {10350000, 2.25},
	{10700000, 2.5}, {11050000, 3.0}, {11600000, 3.5}, {12500000, 4.0}, {13750000, 5.0},
	{15100000, 6.0}, {16950000, 7.0}, {19750000, 8.0}, {24150000, 9.0}, {26450000, 10.0},
	{28000000, 11.0}, {30050000, 12.0}, {32400000, 13.0}, {35400000, 14.0}, {39100000, 15.0},
	{43850000, 16.0}, {47800000, 17.0}, {51400000, 18.0}, {56300000, 19.0}, {62200000, 20.0},
	{68600000, 21.0}, {77500000, 22.0}, {89000000, 23.0}, {103000000, 24.0}, {125000000, 25.0},
	{157000000, 26.0}, {206000000, 27.0}, {337000000, 28.0}, {454000000, 29.0}, {550000000, 30.0},
	{695000000, 31.0}, {910000000, 32.0}, {1400000000, 33.0}, {math.MaxInt64, 34.0},
}

// PP 58/2023 TER Category B (TK/2, TK/3, K/1, K/2)
var terCatB = []terBracket{
	{6200000, 0}, {6500000, 0.25}, {6850000, 0.5}, {7300000, 0.75}, {9200000, 1.0},
	{10750000, 1.5}, {11250000, 2.0}, {11600000, 2.5}, {12600000, 3.0}, {13600000, 4.0},
	{14950000, 5.0}, {16400000, 6.0}, {18450000, 7.0}, {21850000, 8.0}, {26000000, 9.0},
	{27700000, 10.0}, {29350000, 11.0}, {31450000, 12.0}, {33950000, 13.0}, {37100000, 14.0},
	{41100000, 15.0}, {45800000, 16.0}, {49500000, 17.0}, {53800000, 18.0}, {58500000, 19.0},
	{64000000, 20.0}, {71000000, 21.0}, {80000000, 22.0}, {93000000, 23.0}, {109000000, 24.0},
	{129000000, 25.0}, {163000000, 26.0}, {211000000, 27.0}, {374000000, 28.0}, {459000000, 29.0},
	{555000000, 30.0}, {704000000, 31.0}, {957000000, 32.0}, {1405000000, 33.0}, {math.MaxInt64, 34.0},
}

// PP 58/2023 TER Category C (K/3)
var terCatC = []terBracket{
	{6600000, 0}, {6950000, 0.25}, {7350000, 0.5}, {7800000, 0.75}, {8850000, 1.0},
	{9800000, 1.25}, {10950000, 1.5}, {11200000, 1.75}, {12050000, 2.0}, {12950000, 3.0},
	{14150000, 4.0}, {15550000, 5.0}, {17050000, 6.0}, {19500000, 7.0}, {22700000, 8.0},
	{26600000, 9.0}, {28100000, 10.0}, {30100000, 11.0}, {32600000, 12.0}, {35400000, 13.0},
	{38900000, 14.0}, {43000000, 15.0}, {47400000, 16.0}, {51200000, 17.0}, {55800000, 18.0},
	{60400000, 19.0}, {66700000, 20.0}, {74500000, 21.0}, {83200000, 22.0}, {95600000, 23.0},
	{110000000, 24.0}, {134000000, 25.0}, {169000000, 26.0}, {221000000, 27.0}, {390000000, 28.0},
	{463000000, 29.0}, {561000000, 30.0}, {709000000, 31.0}, {965000000, 32.0}, {1419000000, 33.0},
	{math.MaxInt64, 34.0},
}

func resolvePtkp(code string) (string, int64, string) {
	norm := strings.ToUpper(strings.TrimSpace(code))
	switch norm {
	case "TK/1":
		return "TK/1", 58500000, "A"
	case "K/0":
		return "K/0", 58500000, "A"
	case "TK/2":
		return "TK/2", 63000000, "B"
	case "K/1":
		return "K/1", 63000000, "B"
	case "TK/3":
		return "TK/3", 67500000, "B"
	case "K/2":
		return "K/2", 67500000, "B"
	case "K/3":
		return "K/3", 72000000, "C"
	default:
		return "TK/0", 54000000, "A"
	}
}

func lookupTerRate(cat string, grossRp int64) float64 {
	if grossRp <= 0 {
		return 0
	}
	table := terCatA
	if cat == "B" {
		table = terCatB
	} else if cat == "C" {
		table = terCatC
	}
	for _, b := range table {
		if grossRp <= b.maxRp {
			return b.rate
		}
	}
	return 34.0
}

func calcPasal17Tax(pkpRp int64) int64 {
	if pkpRp <= 0 {
		return 0
	}
	rem := float64(pkpRp)
	tax := 0.0
	apply := func(capAmt float64, rate float64) {
		if rem <= 0 {
			return
		}
		slice := rem
		if capAmt > 0 && slice > capAmt {
			slice = capAmt
		}
		tax += slice * rate
		rem -= slice
	}
	apply(60000000, 0.05)
	apply(190000000, 0.15)  // up to 250M
	apply(250000000, 0.25)  // up to 500M
	apply(4500000000, 0.30) // up to 5B
	apply(0, 0.35)
	return int64(math.Round(tax))
}

func EstimateAnnualTax(req TaxEstimateRequest) TaxEstimateResult {
	ptkpCode, ptkpRp, terCat := resolvePtkp(req.PtkpCode)
	mode := strings.ToUpper(strings.TrimSpace(req.WorkMode))
	if mode != "FREELANCE" && mode != "BOTH" {
		mode = "EMPLOYEE"
	}

	empMonthly := make([]int64, 12)
	var annualEmpGross int64
	activeMonths := 0
	for i := 0; i < 12; i++ {
		if i < len(req.MonthlyGrossEmployeeRp) && req.MonthlyGrossEmployeeRp[i] > 0 {
			empMonthly[i] = req.MonthlyGrossEmployeeRp[i]
			annualEmpGross += empMonthly[i]
			activeMonths++
		}
	}

	var annualEmpTax int64
	var jobExpense int64
	var empPkp int64
	var estimatedEmpTerJanNov int64
	breakdown := make([]TaxMonthlyRow, 0, 12)

	for m := 0; m < 12; m++ {
		g := empMonthly[m]
		rate := lookupTerRate(terCat, g)
		terAmt := int64(math.Round(float64(g) * (rate / 100.0)))
		if m < 11 {
			estimatedEmpTerJanNov += terAmt
		}
		breakdown = append(breakdown, TaxMonthlyRow{
			Month:             m + 1,
			GrossRp:           g,
			TerRatePct:        rate,
			EstimatedTerTaxRp: terAmt,
		})
	}

	if mode == "EMPLOYEE" || mode == "BOTH" {
		rawJobExp := int64(math.Round(float64(annualEmpGross) * 0.05))
		maxJobExp := int64(activeMonths) * 500000
		if maxJobExp > 6000000 {
			maxJobExp = 6000000
		}
		if rawJobExp > maxJobExp {
			jobExpense = maxJobExp
		} else {
			jobExpense = rawJobExp
		}
		pension := req.AnnualEmployeePensionRp
		if pension < 0 {
			pension = 0
		}
		netEmp := annualEmpGross - jobExpense - pension
		if netEmp < 0 {
			netEmp = 0
		}
		// Combined PTKP handling when BOTH uses shared PTKP below; EMPLOYEE applies directly
		if mode == "EMPLOYEE" {
			empPkp = netEmp - ptkpRp
			if empPkp < 0 {
				empPkp = 0
			}
			// Round PKP down to nearest Rp 1.000 per UU PPh
			empPkp = (empPkp / 1000) * 1000
			annualEmpTax = calcPasal17Tax(empPkp)
			if !req.HasNpwp && annualEmpTax > 0 {
				annualEmpTax = int64(math.Round(float64(annualEmpTax) * 1.2))
			}
		}
	}

	freelanceGross := req.AnnualFreelanceGrossRp
	if freelanceGross < 0 {
		freelanceGross = 0
	}

	var totalAnnualGross int64
	var totalPkp int64
	var totalAnnualTaxDue int64
	var totalEstimatedWithheld int64

	switch mode {
	case "EMPLOYEE":
		totalAnnualGross = annualEmpGross
		totalPkp = empPkp
		totalAnnualTaxDue = annualEmpTax
		if req.AnnualEmployeeWithheldRp > 0 {
			totalEstimatedWithheld = req.AnnualEmployeeWithheldRp
		} else {
			totalEstimatedWithheld = estimatedEmpTerJanNov
		}
	case "FREELANCE":
		totalAnnualGross = freelanceGross
		if req.FreelanceUseNorma {
			normaPct := req.FreelanceNormaPct
			if normaPct <= 0 || normaPct > 100 {
				normaPct = 50.0
			}
			netFreelance := int64(math.Round(float64(freelanceGross) * (normaPct / 100.0)))
			totalPkp = netFreelance - ptkpRp
			if totalPkp < 0 {
				totalPkp = 0
			}
			totalPkp = (totalPkp / 1000) * 1000
		} else {
			// PMK 168/2023 non-employee DPP = 50% of gross
			totalPkp = int64(math.Round(float64(freelanceGross) * 0.5))
			totalPkp = (totalPkp / 1000) * 1000
		}
		totalAnnualTaxDue = calcPasal17Tax(totalPkp)
		if !req.HasNpwp && totalAnnualTaxDue > 0 {
			totalAnnualTaxDue = int64(math.Round(float64(totalAnnualTaxDue) * 1.2))
		}
		totalEstimatedWithheld = req.FreelanceWithheldRp
	case "BOTH":
		totalAnnualGross = annualEmpGross + freelanceGross
		normaPct := 50.0
		if req.FreelanceUseNorma && req.FreelanceNormaPct > 0 && req.FreelanceNormaPct <= 100 {
			normaPct = req.FreelanceNormaPct
		}
		netEmp := annualEmpGross - jobExpense - req.AnnualEmployeePensionRp
		if netEmp < 0 {
			netEmp = 0
		}
		netFree := int64(math.Round(float64(freelanceGross) * (normaPct / 100.0)))
		totalPkp = netEmp + netFree - ptkpRp
		if totalPkp < 0 {
			totalPkp = 0
		}
		totalPkp = (totalPkp / 1000) * 1000
		totalAnnualTaxDue = calcPasal17Tax(totalPkp)
		if !req.HasNpwp && totalAnnualTaxDue > 0 {
			totalAnnualTaxDue = int64(math.Round(float64(totalAnnualTaxDue) * 1.2))
		}
		empW := req.AnnualEmployeeWithheldRp
		if empW <= 0 {
			empW = estimatedEmpTerJanNov
		}
		totalEstimatedWithheld = empW + req.FreelanceWithheldRp
	}

	delta := totalAnnualTaxDue - totalEstimatedWithheld
	status := "SETTLED"
	var monthlyReserve int64
	if delta > 1000 {
		status = "UNDERPAID"
		monthlyReserve = int64(math.Round(float64(delta) / 12.0))
	} else if delta < -1000 {
		status = "OVERPAID"
	}

	return TaxEstimateResult{
		Year:                        req.Year,
		PtkpCode:                    ptkpCode,
		PtkpRp:                      ptkpRp,
		TerCategory:                 terCat,
		WorkMode:                    mode,
		AnnualGrossRp:               totalAnnualGross,
		JobExpenseDeductionRp:       jobExpense,
		TaxableIncomeRp:             totalPkp,
		AnnualTaxDueRp:              totalAnnualTaxDue,
		EstimatedWithheldRp:         totalEstimatedWithheld,
		YearEndDeltaRp:              delta,
		Status:                      status,
		RecommendedMonthlyReserveRp: monthlyReserve,
		MonthlyBreakdown:            breakdown,
	}
}
