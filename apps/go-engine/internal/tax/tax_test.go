package tax

import "testing"

func TestEstimateAnnualTaxEmployeeTerCategoryAAndDecReconcile(t *testing.T) {
	incomes := make([]int64, 12)
	for i := 0; i < 12; i++ {
		incomes[i] = 10000000
	}
	// THR month (March): +10,000,000 -> total 20,000,000 in March
	incomes[2] = 20000000

	res := EstimateAnnualTax(TaxEstimateRequest{
		Year:                     2026,
		PtkpCode:                 "TK/0",
		WorkMode:                 "EMPLOYEE",
		HasNpwp:                  true,
		MonthlyGrossEmployeeRp:   incomes,
		AnnualEmployeeWithheldRp: 0, // Let TER estimator compute expected withheld Jan-Nov
	})

	if res.TerCategory != "A" {
		t.Fatalf("expected TER Category A for TK/0, got %s", res.TerCategory)
	}
	if res.PtkpRp != 54000000 {
		t.Fatalf("expected PTKP 54000000, got %d", res.PtkpRp)
	}
	if res.AnnualGrossRp != 130000000 {
		t.Fatalf("expected AnnualGrossRp 130000000, got %d", res.AnnualGrossRp)
	}
	// Biaya jabatan 5% of 130M = 6.5M -> capped at 6M/year
	if res.JobExpenseDeductionRp != 6000000 {
		t.Fatalf("expected capped Biaya Jabatan 6000000, got %d", res.JobExpenseDeductionRp)
	}
	// PKP = 130M - 6M - 54M = 70M -> 5% * 60M (3M) + 15% * 10M (1.5M) = 4.5M
	if res.AnnualTaxDueRp != 4500000 {
		t.Fatalf("expected AnnualTaxDueRp 4500000, got %d", res.AnnualTaxDueRp)
	}
	if len(res.MonthlyBreakdown) != 12 {
		t.Fatalf("expected 12 monthly rows, got %d", len(res.MonthlyBreakdown))
	}
	// 10M under Category A is TER 2% = 200,000; 20M under Category A is TER 9% = 1,800,000
	if res.MonthlyBreakdown[0].EstimatedTerTaxRp != 200000 {
		t.Fatalf("expected Jan TER 200000, got %d", res.MonthlyBreakdown[0].EstimatedTerTaxRp)
	}
	if res.MonthlyBreakdown[2].EstimatedTerTaxRp != 1800000 {
		t.Fatalf("expected Mar THR TER 1800000, got %d", res.MonthlyBreakdown[2].EstimatedTerTaxRp)
	}
}

func TestEstimateAnnualTaxFreelanceDpp50AndNoNpwpSurcharge(t *testing.T) {
	res := EstimateAnnualTax(TaxEstimateRequest{
		Year:                  2026,
		PtkpCode:              "TK/0",
		WorkMode:              "FREELANCE",
		HasNpwp:               false,
		AnnualFreelanceGrossRp: 120000000,
	})
	// DPP 50% of 120M = 60M -> 5% = 3,000,000; without NPWP 120% -> 3,600,000
	if res.AnnualTaxDueRp != 3600000 {
		t.Fatalf("expected freelance no-NPWP tax 3600000, got %d", res.AnnualTaxDueRp)
	}
}
