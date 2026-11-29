package splitsolve

import (
	"sort"
	"strings"
)

type GroupExpenseItem struct {
	PaidBy       string   `json:"paidBy"`
	AmountRp     int64    `json:"amountRp"`
	Participants []string `json:"participants"`
}

type SplitSimplifyRequest struct {
	Expenses []GroupExpenseItem `json:"expenses"`
}

type PersonNetBalance struct {
	Person       string `json:"person"`
	NetBalanceRp int64  `json:"netBalanceRp"`
}

type MinimalTransfer struct {
	From     string `json:"from"`
	To       string `json:"to"`
	AmountRp int64  `json:"amountRp"`
}

type SplitSimplifyResult struct {
	Balances  []PersonNetBalance `json:"balances"`
	Transfers []MinimalTransfer  `json:"transfers"`
}

func SimplifyGroupDebts(req SplitSimplifyRequest) SplitSimplifyResult {
	netMap := make(map[string]int64)
	for _, exp := range req.Expenses {
		payer := strings.TrimSpace(exp.PaidBy)
		if payer == "" || exp.AmountRp <= 0 || len(exp.Participants) == 0 {
			continue
		}
		validParts := make([]string, 0, len(exp.Participants))
		for _, p := range exp.Participants {
			trimmed := strings.TrimSpace(p)
			if trimmed != "" {
				validParts = append(validParts, trimmed)
			}
		}
		n := int64(len(validParts))
		if n == 0 {
			continue
		}
		netMap[payer] += exp.AmountRp
		baseShare := exp.AmountRp / n
		rem := exp.AmountRp % n
		for idx, part := range validParts {
			share := baseShare
			if int64(idx) < rem {
				share++
			}
			netMap[part] -= share
		}
	}

	names := make([]string, 0, len(netMap))
	for name := range netMap {
		names = append(names, name)
	}
	sort.Strings(names)

	balances := make([]PersonNetBalance, 0, len(names))
	type side struct {
		name string
		amt  int64
	}
	creditors := make([]side, 0)
	debtors := make([]side, 0)
	for _, name := range names {
		bal := netMap[name]
		balances = append(balances, PersonNetBalance{Person: name, NetBalanceRp: bal})
		if bal > 0 {
			creditors = append(creditors, side{name: name, amt: bal})
		} else if bal < 0 {
			debtors = append(debtors, side{name: name, amt: -bal})
		}
	}

	sort.SliceStable(creditors, func(i, j int) bool {
		if creditors[i].amt == creditors[j].amt {
			return creditors[i].name < creditors[j].name
		}
		return creditors[i].amt > creditors[j].amt
	})
	sort.SliceStable(debtors, func(i, j int) bool {
		if debtors[i].amt == debtors[j].amt {
			return debtors[i].name < debtors[j].name
		}
		return debtors[i].amt > debtors[j].amt
	})

	transfers := make([]MinimalTransfer, 0)
	ci, di := 0, 0
	for ci < len(creditors) && di < len(debtors) {
		pay := creditors[ci].amt
		if debtors[di].amt < pay {
			pay = debtors[di].amt
		}
		if pay > 0 {
			transfers = append(transfers, MinimalTransfer{
				From:     debtors[di].name,
				To:       creditors[ci].name,
				AmountRp: pay,
			})
		}
		creditors[ci].amt -= pay
		debtors[di].amt -= pay
		if creditors[ci].amt == 0 {
			ci++
		}
		if debtors[di].amt == 0 {
			di++
		}
	}

	return SplitSimplifyResult{
		Balances:  balances,
		Transfers: transfers,
	}
}
