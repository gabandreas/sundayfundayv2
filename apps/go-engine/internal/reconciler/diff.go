package reconciler

import (
	"math"
	"strings"
	"unicode"
)

type StatementExtractedLine struct {
	DateIso      string `json:"dateIso"`
	Label        string `json:"label"`
	AmountRp     int64  `json:"amountRp"`
	ChargeType   string `json:"chargeType"` // FULL | INSTALLMENT | RECURRING
	CurrentSlice int    `json:"currentSlice,omitempty"`
	TotalTenor   int    `json:"totalTenor,omitempty"`
	Category     string `json:"category,omitempty"`
}

type ErpExistingBillItem struct {
	Id         int    `json:"id"`
	Label      string `json:"label"`
	AmountRp   int64  `json:"amountRp"`
	ChargeType string `json:"chargeType"`
	IsActive   bool   `json:"isActive"`
}

type StatementDiffRequest struct {
	StatementLines []StatementExtractedLine `json:"statementLines"`
	ExistingItems  []ErpExistingBillItem    `json:"existingItems"`
}

type StatementDiffEntry struct {
	Status          string                  `json:"status"` // MATCHED | AMOUNT_DIFF | MISSING_IN_ERP | DUPLICATE_IN_ERP
	StatementLine   *StatementExtractedLine `json:"statementLine,omitempty"`
	ExistingItem    *ErpExistingBillItem    `json:"existingItem,omitempty"`
	SuggestedAction string                  `json:"suggestedAction"` // NONE | UPDATE_AMOUNT | CREATE_ITEM | DEFER_TO_NEXT_CYCLE
	DeltaRp         int64                   `json:"deltaRp"`
}

type StatementDiffResult struct {
	StatementTotalRp  int64                `json:"statementTotalRp"`
	ErpCurrentTotalRp int64                `json:"erpCurrentTotalRp"`
	NetDeltaRp        int64                `json:"netDeltaRp"`
	PostApplyTotalRp  int64                `json:"postApplyTotalRp"`
	MatchedCount      int                  `json:"matchedCount"`
	DiffCount         int                  `json:"diffCount"`
	MissingCount      int                  `json:"missingCount"`
	DuplicateCount    int                  `json:"duplicateCount"`
	Entries           []StatementDiffEntry `json:"entries"`
}

func normalizeDiffLabel(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		} else {
			b.WriteByte(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func tokenOverlapScore(a, b string) float64 {
	na := normalizeDiffLabel(a)
	nb := normalizeDiffLabel(b)
	if na == "" || nb == "" {
		return 0
	}
	if na == nb {
		return 1.0
	}
	if strings.Contains(na, nb) || strings.Contains(nb, na) {
		return 0.85
	}
	ta := strings.Fields(na)
	tb := strings.Fields(nb)
	setA := make(map[string]bool, len(ta))
	for _, t := range ta {
		if len(t) >= 2 {
			setA[t] = true
		}
	}
	setB := make(map[string]bool, len(tb))
	for _, t := range tb {
		if len(t) >= 2 {
			setB[t] = true
		}
	}
	if len(setA) == 0 || len(setB) == 0 {
		return 0
	}
	inter := 0
	union := make(map[string]bool, len(setA)+len(setB))
	for k := range setA {
		union[k] = true
		if setB[k] {
			inter++
		}
	}
	for k := range setB {
		union[k] = true
	}
	return float64(inter) / float64(len(union))
}

func DiffStatementItems(req StatementDiffRequest) StatementDiffResult {
	usedExisting := make([]bool, len(req.ExistingItems))
	var statementTotal int64
	var erpTotal int64
	var postApplyTotal int64

	for _, e := range req.ExistingItems {
		if e.IsActive {
			erpTotal += e.AmountRp
		}
	}

	entries := make([]StatementDiffEntry, 0, len(req.StatementLines)+len(req.ExistingItems))
	matchedCount := 0
	diffCount := 0
	missingCount := 0
	duplicateCount := 0

	for idx := range req.StatementLines {
		stmt := req.StatementLines[idx]
		statementTotal += stmt.AmountRp

		bestIdx := -1
		bestScore := 0.0
		bestAmtGap := int64(math.MaxInt64)

		for j, ex := range req.ExistingItems {
			if usedExisting[j] || !ex.IsActive {
				continue
			}
			score := tokenOverlapScore(stmt.Label, ex.Label)
			if score < 0.45 {
				continue
			}
			amtGap := stmt.AmountRp - ex.AmountRp
			if amtGap < 0 {
				amtGap = -amtGap
			}
			if score > bestScore || (math.Abs(score-bestScore) < 1e-6 && amtGap < bestAmtGap) {
				bestScore = score
				bestAmtGap = amtGap
				bestIdx = j
			}
		}

		stmtCopy := stmt
		postApplyTotal += stmt.AmountRp
		if bestIdx >= 0 {
			usedExisting[bestIdx] = true
			exCopy := req.ExistingItems[bestIdx]
			delta := stmt.AmountRp - exCopy.AmountRp
			absDelta := delta
			if absDelta < 0 {
				absDelta = -absDelta
			}
			if absDelta <= 10 {
				matchedCount++
				entries = append(entries, StatementDiffEntry{
					Status:          "MATCHED",
					StatementLine:   &stmtCopy,
					ExistingItem:    &exCopy,
					SuggestedAction: "NONE",
					DeltaRp:         0,
				})
			} else {
				diffCount++
				entries = append(entries, StatementDiffEntry{
					Status:          "AMOUNT_DIFF",
					StatementLine:   &stmtCopy,
					ExistingItem:    &exCopy,
					SuggestedAction: "UPDATE_AMOUNT",
					DeltaRp:         delta,
				})
			}
		} else {
			missingCount++
			entries = append(entries, StatementDiffEntry{
				Status:          "MISSING_IN_ERP",
				StatementLine:   &stmtCopy,
				SuggestedAction: "CREATE_ITEM",
				DeltaRp:         stmt.AmountRp,
			})
		}
	}

	for j, ex := range req.ExistingItems {
		if !usedExisting[j] && ex.IsActive {
			exCopy := ex
			duplicateCount++
			entries = append(entries, StatementDiffEntry{
				Status:          "DUPLICATE_IN_ERP",
				ExistingItem:    &exCopy,
				SuggestedAction: "DEFER_TO_NEXT_CYCLE",
				DeltaRp:         -exCopy.AmountRp,
			})
		}
	}

	return StatementDiffResult{
		StatementTotalRp:  statementTotal,
		ErpCurrentTotalRp: erpTotal,
		NetDeltaRp:        statementTotal - erpTotal,
		PostApplyTotalRp:  postApplyTotal,
		MatchedCount:      matchedCount,
		DiffCount:         diffCount,
		MissingCount:      missingCount,
		DuplicateCount:    duplicateCount,
		Entries:           entries,
	}
}
