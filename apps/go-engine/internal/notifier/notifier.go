package notifier

import (
	"fmt"
	"math"
	"strings"
	"time"
)

type UnpaidObligationInput struct {
	ID                 int     `json:"id"`
	Title              string  `json:"title"`
	Category           string  `json:"category"`
	MerchantOrPlatform string  `json:"merchantOrPlatform"`
	Month              int     `json:"month"`
	Year               int     `json:"year"`
	DueDateISO         string  `json:"dueDateIso"`
	MonthlyAmount      float64 `json:"monthlyAmount"`
	IsSettled          bool    `json:"isSettled"`
}

type KillSwitchInput struct {
	ID                      int    `json:"id"`
	Label                   string `json:"label"`
	PromoLabel              string `json:"promoLabel"`
	PromoEndDateISO         string `json:"promoEndDateIso"`
	PostPromoNormalAmount   int64  `json:"postPromoNormalAmount"`
	ProviderCancelConfirmed bool   `json:"providerCancelConfirmed"`
}

type WeeklyPaceInput struct {
	IncludeDigest         bool    `json:"includeDigest"`
	ISOWeek               string  `json:"isoWeek"`
	Status                string  `json:"status"`
	SafeToSpendTodayRp    float64 `json:"safeToSpendTodayRp"`
	RemainingLivingPoolRp float64 `json:"remainingLivingPoolRp"`
	DaysRemaining         int     `json:"daysRemaining"`
	Upcoming7DaysRp       float64 `json:"upcoming7DaysRp"`
	NetSavingsRatePct     float64 `json:"netSavingsRatePct"`
}

type NotifierRequest struct {
	UserID             int                     `json:"userId"`
	ReferenceDateISO   string                  `json:"referenceDateIso"`
	Locale             string                  `json:"locale"`
	DueLeadDays        []int                   `json:"dueLeadDays"`
	CreditStatementDay int                     `json:"creditStatementDay"`
	CreditDueDay       int                     `json:"creditDueDay"`
	PaylaterCutoffDay  int                     `json:"paylaterCutoffDay"`
	PaylaterDueDay     int                     `json:"paylaterDueDay"`
	KillSwitchLeadDays int                     `json:"killSwitchLeadDays"`
	AvailableCashRp    float64                 `json:"availableCashRp"`
	UnpaidLineItems    []UnpaidObligationInput `json:"unpaidLineItems"`
	KillSwitchCards    []KillSwitchInput       `json:"killSwitchCards"`
	WeeklyPace         *WeeklyPaceInput        `json:"weeklyPace,omitempty"`
}

type NotificationCandidate struct {
	DedupeKey     string         `json:"dedupeKey"`
	Type          string         `json:"type"`
	Severity      string         `json:"severity"`
	Title         string         `json:"title"`
	Body          string         `json:"body"`
	ActionPayload map[string]any `json:"actionPayload"`
}

type NotifierResult struct {
	Candidates      []NotificationCandidate `json:"candidates"`
	UpcomingCount   int                     `json:"upcomingCount"`
	OverdueCount    int                     `json:"overdueCount"`
	TotalUpcomingRp int64                   `json:"totalUpcomingRp"`
	CashSufficient  bool                    `json:"cashSufficient"`
	CashGapRp       int64                   `json:"cashGapRp"`
}

func formatRpID(amount int64) string {
	neg := amount < 0
	abs := amount
	if neg {
		abs = -abs
	}
	raw := fmt.Sprintf("%d", abs)
	if len(raw) <= 3 {
		if neg {
			return "-Rp " + raw
		}
		return "Rp " + raw
	}
	var parts []string
	for len(raw) > 3 {
		parts = append([]string{raw[len(raw)-3:]}, parts...)
		raw = raw[:len(raw)-3]
	}
	if len(raw) > 0 {
		parts = append([]string{raw}, parts...)
	}
	res := "Rp " + strings.Join(parts, ".")
	if neg {
		return "-" + res
	}
	return res
}

func parseDateUTC(iso string) (time.Time, bool) {
	trimmed := strings.TrimSpace(iso)
	if len(trimmed) > 10 {
		trimmed = trimmed[:10]
	}
	t, err := time.Parse("2006-01-02", trimmed)
	if err != nil {
		return time.Time{}, false
	}
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), true
}

func normalizeLocale(loc string) string {
	switch strings.ToUpper(strings.TrimSpace(loc)) {
	case "ID":
		return "ID"
	case "ZH":
		return "ZH"
	default:
		return "EN"
	}
}

