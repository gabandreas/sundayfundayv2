package splitsolve

import "testing"

func TestSimplifyGroupDebtsMinimizesTransfersConservingTotal(t *testing.T) {
	// Alice paid 300,000 for Alice, Budi, Citra (100,000 each)
	// Budi paid 60,000 for Budi, Citra (30,000 each)
	// Net:
	// Alice = +200,000
	// Budi  = -70,000
	// Citra = -130,000
	res := SimplifyGroupDebts(SplitSimplifyRequest{
		Expenses: []GroupExpenseItem{
			{PaidBy: "Alice", AmountRp: 300000, Participants: []string{"Alice", "Budi", "Citra"}},
			{PaidBy: "Budi", AmountRp: 60000, Participants: []string{"Budi", "Citra"}},
		},
	})

	if len(res.Transfers) != 2 {
		t.Fatalf("expected 2 minimal transfers, got %d: %+v", len(res.Transfers), res.Transfers)
	}
	var sum int64
	for _, tr := range res.Transfers {
		if tr.To != "Alice" {
			t.Fatalf("expected all transfers to Alice, got %+v", tr)
		}
		sum += tr.AmountRp
	}
	if sum != 200000 {
		t.Fatalf("expected total transfer sum 200000, got %d", sum)
	}
}
