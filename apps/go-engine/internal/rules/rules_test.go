package rules

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestMatchTransactionRules_PriorityNegationAndCaseInsensitive(t *testing.T) {
	req := RulesMatchRequest{
		Rules: []TransactionRuleInput{
			{
				ID:                     10,
				Name:                   "Ride Hailing Commute",
				Pattern:                "grab|gojek|!grabfood|!gofood",
				MatchField:             "ANY",
				TargetType:             "EXPENSE",
				TargetCategory:         "Transport & Commute",
				FixedEssentialCategory: "TRANSPORT",
				MarkRecurring:          false,
				Priority:               20,
				IsActive:               true,
			},
			{
				ID:                     11,
				Name:                   "Food Delivery",
				Pattern:                "grabfood|gofood|shopeefood",
				MatchField:             "LABEL",
				TargetType:             "EXPENSE",
				TargetCategory:         "Dining & Delivery",
				TargetBucketKey:        "daily_operational",
				MarkRecurring:          false,
				Priority:               10,
				IsActive:               true,
			},
			{
				ID:             12,
				Name:           "Inactive AI Rule",
				Pattern:        "chatgpt|claude",
				MatchField:     "ANY",
				TargetType:     "CREDIT_CARD",
				TargetCategory: "AI Subscriptions",
				MarkRecurring:  true,
				Priority:       5,
				IsActive:       false,
			},
		},
		Items: []RuleEvalItem{
			{RefID: "1", Label: "GrabBike Kantor", Merchant: "Grab Indonesia"},
			{RefID: "2", Label: "GrabFood Ayam Gepuk", Merchant: "Grab"},
			{RefID: "3", Label: "Claude Pro Plan", Merchant: "Anthropic"},
		},
	}

	res := MatchTransactionRules(req)
	if len(res.Matches) != 3 {
		t.Fatalf("expected 3 matches, got %d", len(res.Matches))
	}

	// Item 1 matches rule 10 (TRANSPORT)
	if !res.Matches[0].Matched || res.Matches[0].RuleID != 10 || res.Matches[0].FixedEssentialCategory != "TRANSPORT" {
		t.Fatalf("unexpected match for item 1: %+v", res.Matches[0])
	}
	// Item 2 matches rule 11 (Food Delivery), negated from rule 10!
	if !res.Matches[1].Matched || res.Matches[1].RuleID != 11 || res.Matches[1].TargetCategory != "Dining & Delivery" {
		t.Fatalf("unexpected match for item 2: %+v", res.Matches[1])
	}
	// Item 3 must NOT match inactive rule 12
	if res.Matches[2].Matched {
		t.Fatalf("inactive rule should never match: %+v", res.Matches[2])
	}
}

func TestMatchTransactionRules_EmptyArraySerialization(t *testing.T) {
	res := MatchTransactionRules(RulesMatchRequest{})
	raw, err := json.Marshal(res)
	if err != nil {
		t.Fatalf("marshal error: %v", err)
	}
	if !strings.Contains(string(raw), `"matches":[]`) {
		t.Fatalf("expected matches:[], got %s", string(raw))
	}
}
