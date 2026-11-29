package rules

import (
	"sort"
	"strings"
)

type TransactionRuleInput struct {
	ID                     int    `json:"id"`
	Name                   string `json:"name"`
	Pattern                string `json:"pattern"`
	MatchField             string `json:"matchField"`
	TargetType             string `json:"targetType"`
	TargetCategory         string `json:"targetCategory"`
	TargetBucketKey        string `json:"targetBucketKey"`
	FixedEssentialCategory string `json:"fixedEssentialCategory"`
	MarkRecurring          bool   `json:"markRecurring"`
	Priority               int    `json:"priority"`
	IsActive               bool   `json:"isActive"`
}

type RuleEvalItem struct {
	RefID    string `json:"refId"`
	Label    string `json:"label"`
	Merchant string `json:"merchant"`
}

type RulesMatchRequest struct {
	Rules []TransactionRuleInput `json:"rules"`
	Items []RuleEvalItem         `json:"items"`
}

type RuleEvalMatch struct {
	RefID                  string `json:"refId"`
	Matched                bool   `json:"matched"`
	RuleID                 int    `json:"ruleId,omitempty"`
	RuleName               string `json:"ruleName,omitempty"`
	TargetType             string `json:"targetType,omitempty"`
	TargetCategory         string `json:"targetCategory,omitempty"`
	TargetBucketKey        string `json:"targetBucketKey,omitempty"`
	FixedEssentialCategory string `json:"fixedEssentialCategory,omitempty"`
	MarkRecurring          bool   `json:"markRecurring"`
}

type RulesMatchResult struct {
	Matches []RuleEvalMatch `json:"matches"`
}

func patternMatches(pattern string, haystack string) bool {
	if strings.TrimSpace(pattern) == "" || strings.TrimSpace(haystack) == "" {
		return false
	}
	parts := strings.Split(pattern, "|")
	hasPositive := false
	positiveMatched := false

	for _, rawTok := range parts {
		tok := strings.ToLower(strings.TrimSpace(rawTok))
		if tok == "" {
			continue
		}
		if strings.HasPrefix(tok, "!") {
			excluded := strings.TrimSpace(tok[1:])
			if excluded != "" && strings.Contains(haystack, excluded) {
				return false
			}
			continue
		}
		hasPositive = true
		if strings.Contains(haystack, tok) {
			positiveMatched = true
		}
	}

	return hasPositive && positiveMatched
}

func MatchTransactionRules(req RulesMatchRequest) RulesMatchResult {
	active := make([]TransactionRuleInput, 0, len(req.Rules))
	for _, r := range req.Rules {
		if r.IsActive && strings.TrimSpace(r.Pattern) != "" {
			active = append(active, r)
		}
	}

	sort.SliceStable(active, func(i, j int) bool {
		if active[i].Priority != active[j].Priority {
			return active[i].Priority < active[j].Priority
		}
		return active[i].ID < active[j].ID
	})

	matches := []RuleEvalMatch{}
	for _, item := range req.Items {
		lbl := strings.ToLower(strings.TrimSpace(item.Label))
		merch := strings.ToLower(strings.TrimSpace(item.Merchant))
		combined := strings.TrimSpace(lbl + " " + merch)

		matched := RuleEvalMatch{
			RefID:   item.RefID,
			Matched: false,
		}

		for _, rule := range active {
			haystack := combined
			switch strings.ToUpper(strings.TrimSpace(rule.MatchField)) {
			case "LABEL":
				haystack = lbl
			case "MERCHANT":
				haystack = merch
			}
			if patternMatches(rule.Pattern, haystack) {
				matched = RuleEvalMatch{
					RefID:                  item.RefID,
					Matched:                true,
					RuleID:                 rule.ID,
					RuleName:               rule.Name,
					TargetType:             rule.TargetType,
					TargetCategory:         rule.TargetCategory,
					TargetBucketKey:        rule.TargetBucketKey,
					FixedEssentialCategory: rule.FixedEssentialCategory,
					MarkRecurring:          rule.MarkRecurring,
				}
				break
			}
		}

		matches = append(matches, matched)
	}

	return RulesMatchResult{Matches: matches}
}
