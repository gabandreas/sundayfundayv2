# User #1 Golden Ledger Lock (`userId = 1` / Gabriel)

This document is the immutable baseline specification for **User #1 (`Gabriel` / `cheeseburger`, `userId = 1`, `gabandreas22@gmail.com`)** across Neon Cloud and Local PostgreSQL (`127.0.0.1:5433`).

> [!CAUTION]
> **Strict Production Data Protection Law:**
> 1. Never wipe, seed fake balances onto, or run destructive E2E mutations against `userId = 1`.
> 2. All destructive E2E, fuzz, and mutation tests must run exclusively against **Demo Sandbox (`userId = 2`)**.
> 3. Any automated test or script that inspects `userId = 1` must be 100% read-only and must assert the exact figures in this lock file via `npx tsx scripts/verify-zero-defect-erp.ts`.

---

## 1. Consumption & Bill-Maturity Month Convention (`Period M`)

Under the canonical **Consumption & Bill-Maturity Month = Period `M`** law:
- **Period `M` is funded by `Payday(M-1)`** and covers daily living consumption from **`Payday(M-1)` through `Day before Payday(M)`**, while paying all **Month `M` due dates** (`dueMonth === periodMonth`, `maturityMonth === periodMonth`):
  - **`10/2026` (`Oct 2026` — `LOCKED`):** Funded by **28 Sep 2026** payday (`28 Sep – 27 Oct 2026`), paid October 2026 bills (`Rp 4.082.655`).
  - **`11/2026` (`Nov 2026` — `LOCKED`, Closed 2 Dec 2026):** Funded by **28 Oct 2026** payday (`28 Oct – 26 Nov 2026`, `30 days`), pays November 2026 bills (`Due Nov 11, 25`: `PayLater Rp 3.264.116`, `CC Rp 1.060.900`, `Personal Rp 197.960`, `Total Debt = Rp 4.522.976`), `Daily Ops = Rp 1.720.316` (`Rp 1.720.116` spent incl. Nov 26 cash sync + **`Rp 200`** remaining cash), `Transport / Nov 25 Bill = Rp 200.000 / Rp 200.000`, `P1 = Rp 6.341`, `P2 = Rp 250.000`, `deficitUncovered = Rp 108.633`.
  - **`12/2026` (`Dec 2026` — `DRAFT`, ACTIVE on 27 Nov – 27 Dec 2026):** Funded by **27 Nov 2026** payday (`Slip Net Pay Rp 5.904.000` minus direct Benefit by GreatDay payroll deductions `Rp 350.000` advance + `Rp 10.500` fee = **`Rp 5.543.500`** bank transfer to Permata) + Natal THR paid max `H-7` on **18 Dec 2026** (`264/365 * Rp 5.300.000 gross base only = Rp 3.833.425`, annual bonus default `Rp 0`) + **BSU Pemerintah Rp 600.000** (`11 Dec 2026`), total income **`Rp 9.976.925`**, runs `27 Nov – 27 Dec 2026` (`31 days`), pays December 2026 bills (`Due Dec 1, 8, 12, 17, 23, 24, 25`: `PayLater Rp 3.299.419` (all 22 items settled incl. `MyBasic 1/3`, `Wrangler 1/6`, `AURAVIBE 1/3` reconciled vs Shopee), Permata CC statement `24/11/26` **`Rp 704.196`**, `Personal + P1 Refund Rp 1.246.689`, `Vape Supplies Quota Rp 155.000`, `Mobile Data Quota Rp 100.000`, `Total Deductions = Rp 5.505.304`), `Daily Ops = Rp 1.500.000`, `P1 = Rp 1.000.000`, `Discretionary = Rp 1.671.621`, **`deficit = Rp 0`**.
  - **`01/2027` (`Jan 2027` — `DRAFT`):** Funded by **28 Dec 2026** payday (`Rp 5.841.000`, `25 Dec` payslip Net Pay after `Other Deduction -Rp 100.000`, Natal THR stays in `12/2026`), runs `28 Dec 2026 – 26 Jan 2027` (`30 days`), pays January 2027 bills (`PayLater Rp 2.830.419` incl. `Gembus Meals`, `Japota x3 1/6`, `Casio Tank 1/6`, `Vape Cartridge & Liquid Dec 25 1/3`, `Executive Shirt Jacket 1/6`, `Gelang Project Ninety Seven 1/3`, `MyBasic Fitted Tee & Parfum Sepatu 1/6`, `Parfum Mykonos Conquer 1/6`, plus 1.1 purchases `Martabak Djuara 1/3`, `Human Greatness CoolTech 1/6`, `AcnePlus Spot Care 1/6`, `Christophe Arden CA 1005 1/6`, `CC Rp 1.209.846` incl. PDF `25 Nov–21 Dec` `Rp 1.124.376` + `#29 Gemini AI Pro 2 Rp 85.470`, `Personal Rp 669.970`, `Total Debt = Rp 4.710.235`), `Daily Ops = Rp 595.765` (target `Rp 1.500.000`), `P1 = Rp 0`, `P2 = Rp 0`, `deficit = Rp 904.235`.
  - **`02/2027` (`Feb 2027` — `DRAFT`):** Funded by **27 Jan 2027** payday (`Rp 5.866.000`, `19 working days` after `Dec 24` leave), runs `27 Jan – 25 Feb 2027` (`30 days`), pays February 2027 bills (`PayLater Rp 1.994.197` incl. `Japota x3 2/6`, `Casio Tank 2/6`, `Vape Cartridge & Liquid Dec 25 2/3`, `Executive Shirt Jacket 2/6`, `Gelang Project Ninety Seven 2/3`, `MyBasic Fitted Tee & Parfum Sepatu 2/6`, `Parfum Mykonos Conquer 2/6`, plus 1.1 purchases `2/3..2/6`, `CC Rp 1.009.545` incl. `UNIQLO and JW ANDERSON Straight Jeans 1/12` `Rp 53.300` + SimplePay admin fee `Rp 25.000` + Jan 2 Steam Visa `Rp 108.399`, `Personal Rp 522.010`, `Total Debt = Rp 3.525.752`), `Telkomsel Halo Optima (70GB) Rp 111.000/mo` (due `5-15th`, first postpaid bill starting `02/2027`), `Daily Ops = Rp 1.500.000`, `P1 = Rp 194.248`, `P2 = Rp 0`.
  - **`03/2027` (`Mar 2027` — `DRAFT`):** Funded by **26 Feb 2027** payday (`Rp 5.891.000`), runs `26 Feb – 28 Mar 2027` (`31 days`), pays March 2027 bills (`PayLater Rp 1.234.367` incl. `Vape Cartridge & Liquid Dec 25 3/3`, `Executive Shirt Jacket 3/6`, `Gelang Project Ninety Seven 3/3`, `MyBasic Fitted Tee & Parfum Sepatu 3/6`, `Parfum Mykonos Conquer 3/6`, plus 1.1 purchases `3/3` / `3/6`, `CC Rp 876.146` incl. `UNIQLO and JW ANDERSON Straight Jeans 2/12`, `Total Debt = Rp 2.110.513`, **SPinjam = `Rp 0`**), `Telkomsel Halo Optima (70GB) Rp 111.000/mo`, `Daily Ops = Rp 1.500.000`, `P1 = Rp 1.000.000`, `P2 = Rp 634.487`.
  - **`04/2027` (`Apr 2027` — `DRAFT`):** Funded by **29 Mar 2027** payday (`Rp 5.766.000`), runs `29 Mar – 26 Apr 2027` (`29 days`), pays April 2027 bills (`PayLater Rp 627.872` incl. `Executive Shirt Jacket 4/6`, `MyBasic Fitted Tee & Parfum Sepatu 4/6`, `Parfum Mykonos Conquer 4/6`, `Human Greatness CoolTech 4/6`, `AcnePlus Spot Care 4/6`, `Christophe Arden CA 1005 4/6`, `CC Rp 859.434`, `Total Debt = Rp 1.487.306`), `Telkomsel Halo Optima (70GB) Rp 111.000/mo`, `Daily Ops = Rp 1.500.000`, `P1 = Rp 1.000.000`, `P2 = Rp 1.132.694`.
  - **`05/2027..09/2027` (`May..Sep 2027` — `DRAFT`):** Contiguous Two-Stage paycycles funded by `27 Apr`, `27 May`, **`29 Jun`**, **`27 Jul`**, **`27 Aug 2027`** paydays, pays May 2027 bills (`PayLater Rp 452.549`, `Total Debt = Rp 995.483`, final `6/6` `Wrangler Denim Rp 50.907`), Jun 2027 bills (`PayLater Rp 401.642`, `Total Debt = Rp 944.576`, final `6/6` `Hush Puppies Polo`, `Japota x3`, `Casio Tank`, `Executive Shirt Jacket`, `MyBasic Fitted Tee & Parfum Sepatu`, `Parfum Mykonos Conquer`, `Human Greatness CoolTech`, `AcnePlus Spot Care`, `Christophe Arden CA 1005`), and Jul..Sep 2027 bills (`Total Debt = Rp 542.934`), `Telkomsel Halo Optima (70GB) Rp 111.000/mo`, `Daily Ops = Rp 1.500.000`, `P1 = Rp 1.000.000`. (`UNIQLO and JW ANDERSON Straight Jeans` continues through `01/2028` at `Rp 53.300/mo`.)

