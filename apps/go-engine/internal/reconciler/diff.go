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
	Instrument               string                   `json:"instrument,omitempty"` // CREDIT_CARD | PAYLATER | PERSONAL_DEBT | BANK_ACCOUNT
	ReportedStatementTotalRp int64                    `json:"reportedStatementTotalRp,omitempty"`
	StatementLines           []StatementExtractedLine `json:"statementLines"`
	ExistingItems            []ErpExistingBillItem    `json:"existingItems"`
}

type StatementDiffEntry struct {
	Status          string                  `json:"status"` // MATCHED | AMOUNT_DIFF | MISSING_IN_ERP | DUPLICATE_IN_ERP | SELF_TRANSFER_IGNORED
	StatementLine   *StatementExtractedLine `json:"statementLine,omitempty"`
	ExistingItem    *ErpExistingBillItem    `json:"existingItem,omitempty"`
	SuggestedAction string                  `json:"suggestedAction"` // NONE | UPDATE_AMOUNT | CREATE_ITEM | DEFER_TO_NEXT_CYCLE | IGNORE_SELF_TRANSFER
	DeltaRp         int64                   `json:"deltaRp"`
}

type StatementDiffResult struct {
	StatementTotalRp         int64                `json:"statementTotalRp"`
	ReportedStatementTotalRp int64                `json:"reportedStatementTotalRp,omitempty"`
	MathVarianceRp           int64                `json:"mathVarianceRp"`
	MathVerified             bool                 `json:"mathVerified"`
	OverlapRemovedCount      int                  `json:"overlapRemovedCount"`
	SelfTransferIgnoredCount int                  `json:"selfTransferIgnoredCount"`
	ErpCurrentTotalRp        int64                `json:"erpCurrentTotalRp"`
	NetDeltaRp               int64                `json:"netDeltaRp"`
	PostApplyTotalRp         int64                `json:"postApplyTotalRp"`
	MatchedCount             int                  `json:"matchedCount"`
	DiffCount                int                  `json:"diffCount"`
	MissingCount             int                  `json:"missingCount"`
	DuplicateCount           int                  `json:"duplicateCount"`
	Entries                  []StatementDiffEntry `json:"entries"`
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

var genericBankStubs = map[string]bool{
	"transaksi debit":  true,
	"trsf e banking db": true,
	"trsf e banking":   true,
	"byr e banking db": true,
	"byr e banking":    true,
	"bi fast":          true,
	"qris":             true,
	"debit":            true,
	"transfer":         true,
	"pembayaran":       true,
}

func wordCount(norm string) int {
	return len(strings.Fields(norm))
}

func pickRicherCroppedOverlap(normA, normB string) int {
	// Returns: 1 to keep A, 2 to replace A with B, 0 for no merge
	isGenA := genericBankStubs[normA]
	isGenB := genericBankStubs[normB]
	if isGenA && isGenB {
		return 0
	}
	if len(normA) >= 4 && !isGenB && strings.Contains(normB, normA) && (isGenA || wordCount(normA) < wordCount(normB)) {
		return 2
	}
	if len(normB) >= 4 && !isGenA && strings.Contains(normA, normB) && (isGenB || wordCount(normB) < wordCount(normA)) {
		return 1
	}
	return 0
}

func DedupeExtractedLines(lines []StatementExtractedLine) ([]StatementExtractedLine, int) {
	seen := make(map[string]bool, len(lines))
	pass1 := make([]StatementExtractedLine, 0, len(lines))
	removed := 0
	for _, ln := range lines {
		norm := normalizeDiffLabel(ln.Label)
		key := ln.DateIso + "|" + norm + "|" + int64ToStr(ln.AmountRp)
		if seen[key] {
			removed++
			continue
		}
		seen[key] = true
		pass1 = append(pass1, ln)
	}

	out := make([]StatementExtractedLine, 0, len(pass1))
	outNorms := make([]string, 0, len(pass1))
	for _, ln := range pass1 {
		norm := normalizeDiffLabel(ln.Label)
		merged := false
		for idx, existing := range out {
			if existing.DateIso != ln.DateIso || existing.AmountRp != ln.AmountRp {
				continue
			}
			decision := pickRicherCroppedOverlap(outNorms[idx], norm)
			if decision == 2 {
				out[idx] = ln
				outNorms[idx] = norm
				removed++
				merged = true
				break
			}
			if decision == 1 {
				removed++
				merged = true
				break
			}
		}
		if !merged {
			out = append(out, ln)
			outNorms = append(outNorms, norm)
		}
	}
	return out, removed
}

func int64ToStr(v int64) string {
	if v == 0 {
		return "0"
	}
	neg := v < 0
	if neg {
		v = -v
	}
	var buf [20]byte
	i := len(buf)
	for v > 0 {
		i--
		buf[i] = byte('0' + v%10)
		v /= 10
	}
	if neg {
		i--
		buf[i] = '-'
	}
	return string(buf[i:])
}

func isSelfTransferLabel(label string) bool {
	norm := normalizeDiffLabel(label)
	if norm == "" {
		return false
	}
	keywords := []string{
		"rekening sendiri",
		"pindah dana",
		"transfer ke saku",
		"pindah ke pocket",
		"topup rdpu",
		"bibit",
		"bareksa",
		"tabungan sendiri",
		"self transfer",
		"pembayaran kartu kredit",
		"bayar kartu kredit",
		"bayar spaylater",
		"pembayaran spaylater",
		"bayar spinjam",
		"pembayaran spinjam",
		"topup shopeepay",
		"top up shopeepay",
		"topup e money",
		"top up e money",
		"topup emoney",
		"top up emoney",
		"blu by bca",
		"transfer antar rekening",
	}
	for _, kw := range keywords {
		if strings.Contains(norm, kw) {
			return true
		}
	}
	return false
}

func DiffStatementItems(req StatementDiffRequest) StatementDiffResult {
	dedupedLines, overlapRemoved := DedupeExtractedLines(req.StatementLines)
	usedExisting := make([]bool, len(req.ExistingItems))
	var statementTotal int64
	var erpTotal int64
	var postApplyTotal int64

	for _, e := range req.ExistingItems {
		if e.IsActive {
			erpTotal += e.AmountRp
		}
	}

	entries := make([]StatementDiffEntry, 0, len(dedupedLines)+len(req.ExistingItems))
	matchedCount := 0
	diffCount := 0
	missingCount := 0
	duplicateCount := 0
	selfTransferCount := 0

	isBank := strings.ToUpper(strings.TrimSpace(req.Instrument)) == "BANK_ACCOUNT"

	for idx := range dedupedLines {
		stmt := dedupedLines[idx]
		if isBank && isSelfTransferLabel(stmt.Label) {
			stmtCopy := stmt
			selfTransferCount++
			entries = append(entries, StatementDiffEntry{
				Status:          "SELF_TRANSFER_IGNORED",
				StatementLine:   &stmtCopy,
				SuggestedAction: "IGNORE_SELF_TRANSFER",
				DeltaRp:         0,
			})
			continue
		}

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

	reported := req.ReportedStatementTotalRp
	mathVariance := int64(0)
	mathVerified := false
	if reported > 0 {
		mathVariance = statementTotal - reported
		absVar := mathVariance
		if absVar < 0 {
			absVar = -absVar
		}
		mathVerified = absVar <= 10
	}

	return StatementDiffResult{
		StatementTotalRp:         statementTotal,
		ReportedStatementTotalRp: reported,
		MathVarianceRp:           mathVariance,
		MathVerified:             mathVerified,
		OverlapRemovedCount:      overlapRemoved,
		SelfTransferIgnoredCount: selfTransferCount,
		ErpCurrentTotalRp:        erpTotal,
		NetDeltaRp:               statementTotal - erpTotal,
		PostApplyTotalRp:         postApplyTotal,
		MatchedCount:             matchedCount,
		DiffCount:                diffCount,
		MissingCount:             missingCount,
		DuplicateCount:           duplicateCount,
		Entries:                  entries,
	}
}
