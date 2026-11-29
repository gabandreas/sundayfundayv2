package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func TestDispatchCommandAndWorkerLoop(t *testing.T) {
	lines := strings.Join([]string{
		`{"id":"r1","cmd":"version","payload":{}}`,
		`{"id":"r2","cmd":"doctor-audit","payload":{"lineItems":[{"id":1,"month":12,"year":2026,"category":"PAYLATER","amount":300000}],"bulkBills":[{"month":12,"year":2026,"paylaterAmount":300000,"personalDebtAmount":0,"creditCardAmount":0,"totalAmount":300000}],"snapshots":[]}}`,
		`{"id":"r3","cmd":"does-not-exist","payload":{}}`,
		`{"id":"r4","cmd":"paycycle","payload":{"baseSalary":7000000,"dailyAllowance":35000,"laptopAllowance":250000,"workingDays":[21]}}`,
	}, "\n") + "\n"

	var out bytes.Buffer
	if err := runWorkerLoop(strings.NewReader(lines), &out); err != nil {
		t.Fatalf("expected worker loop to finish cleanly, got: %v", err)
	}

	rawLines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(rawLines) != 4 {
		t.Fatalf("expected 4 worker response lines, got %d: %s", len(rawLines), out.String())
	}

	var r1, r2, r3, r4 struct {
		ID     string          `json:"id"`
		Ok     bool            `json:"ok"`
		Result json.RawMessage `json:"result"`
		Error  string          `json:"error"`
	}
	_ = json.Unmarshal([]byte(rawLines[0]), &r1)
	_ = json.Unmarshal([]byte(rawLines[1]), &r2)
	_ = json.Unmarshal([]byte(rawLines[2]), &r3)
	_ = json.Unmarshal([]byte(rawLines[3]), &r4)

	if !r1.Ok || r1.ID != "r1" || !strings.Contains(string(r1.Result), "sundayfunday-go-engine") {
		t.Fatalf("unexpected r1 response: %s", rawLines[0])
	}
	if !r2.Ok || r2.ID != "r2" || !strings.Contains(string(r2.Result), `"isHealthy":true`) {
		t.Fatalf("unexpected r2 response: %s", rawLines[1])
	}
	if r3.Ok || r3.ID != "r3" || !strings.Contains(r3.Error, "unknown command") {
		t.Fatalf("expected r3 unknown command error without exiting loop, got: %s", rawLines[2])
	}
	if !r4.Ok || r4.ID != "r4" || len(r4.Result) == 0 {
		t.Fatalf("expected worker loop to keep serving r4 after error, got: %s", rawLines[3])
	}

	extraLines := strings.Join([]string{
		`{"id":"r5","cmd":"notifier","payload":{"userId":1,"referenceDateIso":"2026-11-29","locale":"EN","dueLeadDays":[3,1,0],"availableCashRp":500000,"unpaidLineItems":[{"id":7,"title":"SPayLater Test","category":"PAYLATER","merchantOrPlatform":"SPayLater","month":11,"year":2026,"dueDateIso":"2026-11-30","monthlyAmount":300000,"isSettled":false}]}}`,
		`{"id":"r6","cmd":"rules","payload":{"rules":[{"id":1,"name":"Coffee","pattern":"kopi","matchField":"ANY","targetType":"EXPENSE","targetCategory":"Coffee & Nicotine","priority":10,"isActive":true}],"items":[{"refId":"tx1","label":"Kopi Kenangan","merchant":"Kopi Kenangan"}]}}`,
	}, "\n") + "\n"
	var extraOut bytes.Buffer
	if err := runWorkerLoop(strings.NewReader(extraLines), &extraOut); err != nil {
		t.Fatalf("extra worker loop failed: %v", err)
	}
	extraResp := strings.Split(strings.TrimSpace(extraOut.String()), "\n")
	if len(extraResp) != 2 || !strings.Contains(extraResp[0], `"BILL_DUE_REMINDER"`) || !strings.Contains(extraResp[1], `"Coffee & Nicotine"`) {
		t.Fatalf("unexpected notifier/rules worker responses: %s", extraOut.String())
	}
}