---

## 2. Active Cycle `11/2026` (`28 Oct – 26 Nov 2026`) Forensic Invariants

| Field / Metric | Exact Locked Value | Notes |
| --- | ---: | --- |
| `status` | `LOCKED` | Closed on `2026-12-02` |
| `payrollPayoutDate` | `2026-10-28` | Confirmed start of `11/2026` consumption window |
| `netSalaryIncome` | `Rp 5.891.000` | Base `5.300.000 - BPJS 159.000 + Laptop 250.000 + 20d * 25.000` |
| `finalTotalIncome` | `Rp 5.891.000` | Borrowed bridge loan (`Rp 900.000`) never inflates Net Income |
| `bridgeInflowAmount` | `Rp 900.000` | Tracked separately as bridge loan liquidity |
| `totalDeductions` | `Rp 4.522.976` | `PayLater 3.264.116 + CC 1.060.900 + Personal 197.960` |
| `transport` / `internet` | `Rp 200.000` / `Rp 200.000` | `Transport Quota` & `Nov 25 Bill`, both settled (`Rp 400.000` total) |
| `dailyOperational` | `Rp 1.720.316` | Revised living cash pool (`isManualOverride = true`) |
| `actualDailyOperational` | `Rp 1.720.316` | Funded living cash pool |
| `totalDailySpent` | `Rp 1.720.116` | `Rp 1.712.978` + `Rp 7.138` Nov 26 end-of-cycle cash sync |
| `remainingBudget` | `Rp 200` | Exact Remaining Living Cash (`1.720.316 - 1.720.116`) |
| `actualSavings` (`lockedP1`) | `Rp 6.341` | Core Savings (P1) after Rp 250k Hoodie temporary transfer |
| `selfReward` (`lockedP2`) | `Rp 250.000` | Self-Reward (P2) |
| `deficitUncovered` | `Rp 108.633` | Exact conservation: `6.899.633` allocated (incl. `Nov 25 Bill Rp 200.000`) minus `6.791.000` income+bridge |