func daysLeftOnDayOfMonth(ref time.Time, targetDay int) int {
	if targetDay < 1 || targetDay > 28 {
		return -1
	}
	y, m, d := ref.Year(), ref.Month(), ref.Day()
	candidate := time.Date(y, m, targetDay, 0, 0, 0, 0, time.UTC)
	if d > targetDay {
		candidate = candidate.AddDate(0, 1, 0)
	}
	return int(math.Round(candidate.Sub(ref).Hours() / 24.0))
}

func EvaluateNotifications(req NotifierRequest) NotifierResult {
	candidates := []NotificationCandidate{}
	loc := normalizeLocale(req.Locale)
	refDate, ok := parseDateUTC(req.ReferenceDateISO)
	if !ok {
		now := time.Now().UTC()
		refDate = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	}
	refISO := refDate.Format("2006-01-02")

	leadDays := req.DueLeadDays
	if len(leadDays) == 0 {
		leadDays = []int{3, 1, 0}
	}
	maxLead := 3
	for _, ld := range leadDays {
		if ld > maxLead {
			maxLead = ld
		}
	}
	ksLead := req.KillSwitchLeadDays
	if ksLead <= 0 {
		ksLead = 14
	}

	upcomingCount := 0
	overdueCount := 0
	var totalDueRp int64 = 0

	for _, item := range req.UnpaidLineItems {
		if item.IsSettled {
			continue
		}
		amt := int64(math.Round(item.MonthlyAmount))
		if amt <= 0 {
			continue
		}
		dueDate, ok := parseDateUTC(item.DueDateISO)
		if !ok {
			continue
		}
		daysRemaining := int(math.Round(dueDate.Sub(refDate).Hours() / 24.0))
		dueISO := dueDate.Format("2006-01-02")

		if daysRemaining < 0 && daysRemaining >= -30 {
			overdueCount++
			totalDueRp += amt
			lateDays := -daysRemaining
			var title, body string
			switch loc {
			case "ID":
				title = fmt.Sprintf("Tagihan lewat jatuh tempo (%d hari): %s", lateDays, item.Title)
				body = fmt.Sprintf("%s sebesar %s jatuh tempo pada %s. Segera lunasi atau geser ke siklus berikutnya.", item.MerchantOrPlatform, formatRpID(amt), dueISO)
			case "ZH":
				title = fmt.Sprintf("账单已逾期 (%d 天): %s", lateDays, item.Title)
				body = fmt.Sprintf("%s 账单 %s 原定到期日为 %s。请标记已付或顺延至下一周期。", item.MerchantOrPlatform, formatRpID(amt), dueISO)
			default:
				title = fmt.Sprintf("Overdue bill (%dd late): %s", lateDays, item.Title)
				body = fmt.Sprintf("%s obligation of %s was due on %s. Mark paid if settled or defer to next cycle.", item.MerchantOrPlatform, formatRpID(amt), dueISO)
			}
			candidates = append(candidates, NotificationCandidate{
				DedupeKey: fmt.Sprintf("BILL_OVERDUE:%d:%04d-%02d", item.ID, item.Year, item.Month),
				Type:      "BILL_OVERDUE",
				Severity:  "URGENCY",
				Title:     title,
				Body:      body,
				ActionPayload: map[string]any{
					"kind":       "LIABILITY_LINE_ITEM",
					"lineItemId": item.ID,
					"month":      item.Month,
					"year":       item.Year,
					"amountRp":   amt,
					"category":   item.Category,
					"title":      item.Title,
					"dueDateIso": dueISO,
					"deepLink":   fmt.Sprintf("/credit?month=%d&year=%d", item.Month, item.Year),
				},
			})
			continue
		}

		if daysRemaining >= 0 && daysRemaining <= maxLead {
			upcomingCount++
			totalDueRp += amt
			sev := "CAUTION"
			if daysRemaining <= 1 {
				sev = "URGENCY"
			}
			var title, body string
			switch loc {
			case "ID":
				if daysRemaining == 0 {
					title = fmt.Sprintf("Jatuh tempo hari ini: %s", item.Title)
				} else {
					title = fmt.Sprintf("Jatuh tempo H-%d: %s", daysRemaining, item.Title)
				}
				body = fmt.Sprintf("Tagihan %s sebesar %s (batas %s). Klik Tandai Lunas jika sudah dibayar.", item.MerchantOrPlatform, formatRpID(amt), dueISO)
			case "ZH":
				if daysRemaining == 0 {
					title = fmt.Sprintf("今日到期: %s", item.Title)
				} else {
					title = fmt.Sprintf("%d 天后到期: %s", daysRemaining, item.Title)
				}
				body = fmt.Sprintf("%s 账单金额 %s（到期日 %s）。如已付款可直接标记已付。", item.MerchantOrPlatform, formatRpID(amt), dueISO)
			default:
				if daysRemaining == 0 {
					title = fmt.Sprintf("Due today: %s", item.Title)
				} else {
					title = fmt.Sprintf("Due in %d day(s): %s", daysRemaining, item.Title)
				}
				body = fmt.Sprintf("%s bill for %s is due on %s. Mark paid if already settled.", item.MerchantOrPlatform, formatRpID(amt), dueISO)
			}

			candidates = append(candidates, NotificationCandidate{
				DedupeKey: fmt.Sprintf("BILL_DUE:%d:%s:H-%d", item.ID, dueISO, daysRemaining),
				Type:      "BILL_DUE_REMINDER",
				Severity:  sev,
				Title:     title,
				Body:      body,
				ActionPayload: map[string]any{
					"kind":          "LIABILITY_LINE_ITEM",
					"lineItemId":    item.ID,
					"month":         item.Month,
					"year":          item.Year,
					"amountRp":      amt,
					"category":      item.Category,
					"title":         item.Title,
					"dueDateIso":    dueISO,
					"daysRemaining": daysRemaining,
					"deepLink":      fmt.Sprintf("/credit?month=%d&year=%d", item.Month, item.Year),
				},
			})
		}
	}

	// Cutoff countdown check (within 0..2 days)
	plCutoff := req.PaylaterCutoffDay
	if plCutoff <= 0 {
		plCutoff = 15
	}
	if plDays := daysLeftOnDayOfMonth(refDate, plCutoff); plDays >= 0 && plDays <= 2 {
		var title, body string
		switch loc {
		case "ID":
			title = fmt.Sprintf("Jendela cutoff PayLater dalam %d hari (tgl %d)", plDays, plCutoff)
			body = "Pembelian baru setelah tanggal cutoff otomatis masuk ke siklus tagihan bulan berikutnya."
		case "ZH":
			title = fmt.Sprintf("PayLater 账单截断日还有 %d 天（%d日）", plDays, plCutoff)
			body = "截断日之后的新增消费将自动计入下一付款周期。"
		default:
			title = fmt.Sprintf("PayLater cutoff window in %d day(s) (day %d)", plDays, plCutoff)
			body = "New charges after the cutoff day roll into next month's liability cycle."
		}
		candidates = append(candidates, NotificationCandidate{
			DedupeKey: fmt.Sprintf("CUTOFF:PAYLATER:%s", refISO[:7]),
			Type:      "CUTOFF_ALERT",
			Severity:  "CAUTION",
			Title:     title,
			Body:      body,
			ActionPayload: map[string]any{
				"kind":     "CUTOFF",
				"deepLink": "/credit?sub=simulator",
			},
		})
	}

	if ccDays := daysLeftOnDayOfMonth(refDate, req.CreditStatementDay); ccDays >= 0 && ccDays <= 2 {
		var title, body string
		switch loc {
		case "ID":
			title = fmt.Sprintf("Cetak tagihan kartu kredit dalam %d hari (tgl %d)", ccDays, req.CreditStatementDay)
			body = "Periksa total cicilan dan langganan sebelum statement dicetak."
		case "ZH":
			title = fmt.Sprintf("信用卡账单日还有 %d 天（%d日）", ccDays, req.CreditStatementDay)
			body = "请在出账前核对本期分期与循环订阅金额。"
		default:
			title = fmt.Sprintf("Credit card statement cutoff in %d day(s) (day %d)", ccDays, req.CreditStatementDay)
			body = "Review active installments and subscriptions before statement generation."
		}
		candidates = append(candidates, NotificationCandidate{
			DedupeKey: fmt.Sprintf("CUTOFF:CREDIT_CARD:%s", refISO[:7]),
			Type:      "CUTOFF_ALERT",
			Severity:  "CAUTION",
			Title:     title,
			Body:      body,
			ActionPayload: map[string]any{
				"kind":     "CUTOFF",
				"deepLink": "/credit",
			},
		})
	}

	for _, ks := range req.KillSwitchCards {
		if ks.ProviderCancelConfirmed {
			continue
		}
		endDate, ok := parseDateUTC(ks.PromoEndDateISO)
		if !ok {
			continue
		}
		daysLeft := int(math.Round(endDate.Sub(refDate).Hours() / 24.0))
		if daysLeft < 0 || daysLeft > ksLead {
			continue
		}
		sev := "CAUTION"
		if daysLeft <= 3 {
			sev = "URGENCY"
		}
		endISO := endDate.Format("2006-01-02")
		var title, body string
		switch loc {
		case "ID":
			title = fmt.Sprintf("Kill-Switch %d hari lagi: %s", daysLeft, ks.Label)
			body = fmt.Sprintf("Masa promo berakhir %s. Batalkan sebelum perpanjangan otomatis tarif normal %s/bln.", endISO, formatRpID(ks.PostPromoNormalAmount))
		case "ZH":
			title = fmt.Sprintf("订阅止损倒计时 %d 天: %s", daysLeft, ks.Label)
			body = fmt.Sprintf("优惠期将于 %s 结束，未取消将按 %s/月 自动续费。", endISO, formatRpID(ks.PostPromoNormalAmount))
		default:
			title = fmt.Sprintf("Kill-Switch in %d day(s): %s", daysLeft, ks.Label)
			body = fmt.Sprintf("Promo ends %s. Cancel before auto-renewal at %s/mo.", endISO, formatRpID(ks.PostPromoNormalAmount))
		}
		candidates = append(candidates, NotificationCandidate{
			DedupeKey: fmt.Sprintf("KILL_SWITCH:%d:%s", ks.ID, endISO),
			Type:      "KILL_SWITCH_ALERT",
			Severity:  sev,
			Title:     title,
			Body:      body,
			ActionPayload: map[string]any{
				"kind":     "KILL_SWITCH",
				"cardId":   ks.ID,
				"deepLink": "/preferences?tab=notifications",
			},
		})
	}

	if req.WeeklyPace != nil && req.WeeklyPace.IncludeDigest {
		wp := req.WeeklyPace
		sev := "INFO"
		if wp.Status == "CAUTION" {
			sev = "CAUTION"
		} else if wp.Status == "BURNING_FAST" || wp.Status == "DEFICIT" {
			sev = "URGENCY"
		}
		safeRp := int64(math.Round(wp.SafeToSpendTodayRp))
		poolRp := int64(math.Round(wp.RemainingLivingPoolRp))
		upRp := int64(math.Round(wp.Upcoming7DaysRp))
		var title, body string
		switch loc {
		case "ID":
			title = fmt.Sprintf("Ringkasan Mingguan (%s): Batas Aman %s/hari", wp.ISOWeek, formatRpID(safeRp))
			body = fmt.Sprintf("Sisa pool harian %s untuk %d hari ke depan. Tagihan 7 hari mendatang: %s. Rasio tabungan: %.1f%%.", formatRpID(poolRp), wp.DaysRemaining, formatRpID(upRp), wp.NetSavingsRatePct)
		case "ZH":
			title = fmt.Sprintf("每周消费节奏简报 (%s): 今日安全额度 %s/天", wp.ISOWeek, formatRpID(safeRp))
			body = fmt.Sprintf("剩余 %d 天可用预算 %s，未来7天待付账单 %s，净储蓄率 %.1f%%。", wp.DaysRemaining, formatRpID(poolRp), formatRpID(upRp), wp.NetSavingsRatePct)
		default:
			title = fmt.Sprintf("Weekly Pace Digest (%s): Safe-to-Spend %s/day", wp.ISOWeek, formatRpID(safeRp))
			body = fmt.Sprintf("Remaining living pool %s across %d days left. Bills due in 7d: %s. Net savings rate: %.1f%%.", formatRpID(poolRp), wp.DaysRemaining, formatRpID(upRp), wp.NetSavingsRatePct)
		}
		candidates = append(candidates, NotificationCandidate{
			DedupeKey: fmt.Sprintf("WEEKLY_PACE:%s", wp.ISOWeek),
			Type:      "WEEKLY_PACE_DIGEST",
			Severity:  sev,
			Title:     title,
			Body:      body,
			ActionPayload: map[string]any{
				"kind":     "WEEKLY_DIGEST",
				"deepLink": "/reports",
			},
		})
	}

	avail := int64(math.Round(req.AvailableCashRp))
	sufficient := avail >= totalDueRp
	var gap int64 = 0
	if !sufficient {
		gap = totalDueRp - avail
	}

	return NotifierResult{
		Candidates:      candidates,
		UpcomingCount:   upcomingCount,
		OverdueCount:    overdueCount,
		TotalUpcomingRp: totalDueRp,
		CashSufficient:  sufficient,
		CashGapRp:       gap,
	}
}
