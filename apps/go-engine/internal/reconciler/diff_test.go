package reconciler

import "testing"

func TestDiffStatementItemsDetectsExactMatchesDiffsMissingAndDuplicates(t *testing.T) {
	res := DiffStatementItems(StatementDiffRequest{
		StatementLines: []StatementExtractedLine{
			{DateIso: "2026-10-25", Label: "Nike Dunk SE IB6399001", AmountRp: 122104, ChargeType: "INSTALLMENT", CurrentSlice: 3, TotalTenor: 12, Category: "Shopping"},
			{DateIso: "2026-10-25", Label: "SP PERMATAME 03/06", AmountRp: 16712, ChargeType: "INSTALLMENT", CurrentSlice: 3, TotalTenor: 6, Category: "Subscription"},
			{DateIso: "2026-11-12", Label: "Google One 01M", AmountRp: 34410, ChargeType: "FULL", Category: "Subscription"},
			{DateIso: "2026-11-24", Label: "BIAYA E-BILLING", AmountRp: 5000, ChargeType: "FULL", Category: "Bank Fee"},
		},
		ExistingItems: []ErpExistingBillItem{
			{Id: 4, Label: "Nike Dunk SE IB6399001", AmountRp: 122104, ChargeType: "INSTALLMENT", IsActive: true},
			{Id: 16, Label: "SP PERMATAME 03/06", AmountRp: 18712, ChargeType: "INSTALLMENT", IsActive: true},
			{Id: 30, Label: "Google One 01M", AmountRp: 29000, ChargeType: "FULL", IsActive: true},
			{Id: 29, Label: "Duplicate Promo Charge", AmountRp: 85470, ChargeType: "RECURRING", IsActive: true},
		},
	})

	if res.StatementTotalRp != 178226 {
		t.Fatalf("expected StatementTotalRp 178226, got %d", res.StatementTotalRp)
	}
	if res.ErpCurrentTotalRp != 255286 {
		t.Fatalf("expected ErpCurrentTotalRp 255286, got %d", res.ErpCurrentTotalRp)
	}
	if res.MatchedCount != 1 {
		t.Fatalf("expected MatchedCount 1, got %d", res.MatchedCount)
	}
	if res.DiffCount != 2 {
		t.Fatalf("expected DiffCount 2, got %d", res.DiffCount)
	}
	if res.MissingCount != 1 {
		t.Fatalf("expected MissingCount 1, got %d", res.MissingCount)
	}
	if res.DuplicateCount != 1 {
		t.Fatalf("expected DuplicateCount 1, got %d", res.DuplicateCount)
	}
	if res.PostApplyTotalRp != res.StatementTotalRp {
		t.Fatalf("expected PostApplyTotalRp (%d) == StatementTotalRp (%d)", res.PostApplyTotalRp, res.StatementTotalRp)
	}
}

func TestDedupeAndBankSelfTransferAndMathVerification(t *testing.T) {
	deduped, removed := DedupeExtractedLines([]StatementExtractedLine{
		{DateIso: "2026-11-10", Label: "Kopi Kenangan", AmountRp: 34000, ChargeType: "FULL"},
		{DateIso: "2026-11-10", Label: "KOPI KENANGAN", AmountRp: 34000, ChargeType: "FULL"},
		{DateIso: "2026-11-11", Label: "TRANSFER KE REKENING SENDIRI BIBIT", AmountRp: 500000, ChargeType: "FULL"},
		{DateIso: "2026-11-29", Label: "Transfer ke blu by BCA", AmountRp: 1000000, ChargeType: "FULL"},
		{DateIso: "2026-11-29", Label: "Topup ShopeePay", AmountRp: 616000, ChargeType: "FULL"},
		{DateIso: "2026-11-28", Label: "Pembayaran Kartu Kredit Permata", AmountRp: 704196, ChargeType: "FULL"},
		{DateIso: "2026-12-01", Label: "Bayar SPayLater", AmountRp: 500000, ChargeType: "FULL"},
	})
	if removed != 1 || len(deduped) != 6 {
		t.Fatalf("expected 1 overlap removed and 6 lines remaining, got removed=%d len=%d", removed, len(deduped))
	}

	res := DiffStatementItems(StatementDiffRequest{
		Instrument:               "BANK_ACCOUNT",
		ReportedStatementTotalRp: 34000,
		StatementLines:           deduped,
		ExistingItems: []ErpExistingBillItem{
			{Id: 1, Label: "Kopi Kenangan", AmountRp: 34000, ChargeType: "FULL", IsActive: true},
		},
	})
	if res.SelfTransferIgnoredCount != 5 {
		t.Fatalf("expected SelfTransferIgnoredCount 5, got %d", res.SelfTransferIgnoredCount)
	}
	if !res.MathVerified {
		t.Fatalf("expected MathVerified true when non-self-transfer total equals 34000, got var=%d", res.MathVarianceRp)
	}
}

func TestDedupeMergesCroppedGenericStubsOnlyAndPreservesDistinctMerchants(t *testing.T) {
	deduped, removed := DedupeExtractedLines([]StatementExtractedLine{
		// Stub BEFORE full row (same date, same amount)
		{DateIso: "2026-11-28", Label: "TRANSAKSI DEBIT", AmountRp: 25000, ChargeType: "FULL"},
		{DateIso: "2026-11-28", Label: "XEN MUTIAR TRANSAKSI DEBIT", AmountRp: 25000, ChargeType: "FULL"},
		// Full row BEFORE stub (same date, same amount)
		{DateIso: "2026-11-29", Label: "AYAM GEPRE TRANSAKSI DEBIT", AmountRp: 36000, ChargeType: "FULL"},
		{DateIso: "2026-11-29", Label: "TRANSAKSI DEBIT", AmountRp: 36000, ChargeType: "FULL"},
		// Distinct merchants on same date and same amount -> MUST keep BOTH
		{DateIso: "2026-11-30", Label: "IDM INDOMA TRANSAKSI DEBIT", AmountRp: 19000, ChargeType: "FULL"},
		{DateIso: "2026-11-30", Label: "Kopi Kenan TRANSAKSI DEBIT", AmountRp: 19000, ChargeType: "FULL"},
		// Generic labels with different amounts -> MUST keep ALL 3
		{DateIso: "2026-11-29", Label: "TRSF E-BANKING DB", AmountRp: 11000, ChargeType: "FULL"},
		{DateIso: "2026-11-29", Label: "TRSF E-BANKING DB", AmountRp: 10000, ChargeType: "FULL"},
		{DateIso: "2026-11-29", Label: "TRSF E-BANKING DB", AmountRp: 14000, ChargeType: "FULL"},
	})

	if removed != 2 {
		t.Fatalf("expected exactly 2 cropped overlap stubs removed, got %d", removed)
	}
	if len(deduped) != 7 {
		t.Fatalf("expected 7 lines remaining, got %d", len(deduped))
	}
	if deduped[0].Label != "XEN MUTIAR TRANSAKSI DEBIT" {
		t.Fatalf("expected richer label 'XEN MUTIAR TRANSAKSI DEBIT', got %q", deduped[0].Label)
	}
	if deduped[1].Label != "AYAM GEPRE TRANSAKSI DEBIT" {
		t.Fatalf("expected richer label 'AYAM GEPRE TRANSAKSI DEBIT', got %q", deduped[1].Label)
	}
}