---

## 3. All-Period Snapshot Baseline Table (`07/2026` – `09/2027`)

| Period | Status | Manual Override | Final Total Income | Total Debt (`totalDeductions`) | Funded Living (`actualDailyOperational`) | Core Savings (`actualSavings`) | Self-Reward (`selfReward`) | Uncovered Deficit | Funding Payday |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `07/2026` | `LOCKED` | `false` | `Rp 5.841.000` | `Rp 0` | `Rp 2.850.000` | `Rp 1.000.000` | `Rp 1.456.000` | `Rp 0` | `2026-06-25` |
| `08/2026` | `LOCKED` | `false` | `Rp 5.891.000` | `Rp 2.524.000` | `Rp 2.850.000` | `Rp 0` | `Rp 67.000` | `Rp 0` | `2026-07-25` |
| `09/2026` | `LOCKED` | `false` | `Rp 5.881.400` | `Rp 2.985.684` | `Rp 2.045.000` | `Rp 500.000` | `Rp 716` | `Rp 0` | `2026-08-25` |
| `10/2026` | `LOCKED` | `false` | `Rp 5.791.000` | `Rp 4.082.655` | `Rp 991.000` | `Rp 328.345` | `Rp 0` | `Rp 0` | `2026-09-28` |
| `11/2026` | `LOCKED` | `true` | `Rp 5.891.000` | `Rp 4.522.976` | `Rp 1.720.316` | `Rp 6.341` | `Rp 250.000` | `Rp 108.633` | `2026-10-28` |
| `12/2026` | `DRAFT` | `false` | `Rp 9.976.925` | `Rp 5.505.304` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 1.671.621` | `Rp 0` | `2026-11-27` |
| `01/2027` | `DRAFT` | `false` | `Rp 5.841.000` | `Rp 4.710.235` | `Rp 595.765` | `Rp 0` | `Rp 0` | `Rp 904.235` | `2026-12-28` |
| `02/2027` | `DRAFT` | `false` | `Rp 5.866.000` | `Rp 3.525.752` | `Rp 1.500.000` | `Rp 194.248` | `Rp 0` | `Rp 0` | `2027-01-27` |
| `03/2027` | `DRAFT` | `false` | `Rp 5.891.000` | `Rp 2.110.513` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 634.487` | `Rp 0` | `2027-02-26` |
| `04/2027` | `DRAFT` | `false` | `Rp 5.766.000` | `Rp 1.487.306` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 1.132.694` | `Rp 0` | `2027-03-29` |
| `05/2027` | `DRAFT` | `false` | `Rp 5.916.000` | `Rp 995.483` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 1.774.517` | `Rp 0` | `2027-04-27` |
| `06/2027` | `DRAFT` | `false` | `Rp 5.891.000` | `Rp 944.576` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 1.800.424` | `Rp 0` | `2027-05-27` |
| `07/2027` | `DRAFT` | `false` | `Rp 5.841.000` | `Rp 542.934` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 2.152.066` | `Rp 0` | `2027-06-29` |
| `08/2027` | `DRAFT` | `false` | `Rp 5.941.000` | `Rp 542.934` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 2.252.066` | `Rp 0` | `2027-07-27` |
| `09/2027` | `DRAFT` | `false` | `Rp 5.916.000` | `Rp 542.934` | `Rp 1.500.000` | `Rp 1.000.000` | `Rp 2.227.066` | `Rp 0` | `2027-08-27` |
