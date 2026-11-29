import { Injectable, Optional } from '@nestjs/common';
import { SnapshotsSelectors } from '../snapshots/snapshots.selectors';
import { SnapshotsService } from '../snapshots/snapshots.service';
import { FinanceService } from '../finance/finance.service';
import { FinanceSelectors } from '../finance/finance.selectors';
import { CreditService } from '../credit/credit.service';
import { CreditSelectors } from '../credit/credit.selectors';
import { SavingsSelectors } from '../savings/savings.selectors';
import { SavingsService } from '../savings/savings.service';
import { WishlistService } from '../wishlist/wishlist.service';
import { PrismaService } from '../prisma/prisma.service';
import { RulesSelectors } from '../rules/rules.selectors';
import { RulesService } from '../rules/rules.service';
import { MarqueeInstrument, MarqueeToolName } from './marquee-nlu';
import { evaluateFormulaDslTs } from '../calculator/formula-dsl';

export interface MarqueeCardItem {
  label: string;
  value: string;
  tone?: 'default' | 'positive' | 'caution' | 'urgency';
}

export type MarqueePendingActionType =
  | 'CONFIRM_EXPENSE'
  | 'CONFIRM_SHIFT_LIABILITY'
  | 'CONFIRM_SETTLE_LIABILITY'
  | 'CONFIRM_BUDGET_REVISION'
  | 'CONFIRM_SAVINGS_ACTION'
  | 'CONFIRM_WISHLIST_ADD'
  | 'CONFIRM_SUBSCRIPTION_ACTION';

export interface MarqueePendingAction {
  type: MarqueePendingActionType;
  title?: string;
  payload: Record<string, any>;
}

function formatInstrumentLabel(inst: string): string {
  const up = (inst || '').toUpperCase();
  if (up === 'PAYLATER' || up === 'SPAYLATER') return 'SPayLater';
  if (up === 'CREDIT_CARD' || up === 'CC') return 'Credit Card';
  if (up === 'SPINJAM') return 'SPinjam';
  if (up === 'CASH_LOAN') return 'Cash Loan';
  if (up === 'CASH') return 'Living Cash';
  return inst;
}

export interface MarqueeToolResult {
  ok: boolean;
  tool: MarqueeToolName;
  summary: string;
  cards: MarqueeCardItem[];
  pendingAction?: MarqueePendingAction;
  data?: Record<string, unknown>;
}

export interface MarqueeExecutionContext {
  userId: number;
  confirm?: boolean;
  month?: number;
  year?: number;
}

function formatRp(amount: number): string {
  const abs = Math.round(Math.abs(amount));
  const sign = amount < 0 ? '-' : '';
  return `${sign}Rp ${abs.toLocaleString('id-ID')}`;
}

/**
 * Evaluates custom financial formulas using the unified recursive-descent AST DSL engine
 * without dynamic eval. Supports lowercase & uppercase tokens.
 */
function evaluateSafeFormulaExpression(
  rawExpr: string,
  vars: Record<string, number>,
): { valueRp: number; substituted: string } {
  let expr = rawExpr.trim();
  const eqIdx = expr.indexOf('=');
  const eqPrefix = eqIdx > 0 ? expr.slice(0, eqIdx).trim() : '';
  if (eqPrefix && /^[a-zA-Z_][a-zA-Z0-9_\s]*$/.test(eqPrefix) && !/[<>!]/.test(expr.slice(eqIdx - 1, eqIdx + 2))) {
    expr = expr.slice(eqIdx + 1).trim();
  }

  const upperVars: Record<string, number> = {};
  let substituted = expr;
  for (const [key, val] of Object.entries(vars)) {
    const rounded = Math.round(val);
    upperVars[key.toUpperCase()] = rounded;
    const re = new RegExp(`\\b${key}\\b`, 'gi');
    substituted = substituted.replace(re, String(rounded));
  }

  const astResult = evaluateFormulaDslTs(expr, upperVars);
  if (!astResult.valid) {
    const fallbackExpr = 'NET_INCOME - TOTAL_DEBT - LIVING_POOL';
    const fb = evaluateFormulaDslTs(fallbackExpr, upperVars);
    return {
      valueRp: fb.valid ? fb.valueRp : 0,
      substituted: astResult.error ? `Invalid syntax (${astResult.error})` : substituted,
    };
  }
  return {
    valueRp: astResult.valueRp,
    substituted,
  };
}

const HISTORY_SYNONYM_GROUPS: string[][] = [
  ['kopi', 'coffee', 'americano', 'espresso', 'latte', 'kenangan', 'starbucks', 'fore', 'tuku', 'cafe'],
  ['grab', 'gojek', 'ojek', 'transport', 'krl', 'commuter', 'mrt', 'taxi', 'bensin', 'fuel', 'parkir'],
  ['rokok', 'dunhill', 'vape', 'liquid', 'cartridge', 'pod', 'cigarette'],
  ['makan', 'food', 'lunch', 'dinner', 'sate', 'warteg', 'gofood', 'grabfood', 'shopeefood', 'bakmi'],
  ['sepatu', 'shoes', 'nike', 'dunk', 'new balance', 'sneakers'],
  ['ai', 'claude', 'anthropic', 'gemini', 'google', 'deepseek', 'openai', 'chatgpt'],
  ['internet', 'kuota', 'wifi', 'biznet', 'telkomsel', 'indihome'],
  ['cukur', 'haircut', 'barber', 'grooming'],
];

function expandSearchTerms(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const expanded = new Set<string>(tokens);
  for (const tok of tokens) {
    for (const grp of HISTORY_SYNONYM_GROUPS) {
      if (grp.some((word) => word.includes(tok) || tok.includes(word))) {
        for (const word of grp) expanded.add(word);
      }
    }
  }
  return Array.from(expanded);
}

@Injectable()
export class MarqueeToolsService {
  constructor(
    private readonly snapshotsSelectors: SnapshotsSelectors,
    private readonly financeService: FinanceService,
    private readonly financeSelectors: FinanceSelectors,
    private readonly creditService: CreditService,
    private readonly creditSelectors: CreditSelectors,
    private readonly savingsSelectors: SavingsSelectors,
    @Optional() private readonly snapshotsService?: SnapshotsService,
    @Optional() private readonly wishlistService?: WishlistService,
    @Optional() private readonly savingsService?: SavingsService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly rulesSelectors?: RulesSelectors,
    @Optional() private readonly rulesService?: RulesService,
  ) {}

  private async resolvePeriod(
    userId: number,
    month?: number,
    year?: number,
  ): Promise<{ month: number; year: number }> {
    if (month && year) return { month, year };
    try {
      const def = await this.snapshotsSelectors.getDefaultActivePeriod(userId);
      return { month: def.month, year: def.year };
    } catch {
      const now = new Date();
      return { month: now.getMonth() + 1, year: now.getFullYear() };
    }
  }

  async getUserMemoryRules(userId: number): Promise<
    Array<{
      id: string;
      ruleText: string;
      merchantPattern?: string;
      defaultInstrument?: 'CASH' | 'PAYLATER' | 'CREDIT_CARD';
      createdAt: string;
    }>
  > {
    if (!this.prisma?.globalConfig || typeof this.prisma.globalConfig.findFirst !== 'function') {
      return [];
    }
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    const policy =
      cfg?.financialPolicyJson && typeof cfg.financialPolicyJson === 'object'
        ? (cfg.financialPolicyJson as Record<string, any>)
        : {};
    const list = Array.isArray(policy.marqueeMemory) ? policy.marqueeMemory : [];
    return list
      .filter((r: any) => r && typeof r.ruleText === 'string')
      .map((r: any) => ({
        id: String(r.id || ''),
        ruleText: String(r.ruleText),
        ...(r.merchantPattern ? { merchantPattern: String(r.merchantPattern) } : {}),
        ...(r.defaultInstrument ? { defaultInstrument: r.defaultInstrument } : {}),
        createdAt: String(r.createdAt || ''),
      }));
  }

  async deleteUserMemoryRule(userId: number, memoryId: string): Promise<{ removed: number; remaining: number }> {
    if (!this.prisma?.globalConfig) return { removed: 0, remaining: 0 };
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    if (!cfg) return { removed: 0, remaining: 0 };
    const policy =
      cfg.financialPolicyJson && typeof cfg.financialPolicyJson === 'object'
        ? { ...(cfg.financialPolicyJson as Record<string, any>) }
        : {};
    const existing = await this.getUserMemoryRules(userId);
    const q = memoryId.toLowerCase().trim();
    const filtered = existing.filter(
      (r) =>
        r.id !== memoryId &&
        !(q && (r.merchantPattern?.toLowerCase().includes(q) || r.ruleText.toLowerCase().includes(q))),
    );
    policy.marqueeMemory = filtered;
    await this.prisma.globalConfig.update({
      where: { id: cfg.id },
      data: { financialPolicyJson: policy as any },
    });
    return { removed: existing.length - filtered.length, remaining: filtered.length };
  }

  async executeTool(
    tool: MarqueeToolName,
    args: Record<string, any>,
    ctx: MarqueeExecutionContext,
  ): Promise<MarqueeToolResult> {
    if (tool === 'refuse_out_of_scope') {
      const reqText = String(args.reasonQuery ?? args.query ?? '').toLowerCase();
      const loc: 'en' | 'id' | 'zh' =
        args.locale === 'zh' || /[\u4e00-\u9fff]/.test(reqText)
          ? 'zh'
          : args.locale === 'id' ||
              /\b(tolong|dong|buat|unduh|pasang|saya|aku|kamu|gimana|tolongin|sekarang|siapa|puisi|cuaca)\b/.test(
                reqText,
              )
            ? 'id'
            : 'en';
      const summary =
        loc === 'id'
          ? 'Saya hanya menangani urusan keuangan pribadi di dalam Sunday Funday ERP (batas belanja harian, pencatatan transaksi, rekonsiliasi tagihan, cicilan, tabungan, pajak, dan skenario kas). Saya tidak melayani permintaan di luar topik keuangan, perintah terminal, atau query database mentah.'
          : loc === 'zh'
            ? '我仅处理 Sunday Funday ERP 内的个人财务事项（每日安全支出、快速记账、账单对账、分期还款、储蓄目标、税务报表与现金流模拟），无法执行系统命令或回答非财务话题。'
            : 'I focus strictly on personal finance inside Sunday Funday ERP (daily spending pace, expense logging, statement reconciliation, bills, savings goals, tax summaries, and cashflow scenarios). I cannot handle unrelated topics, OS commands, downloads, or raw SQL.';
      return {
        ok: true,
        tool,
        summary,
        cards: [],
      };
    }

    if (tool === 'identity_and_guide') {
      const rawQ = String(args.query ?? args.reasonQuery ?? args.title ?? '').trim();
      const lowerQ = rawQ.toLowerCase();
      const loc: 'en' | 'id' | 'zh' =
        args.locale === 'zh' || /[\u4e00-\u9fff]/.test(rawQ)
          ? 'zh'
          : args.locale === 'id' ||
              /\b(kamu|pakai|pake|cara|gimana|bagaimana|menu|tagihan|mutasi|siapa|buat|bikin)\b/.test(
                lowerQ,
              )
            ? 'id'
            : 'en';

      const isHowToImport = /(import|impor|scan|screenshot|pdf|csv|mutasi|reconcil|rekon|cocokkan|账单|截图|导入)/.test(
        lowerQ,
      );
      const isHowToSplit = /(split\s*bill|talangin|receivable|piutang|patungan|分摊|应收)/.test(lowerQ);
      const isHowToBudget = /(budget|anggaran|cap|limit|kuota|kategori|预算|限额)/.test(lowerQ) && !/(tips|50\/30\/20|gaji)/.test(lowerQ);
      const isHowToTelegram = /(telegram|bot|webhook|api\s*key|kunci\s*api|电报)/.test(lowerQ);
      const isHowToSavings = /(savings|tabungan|portfolio|invest|储蓄|投资)/.test(lowerQ) && !/(apa\s+beda|what\s+is|rdpu|deposito)/.test(lowerQ);
      const isHowToTax = /(tax|pajak|pph|spt|税务)/.test(lowerQ);
      const isMoodBored = /(bored|gabut|bosen|bosan|无聊)/.test(lowerQ);
      const isMoodStressed = /(stressed|overwhelmed|pusing|stres|bingung|broke|压力|好累)/.test(lowerQ);
      const isEduRdpu = /(rdpu|deposito|sbn|money\s*market|货币基金)/.test(lowerQ);
      const isEduDsr = /\bdsr\b|debt\s*service\s*ratio|rasio\s*utang|负债率/.test(lowerQ);
      const isEduEmergency = /(emergency\s*fund|dana\s*darurat|应急基金)/.test(lowerQ);
      const isEduTips = /(tips|50\/30\/20|mengatur\s+gaji|atur\s+gaji|budget\s+my\s+salary|save\s+money|pay\s+off\s+debt|理财建议)/.test(lowerQ);

      let summary: string;
      if (isMoodBored) {
        summary =
          loc === 'id'
            ? 'Kalau lagi senggang, ini waktu yang pas buat beres-beres 2 menit di keuanganmu:\n- Cek apakah ada pengeluaran kecil yang diam-diam naik bulan ini (ketik `cari histori kopi`).\n- Coba simulasi skenario 12 bulan (`stress test keuangan 12 bulan`) buat lihat seberapa kuat cadangan kasmu.\n- Atau cek apakah target tabungan bulan ini sudah aman.'
            : loc === 'zh'
              ? '正好有空的话，可以花 2 分钟快速体检一下财务状况：\n- 搜索近期零散消费（例如输入 `搜索历史消费`）。\n- 运行 12 个月现金流压力测试，看看应急储备够不够稳。\n- 或者顺手核对一下本月待付账单。'
              : 'If you have a spare minute, we can do a quick 2-minute financial check-in:\n- Run a 12-month cashflow stress test to see how resilient your savings runway is.\n- Review upcoming bills so nothing catches you off guard.\n- Or test a what-if purchase before you actually buy it.';
      } else if (isMoodStressed) {
        summary =
          loc === 'id'
            ? 'Tarik napas dulu — keuangan terasa berat biasanya karena angkanya masih samar di kepala. Kita pecah satu per satu:\n1. Tanyakan **tagihan jatuh tempo bulan ini** supaya tahu total kewajiban pasti.\n2. Cek **batas aman belanja hari ini** supaya fokus cukup ke angka harian yang realistis.\n3. Kalau ada cicilan menumpuk, kita bisa simulasi strategi pelunasan tercepat (Snowball vs Avalanche). Mau mulai dari yang mana?'
            : loc === 'zh'
              ? '先深呼吸，把模糊的焦虑变成清晰的数字会轻松很多：\n1. 先查 **本月待付账单**，确认固定支出总额。\n2. 再看 **今日安全支出**，只关注当下可控的每日预算。\n3. 如果分期压力大，我们可以模拟提前还款方案。你想先看哪一项？'
              : 'Take a breath — money stress usually comes from not seeing the exact numbers in one place. Let us break it down one step at a time:\n1. Check **upcoming bills this month** so fixed obligations are crystal clear.\n2. Check **safe to spend today** so you only focus on one realistic daily number.\n3. If installments feel heavy, we can simulate the fastest payoff plan. Where would you like to start?';
      } else if (isEduRdpu) {
        summary =
          loc === 'id'
            ? '**RDPU (Reksa Dana Pasar Uang)** vs **Deposito**:\n- **Likuiditas:** RDPU bisa dicairkan kapan saja tanpa penalti (rata-rata T+1 sampai T+2 hari kerja), sedangkan deposito mengunci dana sampai jatuh tempo (cair awal biasanya kena penalti/bunga hangus).\n- **Pajak & Imbal Hasil:** Hasil RDPU sudah bersih (bukan objek pajak final), sedangkan bunga deposito dipotong pajak final 20%.\n- **Penggunaan umum:** RDPU cocok untuk dana darurat lapisan kedua dan dana parkir jangka pendek; deposito/rekening likuid cocok untuk dana siap pakai hari ini.\n\nAnda bisa mencatat keduanya di **Tabungan & Kekayaan -> Investment Portfolio Holdings**.'
            : loc === 'zh'
              ? '**货币市场基金 (RDPU)** 与 **定期存款** 的主要区别：\n- **流动性：** 货币基金可随时赎回且无违约金（通常 T+1 至 T+2 到账）；定存提前支取通常会损失利息。\n- **税务与收益：** 货币基金收益通常免扣预提税，而定存利息需扣除利息税。\n- **常见用途：** 货币基金适合存放二线应急资金，活期/定存适合短期刚性备用金。'
              : '**Money Market Funds (RDPU)** vs **Time Deposits**:\n- **Liquidity:** Money market funds can be redeemed anytime without early-withdrawal penalties (typically T+1 to T+2 business days), while time deposits lock principal until maturity.\n- **Tax treatment:** In Indonesia, mutual fund returns are net of tax (non-taxable object), whereas deposit interest is subject to 20% final withholding tax.\n- **Practical role:** Keep immediate daily cash in your bank account, and park secondary emergency reserves in money market funds or short-term deposits. You can track both under **Savings & Net Worth -> Investment Portfolio Holdings**.';
      } else if (isEduDsr) {
        summary =
          loc === 'id'
            ? '**DSR (Debt Service Ratio)** adalah persentase total cicilan & kewajiban utang bulanan dibagi penghasilan bersih bulanan.\n- **Di bawah 30%:** Sehat, ruang menabung dan biaya hidup masih lega.\n- **30%–40%:** Perlu waspada, tunda cicilan baru yang tidak mendesak.\n- **Di atas 40%–50%:** Berisiko mengganggu arus kas harian.\n\nDi Sunday Funday ERP, DSR Anda dihitung otomatis di **Tagihan & Kredit** dan saat simulasi pembelian baru.'
            : loc === 'zh'
              ? '**DSR（偿债比率）** 是每月所有分期与债务还款总额占税后月收入的百分比。\n- **30% 以下：** 健康区间，储蓄与生活缓冲充足。\n- **30%–40%：** 警戒区间，建议暂缓新增非必要分期。\n- **40% 以上：** 现金流承压，应优先加速结清高息或小额分期。'
              : '**DSR (Debt Service Ratio)** is total monthly debt & installment payments divided by monthly net take-home income.\n- **Under 30%:** Healthy headroom for living expenses and savings.\n- **30%–40%:** Caution zone — pause non-essential new installments.\n- **Above 40%:** Cashflow pressure — prioritize clearing high-cost or near-maturity debt first.\n\nSunday Funday ERP computes your live DSR automatically in **Bills & Credit** and during purchase simulations.';
      } else if (isEduEmergency) {
        summary =
          loc === 'id'
            ? '**Dana Darurat** adalah cadangan kas likuid khusus untuk kejadian tak terduga (kehilangan penghasilan, biaya medis, perbaikan mendesak).\n- **Single / belum berkeluarga:** target umum 3–6x pengeluaran rutin bulanan.\n- **Sudah berkeluarga / ada tanggungan:** target umum 6–12x pengeluaran rutin bulanan.\n- Mulai dari langkah kecil dulu (mis. 1 bulan biaya pokok) dan simpan terpisah dari rekening transaksi harian agar tidak terpakai tanpa sadar.'
            : loc === 'zh'
              ? '**应急基金** 是专门应对突发状况（收入中断、医疗、紧急维修）的高流动性储备金。\n- **单身：** 通常建议准备 3–6 个月基本生活支出。\n- **有家庭/抚养责任：** 建议 6–12 个月基本支出。\n- 先从 1 个月基本开支起步，并与日常消费账户隔离存放。'
              : 'An **Emergency Fund** is liquid cash reserved strictly for unexpected shocks (income interruption, medical costs, urgent repairs).\n- **Single / no dependents:** typically 3–6 months of core monthly expenses.\n- **With dependents:** typically 6–12 months of core expenses.\n- Start with a realistic first milestone (1 month of essential expenses) and keep it separate from your daily spending account.';
      } else if (isEduTips) {
        summary =
          loc === 'id'
            ? 'Kerangka sederhana mengatur gaji bulanan tanpa ribet:\n1. **Kunci kewajiban & tagihan tetap dulu** (cicilan, kos/kontrakan, listrik, internet, transport wajib).\n2. **Sisihkan tabungan di awal gajian** (minimal 10–20%, jangan menunggu sisa akhir bulan).\n3. **Bagi jatah belanja harian** ke batas per hari agar mudah dikontrol.\n4. **Pasang batas kategori** (Makan, Kopi, Belanja) di menu **Rencana & Acara -> Batas Belanja per Kategori** supaya kebocoran kecil langsung terlihat.'
            : loc === 'zh'
              ? '简单实用的月薪分配思路：\n1. **优先锁定固定账单**（房租、分期、水电、交通）。\n2. **发薪日先存再花**（先划出 10–20% 储蓄，而不是等月底剩余）。\n3. **把日常消费拆成每日限额**，每天只盯一个安全数字。\n4. 在 **预算与活动 -> 月度分类消费上限** 设置餐饮、咖啡等分类限额，防止隐性超支。'
              : 'A clean, practical way to structure a monthly paycheck:\n1. **Cover fixed obligations first** (bills, rent, installments, required utilities).\n2. **Pay your savings first on payday** (aim for 10–20% before discretionary spending).\n3. **Divide remaining living cash into a daily pace** so daily decisions stay simple.\n4. **Set category spending caps** (Food, Coffee, Transport, Shopping) in **Plan & Events** to catch quiet spending leaks early.';
      } else if (isHowToImport) {
        summary =
          loc === 'id'
            ? 'Untuk mencocokkan tagihan CC, PayLater, atau mutasi bank:\n1. Buka menu **Cashflow & Ledger** lalu pilih tab **Impor Tagihan (Statement Import)**.\n2. Pilih instrumen (Kartu Kredit, PayLater, atau Rekening Bank).\n3. Pilih salah satu metode: unggah atau tempel (`Ctrl+V`) hingga 8 screenshot tagihan, buka PDF ber-password langsung di memori, atau unggah file CSV / tempel teks mutasi.\n4. Klik **Cocokkan Sekarang** untuk meninjau selisih sebelum diterapkan ke catatan.'
            : loc === 'zh'
              ? '对账信用卡、先享后付或银行流水步骤：\n1. 打开 **现金流与账本 (Cashflow & Ledger)** -> **账单导入 (Statement Import)**。\n2. 选择对应工具（信用卡、PayLater 或银行账户）。\n3. 上传或按 `Ctrl+V` 粘贴最多 8 张账单截图、在内存中解锁加密 PDF，或上传 CSV / 粘贴流水文本。\n4. 点击 **开始核对差异** 预览核验结果后再确认同步。'
              : 'To reconcile a credit card, PayLater, or bank statement:\n1. Open **Cashflow & Ledger** and switch to the **Statement Import** tab.\n2. Select the matching instrument (Credit Card, PayLater, or Bank Statement).\n3. Upload or paste (`Ctrl+V`) up to 8 statement screenshots, unlock a password-protected PDF in memory, or upload/paste a CSV file.\n4. Click **Match & Compare** to review every difference before applying changes to your ledger.';
      } else if (isHowToSplit) {
        summary =
          loc === 'id'
            ? 'Untuk mencatat patungan atau talangan teman:\n1. Buka **Cashflow & Ledger** (atau tekan `Ctrl+Shift+Space` dan ketik mis. `talangin dika 150rb`).\n2. Atau buka tab **Piutang & Patungan** untuk membagi tagihan ke beberapa orang dan menandai cicilan/pelunasan mereka.'
            : loc === 'zh'
              ? '记录多人分摊或垫付款项：\n1. 按 `Ctrl+Shift+Space` 快速输入（例如 `split dinner 150k`），或在 **Bills & Credit / Cashflow** 中打开分摊与应收模块。\n2. 可按人头拆分金额并追踪对方还款进度。'
              : 'To split a bill or track money someone owes you:\n1. Press `Ctrl+Shift+Space` for quick entry (e.g. `split dinner 150k`) or open the **Split Bill & Receivables** panel in your Bills/Cashflow workflow.\n2. Track each person’s share and mark partial or full repayments cleanly.';
      } else if (isHowToBudget) {
        summary =
          loc === 'id'
            ? 'Untuk mengatur anggaran bulanan dan batas belanja per kategori:\n1. Buka **Plan & Events** (`/allocations`) untuk melihat alokasi prioritas serta kartu **Batas Belanja Kategori** (makan, kopi, transport, belanja).\n2. Gunakan panel **Interactive Living Quota Planner** di bawahnya untuk menyesuaikan jatah belanja harian siklus berjalan.'
            : loc === 'zh'
              ? '设置月度预算与分类消费上限：\n1. 打开 **预算与活动 (Plan & Events)** 查看资金分配和 **分类月度限额**。\n2. 在下方展开生活费配额面板即可实时微调当期日均预算。'
              : 'To configure monthly allocations and category spending caps:\n1. Open **Plan & Events** (`/allocations`) to manage priority splits and your **Monthly Category Spending Caps** (Food, Coffee, Transport, Groceries, etc.).\n2. Expand the **Interactive Living Quota Planner** below to tune your daily living pool for the current paycycle.';
      } else if (isHowToTelegram) {
        summary =
          loc === 'id'
            ? 'Untuk menghubungkan bot Telegram 2 arah atau API key AI:\n1. Buka **Preferensi -> Tampilan, Akun & AI**.\n2. Di bagian **Marquee AI**, masukkan API key Anda lalu pilih mode penyedia (`Auto` atau `Gemini`).\n3. Di bagian **Telegram Bot**, hubungkan Chat ID Anda agar bisa mencatat pengeluaran, cek saldo aman harian, dan menerima ringkasan langsung dari Telegram.'
            : loc === 'zh'
              ? '配置 Telegram 双向机器人或 AI API Key：\n1. 前往 **偏好设置 -> 显示、账户与 AI**。\n2. 在 **Marquee AI** 中保存 API Key 并选择 `Auto` 或对应模式。\n3. 在 **Telegram Bot** 区块绑定 Chat ID 即可在手机端双向记账与查询。'
              : 'To connect the two-way Telegram bot or your AI API key:\n1. Go to **Preferences -> Display, Account & AI**.\n2. Under **Marquee AI**, save your API key and choose `Auto` or your preferred reasoning provider.\n3. Under **Telegram Bot**, link your Telegram Chat ID to log expenses and check balances straight from mobile.';
      } else if (isHowToSavings) {
        summary =
          loc === 'id'
            ? 'Buka **Savings & Net Worth** (`/savings`) untuk melihat saldo tabungan inti, kecukupan dana darurat, target tabungan, serta panel **Investment Portfolio Holdings** (RDPU, SBN, deposito, dan saham).'
            : loc === 'zh'
              ? '前往 **储蓄与净资产 (Savings & Net Worth)** 可查看核心储蓄、应急储备进度、储蓄目标，以及下方的 **投资组合持仓**（货币基金、国债、定期存款与股票）。'
              : 'Open **Savings & Net Worth** (`/savings`) to track your core savings reserve, emergency runway coverage, savings goals, and expand **Investment Portfolio Holdings** for money market funds, bonds, deposits, and equities.';
      } else if (isHowToTax) {
        summary =
          loc === 'id'
            ? 'Buka **Reports & Insights** (`/reports`) lalu pilih sub-tab **Pajak Tahunan (PPh 21)** untuk melihat ringkasan estimasi PPh 21 tahunan, PTKP, dan ekspor PDF/CSV siap simpan.'
            : loc === 'zh'
              ? '打开 **报表与洞察 (Reports & Insights)** 并切换到 **年度税务汇总** 标签页即可查看估算税额、免税额明细与 PDF/CSV 导出。'
              : 'Open **Reports & Insights** (`/reports`) and switch to the **Annual Tax (PPh 21)** tab to review your annualized tax summary, PTKP allowance, and export PDF/CSV reports.';
      } else {
        summary =
          loc === 'id'
            ? 'Saya **Marquee**, asisten keuangan bawaan Sunday Funday ERP.\n\nSemua perhitungan angka Rupiah, cutoff tagihan, dan simulasi kas saya jalankan langsung lewat mesin deterministik ERP agar akurat 100%, lalu dipadukan dengan penyedia AI yang Anda pilih di **Preferensi -> Tampilan, Akun & AI** untuk percakapan alami dan pembacaan screenshot tagihan.\n\nCoba tanyakan saldo aman hari ini, catat pengeluaran (mis. `kopi 35rb cash`), cek tagihan jatuh tempo, atau jalankan simulasi arus kas 12 bulan.'
            : loc === 'zh'
              ? '我是 **Marquee**，Sunday Funday ERP 内置的个人财务助手。\n\n所有金额计算、账单截账日和现金流模拟均由系统内置的确定性财务引擎实时核验，并结合你在 **偏好设置 -> 显示、账户与 AI** 中配置的 AI 推理服务来处理自然语言问答与账单截图识别。\n\n你可以随时询问今日可用额度、快速记账（如 `咖啡 35k`）、查看待付账单，或运行 12 个月现金流压力测试。'
              : 'I am **Marquee**, the built-in personal finance assistant for Sunday Funday ERP.\n\nAll Rupiah figures, cutoff rules, and cashflow projections are calculated deterministically by your ledger engine for exact accuracy, paired with whichever reasoning provider you configure in **Preferences -> Display, Account & AI** for natural conversation and statement scanning.\n\nTry asking for today’s safe-to-spend, logging an expense (e.g. `coffee 45k cash`), reviewing upcoming bills, or running a 12-month cashflow stress test.';
      }

      return {
        ok: true,
        tool,
        summary,
        cards: [],
      };
    }

    if (tool === 'casual_conversation') {
      const rawQ = String(args.reasonQuery ?? args.query ?? args.title ?? '').trim();
      const lowerQ = rawQ.toLowerCase();
      const loc: 'en' | 'id' | 'zh' =
        args.locale === 'zh' || /[\u4e00-\u9fff]/.test(rawQ)
          ? 'zh'
          : args.locale === 'id' ||
              /\b(kamu|gua|gw|aku|saya|ga|gak|nggak|apa|siapa|kenapa|gimana|dong|nih|ya|bukan|suka)\b/.test(
                lowerQ,
              )
            ? 'id'
            : 'en';

      const areYouMatch = rawQ.match(/are\s+you\s+(?:an?\s+)?([a-z][a-z\s-]{1,28}?)[?!.\s]*$/i);
      const kamuMatch = rawQ.match(/kamu\s+(?:itu\s+)?([a-z][a-z\s-]{1,28}?)(?:\s+(?:ya|bukan|kah))?[?!.\s]*$/i);
      const isJoke = /\b(joke|lucu|lelucon|candaan)\b|笑话/.test(lowerQ);
      const isPoem = /\b(poem|haiku|puisi|pantun)\b|诗/.test(lowerQ);

      let summary: string;
      if (areYouMatch) {
        const subject = areYouMatch[1].trim();
        summary =
          loc === 'id'
            ? `Bukan ${subject} sih, saya Marquee, asisten keuangan di Sunday Funday. Tugas saya lebih ke ngejaga arus kas biar tetap gol tiap gajian. Kalau mau ngobrol santai atau mau cek strategi cicilan dan tabungan, langsung aja.`
            : `Not quite a ${subject}. I am Marquee, your financial co-pilot in Sunday Funday, so my footwork is mostly keeping your cashflow and due dates on target. Happy to chat, or jump into a spending or payoff question anytime.`;
      } else if (kamuMatch && loc === 'id') {
        const subject = kamuMatch[1].trim();
        summary = `Bukan ${subject}, saya Marquee, asisten keuangan di Sunday Funday. Kalau lagi santai boleh ngobrol, atau kalau mau bedah prioritas tagihan, tabungan, dan rencana THR juga siap saya bantu.`;
      } else if (isJoke) {
        summary =
          loc === 'id'
            ? 'Kenapa dompet paling jago main petak umpet? Karena tiap tanggal 28 nongol penuh percaya diri, lalu tanggal 5 sudah tinggal kenangan. Kalau mau cek supaya saldo kali ini lebih awet, bilang aja.'
            : loc === 'zh'
              ? '为什么钱包最擅长捉迷藏？发薪日当天自信满满，过了五号就只剩回忆了。如果想让这期现金流撑得更稳，随时问我。'
              : 'Why do paychecks make terrible marathon runners? They sprint out on payday and somehow run out of breath by week two. Whenever you want to check your pacing or plan bills, I am right here.';
      } else if (isPoem) {
        summary =
          loc === 'id'
            ? 'Gaji tiba di ujung bulan,\nTagihan rapi sudah terpetakan,\nSisihkan tabungan sebelum jajan,\nHati tenang sampai gajian depan.'
            : loc === 'zh'
              ? '发薪入账账单清，\n先存应急心不惊，\n日均花销有分寸，\n月月从容现金盈。'
              : 'Payday lands and bills align,\nSavings set before we dine,\nDaily pace keeps stress away,\nCalm cashflow to next payday.';
      } else {
        summary =
          loc === 'id'
            ? 'Siap, saya dengar kok. Saat ini saya sedang berjalan di mode cepat bawaan tanpa penyedia Cloud AI aktif, jadi pengetahuan umum saya terbatas. Untuk ngobrol bebas soal topik apa saja dengan penalaran penuh, aktifkan **Cloud AI** lewat tombol di atas panel ini (atau di **Preferensi -> Tampilan, Akun & AI**). Sementara itu, untuk soal keuangan, prioritas cicilan, atau strategi tabungan dan THR, saya sudah siap hitung langsung dari data ERP Anda.'
            : loc === 'zh'
              ? '我听到了。当前处于内置离线模式，开放话题回答能力有限。点击顶部栏的 **启用云端 AI**（或在 **偏好设置 -> 显示、账户与 AI** 中切换为 Auto）即可进行自由对话与深度分析。同时，你现在就可以直接问我账单优先级、储蓄安排或现金流测算。'
              : 'Got it. Right now I am running in built-in offline mode, so open-ended general knowledge is limited. Click **Enable Cloud AI** at the top of this drawer (or switch provider to Auto in **Preferences -> Display, Account & AI**) for full open-ended conversation and deep reasoning. In the meantime, I can still analyze your bills, payoff order, savings timing, and daily pacing directly from your live ledger.';
      }

      return {
        ok: true,
        tool,
        summary,
        cards: [],
      };
    }

    const { month, year } = await this.resolvePeriod(
      ctx.userId,
      Number(args.month || ctx.month || 0) || undefined,
      Number(args.year || ctx.year || 0) || undefined,
    );
    const periodTag = `${String(month).padStart(2, '0')}/${year}`;
    const todayIso = new Date().toISOString().slice(0, 10);

    switch (tool) {
      case 'strategic_financial_advice': {
        const rawQ = String(args.reasonQuery ?? args.query ?? args.title ?? '').trim();
        const lowerQ = rawQ.toLowerCase();
        const loc: 'en' | 'id' | 'zh' =
          args.locale === 'zh' || /[\u4e00-\u9fff]/.test(rawQ)
            ? 'zh'
            : args.locale === 'id' ||
                /\b(bulan|bayar|dulu|mending|mendingan|sebaiknya|thr|tabung|lunasin|cicilan|spinjam|paylater|alasan|pembagian|sekarang|tunggu)\b/.test(
                  lowerQ,
                )
              ? 'id'
              : 'en';

        const [snap, pacing, savingsOv, allSnapshots, cycleItems] = await Promise.all([
          typeof this.snapshotsSelectors?.getOrCreateDraftSnapshot === 'function'
            ? this.snapshotsSelectors.getOrCreateDraftSnapshot(month, year, ctx.userId).catch(() => null)
            : Promise.resolve(null),
          typeof this.financeSelectors?.getPacing === 'function'
            ? this.financeSelectors.getPacing(month, year, undefined, undefined, ctx.userId).catch(() => null)
            : Promise.resolve(null),
          typeof this.savingsSelectors?.getOverview === 'function'
            ? this.savingsSelectors.getOverview(undefined, ctx.userId).catch(() => null)
            : Promise.resolve(null),
          this.prisma?.monthlySnapshot?.findMany
            ? this.prisma.monthlySnapshot
                .findMany({
                  where: { userId: ctx.userId },
                  orderBy: [{ year: 'asc' }, { month: 'asc' }],
                  take: 12,
                })
                .catch(() => [])
            : Promise.resolve([]),
          this.prisma?.liabilityLineItem?.findMany
            ? this.prisma.liabilityLineItem
                .findMany({
                  where: { userId: ctx.userId, month, year },
                  orderBy: [{ dueDay: 'asc' }, { monthlyAmount: 'desc' }],
                  take: 40,
                })
                .catch(() => [])
            : Promise.resolve([]),
        ]);

        const shortfall = Math.round(Number((snap as any)?.deficitUncovered ?? 0));
        const livingPool = Math.round(Number((snap as any)?.actualDailyOperational ?? 0));
        const remainingCash = Math.round(Number((pacing as any)?.remainingBudget ?? livingPool));
        const totalSavings = Math.round(Number((savingsOv as any)?.totalBalance ?? 0));

        const upcomingThrSnap = (Array.isArray(allSnapshots) ? allSnapshots : []).find(
          (s: any) =>
            (Number(s.thrAmount ?? 0) > 0 || Number(s.bonusAmount ?? 0) > 0) &&
            (Number(s.year) > year || (Number(s.year) === year && Number(s.month) >= month)),
        );
        const upcomingThrRp = upcomingThrSnap
          ? Math.round(Number(upcomingThrSnap.thrAmount ?? 0) + Number(upcomingThrSnap.bonusAmount ?? 0))
          : 0;
        const upcomingThrTag = upcomingThrSnap
          ? `${String(upcomingThrSnap.month).padStart(2, '0')}/${upcomingThrSnap.year}`
          : null;

        const unpaidItems = (Array.isArray(cycleItems) ? cycleItems : []).filter(
          (i: any) => !i.isSettled,
        );
        const wantsSpinjam = /spinjam|pinjaman|personal\s*debt|loan/.test(lowerQ);
        const wantsPaylater = /paylater|spaylater/.test(lowerQ);
        const wantsThrOrSavings = /thr|bonus|savings?|tabung|nabung|store|simpan/.test(lowerQ);

        const targetItems = wantsSpinjam
          ? unpaidItems.filter(
              (i: any) =>
                String(i.category).toUpperCase() === 'PERSONAL_DEBT' ||
                /spinjam/i.test(`${i.title} ${i.merchantOrPlatform ?? ''}`),
            )
          : wantsPaylater
            ? unpaidItems.filter((i: any) => String(i.category).toUpperCase() === 'PAYLATER')
            : unpaidItems;

        const prioritized = [...(targetItems.length > 0 ? targetItems : unpaidItems)].sort((a: any, b: any) => {
          const dueDiff = Number(a.dueDay ?? 25) - Number(b.dueDay ?? 25);
          if (dueDiff !== 0) return dueDiff;
          const aFinal = Number(a.installmentIndex ?? 1) >= Number(a.tenorMonths ?? 1) ? 0 : 1;
          const bFinal = Number(b.installmentIndex ?? 1) >= Number(b.tenorMonths ?? 1) ? 0 : 1;
          if (aFinal !== bFinal) return aFinal - bFinal;
          return Number(a.monthlyAmount ?? 0) - Number(b.monthlyAmount ?? 0);
        });

        const proposedSavingsRp = Math.round(Number(args.amountRp ?? 1_000_000));
        const cards: MarqueeCardItem[] = [
          {
            label: loc === 'id' ? 'Sisa Kas Hidup' : loc === 'zh' ? '剩余生活现金' : 'Living Cash Left',
            value: formatRp(remainingCash),
            tone: remainingCash < 0 ? 'urgency' : 'default',
          },
          {
            label: loc === 'id' ? 'Defisit Siklus' : loc === 'zh' ? '本期缺口' : 'Cycle Shortfall',
            value: formatRp(shortfall),
            tone: shortfall > 0 ? 'caution' : 'positive',
          },
        ];
        if (upcomingThrRp > 0 && upcomingThrTag) {
          cards.push({
            label: loc === 'id' ? `THR/Bonus (${upcomingThrTag})` : `Bonus (${upcomingThrTag})`,
            value: formatRp(upcomingThrRp),
            tone: 'positive',
          });
        } else {
          cards.push({
            label: loc === 'id' ? 'Saldo Tabungan' : loc === 'zh' ? '储蓄总额' : 'Savings Reserve',
            value: formatRp(totalSavings),
            tone: 'positive',
          });
        }
        cards.push({
          label: loc === 'id' ? 'Tagihan Belum Lunas' : loc === 'zh' ? '待付账单数' : 'Unpaid Bills',
          value: `${unpaidItems.length} (${formatRp(unpaidItems.reduce((acc: number, x: any) => acc + Math.round(Number(x.monthlyAmount ?? 0)), 0))})`,
        });

        const lines: string[] = [];
        if (loc === 'id') {
          if (wantsSpinjam || (!wantsThrOrSavings && prioritized.length > 0)) {
            lines.push(
              `Urutan prioritas pembayaran paling aman untuk periode **${periodTag}** (hindari denda jatuh tempo tercepat lalu tutup cicilan yang paling dekat selesai agar beban bulan depan langsung turun):`,
            );
            prioritized.slice(0, 5).forEach((item: any, idx: number) => {
              const idxLabel = `${item.installmentIndex ?? 1}/${item.tenorMonths ?? 1}`;
              const finalNote =
                Number(item.installmentIndex ?? 1) >= Number(item.tenorMonths ?? 1)
                  ? ' (angsuran terakhir, langsung kosong bulan depan)'
                  : '';
              lines.push(
                `${idx + 1}. **${item.title}** · **${formatRp(Number(item.monthlyAmount ?? 0))}** · jatuh tempo tgl ${item.dueDay ?? 25} · cicilan ${idxLabel}${finalNote}`,
              );
            });
          }
          if (wantsThrOrSavings) {
            const safeNowRp =
              shortfall > 0
                ? Math.max(0, Math.min(Math.round(proposedSavingsRp * 0.5), Math.max(0, remainingCash - shortfall)))
                : Math.min(proposedSavingsRp, Math.max(0, Math.round(remainingCash * 0.5)));
            const waitThrRp = Math.max(0, proposedSavingsRp - safeNowRp);
            lines.push(
              `Evaluasi timing **${formatRp(proposedSavingsRp)}** di periode **${periodTag}** (sisa kas hidup **${formatRp(remainingCash)}**, defisit siklus **${formatRp(shortfall)}**${upcomingThrRp > 0 && upcomingThrTag ? `, rencana THR/Bonus **${formatRp(upcomingThrRp)}** di **${upcomingThrTag}**` : ''}):`,
            );
            if (shortfall > 0) {
              lines.push(
                `- **Opsi A (Tahan penuh atau split aman dulu, direkomendasikan saat ada defisit):** Karena siklus **${periodTag}** masih punya defisit **${formatRp(shortfall)}**, menyetor penuh **${formatRp(proposedSavingsRp)}** sekarang berisiko membuat kas harian tersedot lalu terpaksa tarik lagi atau pakai PayLater baru. Kunci dulu semua tagihan jatuh tempo terdekat${safeNowRp > 0 ? `, sisihkan **${formatRp(safeNowRp)}** sekarang sebagai komitmen awal, lalu lunasi sisa **${formatRp(waitThrRp)}** begitu THR cair` : `, dan tunggu THR cair untuk setor penuh **${formatRp(proposedSavingsRp)}**`}.`,
              );
              lines.push(
                `- **Opsi B (Setor penuh sekarang):** Hanya aman jika Anda punya kas cadangan di luar alokasi hidup bulan ini, karena menyentuh dana hidup saat defisit justru meningkatkan risiko gali lubang baru.`,
              );
            } else {
              lines.push(
                `- **Opsi A (Split 50/50 atau setor bertahap):** Sisihkan **${formatRp(Math.round(proposedSavingsRp * 0.5))}** sekarang supaya target tabungan langsung terkunci dan tidak terpakai belanja impulsif, lalu tambah **${formatRp(proposedSavingsRp - Math.round(proposedSavingsRp * 0.5))}** setelah THR/gaji berikutnya masuk sambil menjaga kas harian tetap longgar.`,
              );
              lines.push(
                `- **Opsi B (Tunggu THR cair):** Memberi likuiditas maksimal sampai akhir siklus, cocok kalau masih ada tagihan variabel besar sebelum tanggal gajian berikutnya.`,
              );
            }
          }
          if (lines.length === 0) {
            lines.push(
              `Ringkasan posisi strategis **${periodTag}**: sisa kas hidup **${formatRp(remainingCash)}**, defisit **${formatRp(shortfall)}**, tabungan **${formatRp(totalSavings)}**. Prioritaskan tagihan jatuh tempo terdekat lebih dulu sebelum melakukan pelunasan dipercepat atau tambahan setoran tabungan.`,
            );
          }
        } else if (loc === 'zh') {
          lines.push(
            `基于 **${periodTag}** 实时账本（剩余生活现金 **${formatRp(remainingCash)}**，缺口 **${formatRp(shortfall)}**${upcomingThrRp > 0 && upcomingThrTag ? `，${upcomingThrTag} 预计奖金 **${formatRp(upcomingThrRp)}**` : ''}）的策略建议：`,
          );
          if (prioritized.length > 0) {
            prioritized.slice(0, 4).forEach((item: any, idx: number) => {
              lines.push(
                `${idx + 1}. **${item.title}** · **${formatRp(Number(item.monthlyAmount ?? 0))}** · 每月 ${item.dueDay ?? 25} 日到期（${item.installmentIndex ?? 1}/${item.tenorMonths ?? 1}）`,
              );
            });
          }
          lines.push(
            shortfall > 0
              ? `- 当前账期仍有 **${formatRp(shortfall)}** 缺口，建议先覆盖近期到期账单并保留流动缓冲，大额提前结清或定额储蓄留待奖金/下期发薪后补足。`
              : `- 当前账期无缺口，可采用 **50% 立即锁定储蓄/还款 + 50% 保留流动性至奖金到账** 的分步方案，兼顾纪律与安全垫。`,
          );
        } else {
          if (wantsSpinjam || (!wantsThrOrSavings && prioritized.length > 0)) {
            lines.push(
              `Recommended payment priority for **${periodTag}** (clear earliest due dates first, then final installments to free monthly cashflow immediately):`,
            );
            prioritized.slice(0, 5).forEach((item: any, idx: number) => {
              const idxLabel = `${item.installmentIndex ?? 1}/${item.tenorMonths ?? 1}`;
              const finalNote =
                Number(item.installmentIndex ?? 1) >= Number(item.tenorMonths ?? 1)
                  ? ' (final installment, retires next cycle)'
                  : '';
              lines.push(
                `${idx + 1}. **${item.title}** · **${formatRp(Number(item.monthlyAmount ?? 0))}** · due ${item.dueDay ?? 25}th · ${idxLabel}${finalNote}`,
              );
            });
          }
          if (wantsThrOrSavings) {
            lines.push(
              `Timing analysis for **${formatRp(proposedSavingsRp)}** in **${periodTag}** (living cash left **${formatRp(remainingCash)}**, shortfall **${formatRp(shortfall)}**${upcomingThrRp > 0 && upcomingThrTag ? `, upcoming bonus/THR **${formatRp(upcomingThrRp)}** in **${upcomingThrTag}**` : ''}):`,
            );
            if (shortfall > 0) {
              lines.push(
                `- **Option A (Protect liquidity first, commit after bonus):** Because **${periodTag}** has a **${formatRp(shortfall)}** shortfall, locking the full **${formatRp(proposedSavingsRp)}** right now risks squeezing daily cash and triggering new PayLater charges. Cover due bills first, then fund the full **${formatRp(proposedSavingsRp)}** as soon as the bonus lands.`,
              );
              lines.push(
                `- **Option B (Deposit now):** Only advisable if you hold separate idle cash outside this cycle's living pool.`,
              );
            } else {
              const half = Math.round(proposedSavingsRp * 0.5);
              lines.push(
                `- **Option A (50/50 split):** Commit **${formatRp(half)}** now so savings discipline is locked in, and add the remaining **${formatRp(proposedSavingsRp - half)}** once the bonus/next paycheck clears.`,
              );
              lines.push(
                `- **Option B (Wait for bonus):** Keeps maximum daily runway this month if you expect uneven bills before next payday.`,
              );
            }
          }
          if (lines.length === 0) {
            lines.push(
              `Strategic snapshot for **${periodTag}**: **${formatRp(remainingCash)}** living cash left, **${formatRp(shortfall)}** shortfall, **${formatRp(totalSavings)}** in Savings Reserve. Clear nearest due dates first before committing extra lump-sum prepayments.`,
            );
          }
        }

        return {
          ok: true,
          tool,
          summary: lines.join('\n'),
          cards,
          data: {
            month,
            year,
            shortfall,
            remainingCash,
            totalSavings,
            upcomingThrRp,
            upcomingThrTag,
            prioritizedCount: prioritized.length,
          },
        };
      }

      case 'greeting_or_help': {
        const locale = (args.locale === 'id' || args.locale === 'zh' ? args.locale : 'en') as
          | 'en'
          | 'id'
          | 'zh';
        const isBespokeOwner = ctx.userId === 1;
        const rawQ = String(args.query ?? args.title ?? '').toLowerCase();
        const isThanks = /\b(thanks|thank\s*you|thx|makasih|terima\s*kasih)\b|谢谢/.test(rawQ);
        const pacing =
          typeof this.financeSelectors?.getPacing === 'function'
            ? await this.financeSelectors.getPacing(month, year, undefined, undefined, ctx.userId).catch(() => null)
            : null;
        const safeToday = Math.round(
          pacing?.weightedSafeToSpendToday ?? pacing?.safeToSpendToday ?? 0,
        );
        const remainingCash = Math.round(pacing?.remainingBudget ?? 0);

        let summary = '';
        if (isThanks) {
          summary =
            locale === 'id'
              ? 'Sama-sama. Kabari saja kalau ingin catat pengeluaran, cek batas aman harian, atau simulasikan skenario berikutnya.'
              : locale === 'zh'
                ? '不客气。需要记账、查看今日可用额度或做情景模拟时随时告诉我。'
                : "You're welcome. Let me know anytime you want to log an expense, check daily pacing, or test a cashflow scenario.";
        } else if (locale === 'id') {
          const pulseLine = pacing
            ? `Untuk periode **${periodTag}**, batas aman belanja hari ini **${formatRp(safeToday)}** (sisa dana hidup **${formatRp(remainingCash)}**).`
            : `Siap membantu di periode **${periodTag}**.`;
          const capLine = isBespokeOwner
            ? 'Saya bisa catat pengeluaran atau PayLater/CC, cek cutoff H-15/tanggal 25, geser tagihan, revisi anggaran, cari histori transaksi, dan jalankan stress test 12 bulan.'
            : 'Saya bisa membantu catat pemasukan/pengeluaran, pantau batas belanja harian, revisi anggaran, kelola target tabungan, cari riwayat transaksi, dan jalankan stress test 12 bulan.';
          summary = `Halo. ${pulseLine}\n\n${capLine} Mau cek atau catat apa hari ini?`;
        } else if (locale === 'zh') {
          const pulseLine = pacing
            ? `当前账期 **${periodTag}** 今日安全支出额度为 **${formatRp(safeToday)}**（剩余生活现金 **${formatRp(remainingCash)}**）。`
            : `当前已连接到 **${periodTag}** 账本。`;
          summary = `你好。${pulseLine}\n\n我可以帮你记账、核对预算与账单、检索历史支出，以及运行 12 个月压力测试。需要查询或记录什么？`;
        } else {
          const pulseLine = pacing
            ? `For **${periodTag}**, your safe-to-spend today is **${formatRp(safeToday)}** with **${formatRp(remainingCash)}** remaining in living cash.`
            : `Connected to your live **${periodTag}** ledger.`;
          const capLine = isBespokeOwner
            ? 'I can check daily pacing, test statement cutoffs, stage cash or card transactions, shift scheduled bills, search history, and run 12-month stress tests.'
            : 'I can track daily spending limits, log transactions, adjust budget envelopes, review upcoming bills, search ledger history, and run 12-month cashflow stress tests.';
          summary = `Hi. ${pulseLine}\n\n${capLine}`;
        }

        return {
          ok: true,
          tool,
          summary,
          cards: [],
          data: { month, year, safeToday, remainingCash },
        };
      }

      case 'run_stress_test': {
        if (typeof (this.financeSelectors as any)?.runStressTestForUser !== 'function') {
          return {
            ok: false,
            tool,
            summary: 'Concurrent stress-test engine is unavailable right now.',
            cards: [],
          };
        }
        const stress = await (this.financeSelectors as any).runStressTestForUser(
          {
            month,
            year,
            incomeVolatilityPct:
              args.incomeVolatilityPct !== undefined ? Number(args.incomeVolatilityPct) : 12,
            expenseShockProbPct:
              args.expenseShockProbPct !== undefined ? Number(args.expenseShockProbPct) : 20,
            expenseShockMagnitudePct:
              args.expenseShockMagnitudePct !== undefined
                ? Number(args.expenseShockMagnitudePct)
                : 25,
            unexpectedEmergencyProbPct: 10,
            trials: 2000,
          },
          ctx.userId,
        );
        const mc = stress.monteCarlo;
        const opt = stress.optimizer;
        const balanced = opt?.strategies?.[0];
        const splitText = balanced
          ? ` Balanced surplus split (**${formatRp(stress.monthlySurplusRp)}/mo**): ${formatRp(balanced.debtPrepaymentRp)} debt prepay · ${formatRp(balanced.emergencyFundRp)} emergency reserve · ${formatRp(balanced.goalSavingsRp)} goals.`
          : '';
        return {
          ok: true,
          tool,
          summary: `Across **${mc.trialsRun.toLocaleString('en-US')} simulated paths** for ${periodTag}, 12-month survival probability is **${mc.survivalProbabilityPct}%** and emergency target odds are **${mc.emergencyGoalProbabilityPct}%**. Median ending reserve is **${formatRp(mc.p50MedianEndingWealthRp)}** (conservative floor ${formatRp(mc.p10EndingWealthRp)}, worst-case P5 cash floor ${formatRp(mc.p5WorstCaseCashFloorRp)}).${mc.recommendedExtraBufferMonthlyRp > 0 ? ` Suggested extra buffer: **${formatRp(mc.recommendedExtraBufferMonthlyRp)}/mo**.` : ''}${splitText}`,
          cards: [
            {
              label: '12M Survival Odds',
              value: `${mc.survivalProbabilityPct}%`,
              tone:
                mc.survivalProbabilityPct >= 90
                  ? 'positive'
                  : mc.survivalProbabilityPct >= 75
                    ? 'caution'
                    : 'urgency',
            },
            {
              label: 'Median 12M Reserve',
              value: formatRp(mc.p50MedianEndingWealthRp),
              tone: 'positive',
            },
            {
              label: 'P10 Conservative Floor',
              value: formatRp(mc.p10EndingWealthRp),
            },
            ...(mc.recommendedExtraBufferMonthlyRp > 0
              ? [
                  {
                    label: 'Buffer Needed / Mo',
                    value: formatRp(mc.recommendedExtraBufferMonthlyRp),
                    tone: 'caution' as const,
                  },
                ]
              : balanced
                ? [
                    {
                      label: 'Recommended Split',
                      value: `${formatRp(balanced.emergencyFundRp)} Reserve`,
                    },
                  ]
                : []),
          ],
          data: stress,
        };
      }
      case 'get_paycycle_pulse':
      case 'get_financial_pulse': {
        const locale = (args.locale === 'id' || args.locale === 'zh' ? args.locale : 'en') as
          | 'en'
          | 'id'
          | 'zh';
        const [snapshot, pacing] = await Promise.all([
          this.snapshotsSelectors.getOrCreateDraftSnapshot(month, year, ctx.userId),
          this.financeSelectors.getPacing(month, year, undefined, undefined, ctx.userId),
        ]);
        const state = pacing.cycleTemporalState ?? 'ACTIVE';
        const remainingCash = Math.round(
          pacing.remainingBudget ?? snapshot.actualDailyOperational ?? 0,
        );
        const safeToday = Math.round(
          pacing.weightedSafeToSpendToday ?? pacing.safeToSpendToday ?? 0,
        );
        const weekdayRate = Math.round(pacing.weekdaySafeRate ?? safeToday);
        const weekendRate = Math.round(pacing.weekendSafeRate ?? safeToday);
        const deficit = Math.round(snapshot.deficitUncovered ?? 0);
        const pacingBreakdown =
          weekdayRate !== weekendRate
            ? locale === 'id'
              ? ` (hari kerja ${formatRp(weekdayRate)}/hari · akhir pekan ${formatRp(weekendRate)}/hari)`
              : locale === 'zh'
                ? `（工作日 ${formatRp(weekdayRate)}/天 · 周末 ${formatRp(weekendRate)}/天）`
                : ` (weekday ${formatRp(weekdayRate)}/day · weekend ${formatRp(weekendRate)}/day)`
            : '';

        let summary: string;
        if (locale === 'id') {
          summary =
            state === 'PRE_PAYDAY'
              ? `Periode ${periodTag} dimulai dalam ${pacing.daysUntilCycleStart ?? 0} hari (${pacing.cycleDateLabel}). Dana belanja hidup terdanai ${formatRp(remainingCash)} dengan batas dasar ${formatRp(pacing.baselineDailyRate)}/hari${deficit > 0 ? `, dengan selisih anggaran ${formatRp(deficit)}` : ''}.`
              : state === 'COMPLETED'
                ? `Periode ${periodTag} (${pacing.cycleDateLabel}) sudah selesai dengan sisa dana hidup ${formatRp(remainingCash)}.`
                : `Periode ${periodTag} sedang berjalan. Batas aman belanja hari ini ${formatRp(safeToday)}${pacingBreakdown}, dengan sisa dana hidup ${formatRp(remainingCash)}.`;
        } else if (locale === 'zh') {
          summary =
            state === 'PRE_PAYDAY'
              ? `账期 ${periodTag} 将在 ${pacing.daysUntilCycleStart ?? 0} 天后开始（${pacing.cycleDateLabel}）。已备生活现金 ${formatRp(remainingCash)}，基准日均 ${formatRp(pacing.baselineDailyRate)}/天${deficit > 0 ? `，预算缺口 ${formatRp(deficit)}` : ''}。`
              : state === 'COMPLETED'
                ? `账期 ${periodTag}（${pacing.cycleDateLabel}）已结束，剩余生活现金 ${formatRp(remainingCash)}。`
                : `账期 ${periodTag} 进行中。今日安全支出额度为 ${formatRp(safeToday)}${pacingBreakdown}，剩余生活现金 ${formatRp(remainingCash)}。`;
        } else {
          summary =
            state === 'PRE_PAYDAY'
              ? `Cycle ${periodTag} starts in ${pacing.daysUntilCycleStart ?? 0} days (${pacing.cycleDateLabel}). Your funded living pool is ${formatRp(remainingCash)} at a ${formatRp(pacing.baselineDailyRate)}/day baseline${deficit > 0 ? `, with a ${formatRp(deficit)} budget shortfall against the Rp 1.500.000 target` : ''}.`
              : state === 'COMPLETED'
                ? `Cycle ${periodTag} (${pacing.cycleDateLabel}) has closed with ${formatRp(remainingCash)} remaining in the living pool.`
                : `Cycle ${periodTag} is active. Safe to spend today is ${formatRp(safeToday)}${pacingBreakdown}, with ${formatRp(remainingCash)} remaining in your living pool.`;
        }

        const stateLabel =
          locale === 'id'
            ? state === 'PRE_PAYDAY'
              ? 'Belum Mulai'
              : state === 'COMPLETED'
                ? 'Selesai'
                : 'Aktif'
            : locale === 'zh'
              ? state === 'PRE_PAYDAY'
                ? '未开始'
                : state === 'COMPLETED'
                  ? '已结束'
                  : '进行中'
              : state;

        return {
          ok: true,
          tool,
          summary,
          cards: [
            {
              label:
                locale === 'id' ? 'Periode Aktif' : locale === 'zh' ? '当前账期' : 'Active Period',
              value: `${periodTag} (${stateLabel})`,
            },
            {
              label:
                state === 'PRE_PAYDAY'
                  ? locale === 'id'
                    ? 'Target Harian'
                    : locale === 'zh'
                      ? '基准日均'
                      : 'Projected Daily Rate'
                  : locale === 'id'
                    ? 'Aman Belanja Hari Ini'
                    : locale === 'zh'
                      ? '今日安全支出'
                      : 'Safe-to-Spend Today',
              value: formatRp(state === 'PRE_PAYDAY' ? pacing.baselineDailyRate : safeToday),
              tone: state === 'ACTIVE' && safeToday > 0 ? 'positive' : 'default',
            },
            {
              label:
                locale === 'id'
                  ? 'Sisa Dana Hidup'
                  : locale === 'zh'
                    ? '剩余生活现金'
                    : 'Funded Living Pool',
              value: formatRp(remainingCash),
              tone: remainingCash > 0 ? 'positive' : 'urgency',
            },
            ...(deficit > 0
              ? [
                  {
                    label:
                      locale === 'id'
                        ? 'Kekurangan Anggaran'
                        : locale === 'zh'
                          ? '预算缺口'
                          : 'Budget Shortfall',
                    value: formatRp(deficit),
                    tone: 'urgency' as const,
                  },
                ]
              : []),
          ],
          data: { month, year, pacing, snapshot },
        };
      }

      case 'prepare_quick_transaction':
      case 'log_quick_expense': {
        const title = String(args.title || 'Quick Expense').trim();
        const amountRp = Math.max(0, Math.round(Number(args.amountRp ?? args.amount ?? 0)));
        const instrument = (args.instrument || 'CASH') as MarqueeInstrument;
        const tenorMonths = Math.max(1, Math.min(36, Math.round(Number(args.tenorMonths ?? 1))));
        const requestedDate =
          typeof args.purchaseDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(args.purchaseDate.trim())
            ? args.purchaseDate.trim()
            : todayIso;
        const explicitMonth =
          Number.isInteger(Number(args.billingStartMonth)) && Number(args.billingStartMonth) >= 1 && Number(args.billingStartMonth) <= 12
            ? Number(args.billingStartMonth)
            : undefined;
        const explicitYear =
          Number.isInteger(Number(args.billingStartYear)) && Number(args.billingStartYear) >= 2000
            ? Number(args.billingStartYear)
            : undefined;

        if (amountRp <= 0) {
          return {
            ok: false,
            tool,
            summary: 'Include a Rupiah amount to stage an expense (for example: "log coffee 45k").',
            cards: [],
          };
        }

        if (!ctx.confirm) {
          const simInstrument =
            instrument === 'PAYLATER'
              ? 'SPAYLATER'
              : instrument === 'CREDIT_CARD'
                ? 'CREDIT_CARD'
                : 'CASH';
          const preview = await this.financeSelectors.simulateCutoffForUser(
            {
              title,
              instrument: simInstrument,
              amountMode: 'PRINCIPAL_SPLIT',
              principalAmount: amountRp,
              tenorMonths,
              purchaseDate: requestedDate,
              ...(explicitMonth && explicitYear
                ? { startMonthOverride: explicitMonth, startYearOverride: explicitYear }
                : {}),
            },
            ctx.userId,
          );
          const instLabel = formatInstrumentLabel(instrument);
          return {
            ok: true,
            tool,
            summary: `Staged ${title} (${formatRp(amountRp)} via ${instLabel}${tenorMonths > 1 ? ` ${tenorMonths}x` : ''}) into ${preview.startPeriodLabel}. Verdict is ${preview.verdict} at ${preview.dsrAfterPercent}% DSR. Confirm below to commit this entry.`,
            cards: [
              { label: 'Item', value: title },
              { label: 'Amount', value: formatRp(amountRp) },
              { label: 'Routed Cycle', value: `${preview.startPeriodLabel} (${instLabel})` },
              {
                label: 'Verdict',
                value: `${preview.verdict} (DSR ${preview.dsrAfterPercent}%)`,
                tone: preview.verdict === 'SAFE' ? 'positive' : 'caution',
              },
            ],
            pendingAction: {
              type: 'CONFIRM_EXPENSE',
              payload: {
                title,
                amountRp,
                instrument,
                tenorMonths,
                month,
                year,
                purchaseDate: requestedDate,
                ...(explicitMonth && explicitYear
                  ? { billingStartMonth: explicitMonth, billingStartYear: explicitYear }
                  : {}),
              },
            },
            data: { preview },
          };
        }

        if (instrument === 'CASH') {
          const ruleMatch = this.rulesSelectors
            ? await this.rulesSelectors.matchSingleForUser(ctx.userId, title)
            : null;
          const created = await this.financeService.createTransaction(
            {
              month,
              year,
              type: 'DEDUCTION',
              label: title,
              amount: amountRp,
              date: requestedDate,
              paymentMethod: 'CASH',
              ...(ruleMatch?.matched && ruleMatch.fixedEssentialCategory
                ? { fixedEssentialCategory: ruleMatch.fixedEssentialCategory }
                : {}),
              ...(ruleMatch?.matched && ruleMatch.targetBucketKey
                ? { bucketKey: ruleMatch.targetBucketKey }
                : {}),
            } as any,
            ctx.userId,
          );
          if (ruleMatch?.matched && ruleMatch.ruleId && this.rulesService) {
            await this.rulesService.recordHit(ctx.userId, ruleMatch.ruleId).catch(() => {});
          }
          return {
            ok: true,
            tool,
            summary: `Logged CASH expense "${title}" (${formatRp(amountRp)}) in ${periodTag}.`,
            cards: [
              { label: 'Saved Ledger Row', value: title, tone: 'positive' },
              { label: 'Amount Deducted', value: formatRp(amountRp) },
              { label: 'Period', value: periodTag },
              ...(ruleMatch?.matched && ruleMatch.ruleName
                ? [{ label: 'Matched Rule', value: ruleMatch.targetCategory || ruleMatch.ruleName }]
                : []),
            ],
            data: { created, matchedRule: ruleMatch?.matched ? ruleMatch : null },
          };
        }

        const hasExplicit = Boolean(explicitMonth && explicitYear);
        const createdSchedule = await this.creditService.createLineItemSchedule(
          {
            title,
            category: instrument === 'CREDIT_CARD' ? 'CREDIT_CARD' : 'PAYLATER',
            merchantOrPlatform: instrument === 'CREDIT_CARD' ? 'Credit Card' : 'SPayLater',
            totalAmount: amountRp,
            tenorMonths,
            ...(hasExplicit ? { startMonth: explicitMonth, startYear: explicitYear } : {}),
            purchaseDate: requestedDate,
            autoRouteByCutoff: !hasExplicit,
          } as any,
          ctx.userId,
        );
        return {
          ok: true,
          tool,
          summary: `Logged ${instrument} charge "${title}" (${formatRp(amountRp)}, ${tenorMonths}x) using cutoff routing.`,
          cards: [
            { label: 'Saved Liability', value: title, tone: 'positive' },
            { label: 'Total Amount', value: formatRp(amountRp) },
            { label: 'Schedule', value: `${tenorMonths}x (${instrument})` },
          ],
          data: { createdSchedule },
        };
      }

      case 'simulate_purchase_cutoff':
      case 'evaluate_affordability': {
        const title = String(args.title || 'Planned Purchase').trim();
        const amountRp = Math.max(0, Math.round(Number(args.amountRp ?? args.amount ?? 0)));
        const instrument = (args.instrument || 'PAYLATER') as MarqueeInstrument;
        const tenorMonths = Math.max(1, Math.min(36, Math.round(Number(args.tenorMonths ?? 1))));
        const simInstrument =
          instrument === 'CREDIT_CARD'
            ? 'CREDIT_CARD'
            : instrument === 'CASH'
              ? 'CASH'
              : 'SPAYLATER';
        const requestedDate =
          typeof args.purchaseDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(args.purchaseDate.trim())
            ? args.purchaseDate.trim()
            : todayIso;
        const sim = await this.financeSelectors.simulateCutoffForUser(
          {
            title,
            instrument: simInstrument,
            amountMode: 'PRINCIPAL_SPLIT',
            principalAmount: amountRp,
            tenorMonths,
            purchaseDate: requestedDate,
          },
          ctx.userId,
        );
        const simSummary =
          amountRp > 0
            ? `Checking "${title}" (${formatRp(amountRp)} on ${simInstrument}, ${tenorMonths}x on ${requestedDate}): bills first in ${sim.startPeriodLabel} (due ${sim.firstDueDateIso}). Verdict is ${sim.verdict} with post-purchase DSR at ${sim.dsrAfterPercent}%.`
            : `${simInstrument} cutoff simulation for ${requestedDate}: closes ${sim.cutoffDay}th, bills first in ${sim.startPeriodLabel} (due ${sim.firstDueDateIso}).`;
        return {
          ok: true,
          tool,
          summary: simSummary,
          cards: [
            {
              label: 'Target Purchase',
              value: amountRp > 0 ? `${title} (${formatRp(amountRp)})` : `${simInstrument} · ${requestedDate}`,
            },
            { label: 'First Billed Cycle', value: sim.startPeriodLabel },
            { label: 'First Due Date', value: sim.firstDueDateIso },
            {
              label: 'Verdict',
              value: `${sim.verdict} · DSR ${sim.dsrAfterPercent}%`,
              tone: sim.verdict === 'SAFE' ? 'positive' : 'caution',
            },
          ],
          data: { sim },
        };
      }

      case 'optimize_payday_thr_split': {
        const snapshot = await this.snapshotsSelectors.getOrCreateDraftSnapshot(
          month,
          year,
          ctx.userId,
        );
        const bonusRp = Math.max(
          0,
          Math.round(Number(args.bonusRp ?? args.amountRp ?? 3_400_000)),
        );
        const shortfall = Math.round(Number(snapshot.deficitUncovered ?? 0));
        const coverShortfall = Math.min(bonusRp, shortfall);
        const afterShortfall = bonusRp - coverShortfall;
        const p1Allocation = Math.min(1_000_000, Math.round(afterShortfall * 0.4));
        const debtPrepay = Math.round((afterShortfall - p1Allocation) * 0.5);
        const livingAndReward = Math.max(0, afterShortfall - p1Allocation - debtPrepay);

        return {
          ok: true,
          tool,
          summary: `For a ${formatRp(bonusRp)} THR or bonus in ${periodTag}: clear ${formatRp(coverShortfall)} in living shortfall first, lock ${formatRp(p1Allocation)} into your Emergency Fund / P1 Savings Reserve, direct ${formatRp(debtPrepay)} toward high-cost SPinjam/PayLater debt, and keep ${formatRp(livingAndReward)} for holiday living and P2 flexibility.`,
          cards: [
            { label: 'Bonus / THR Pool', value: formatRp(bonusRp), tone: 'positive' },
            { label: '1. Shortfall Cover', value: formatRp(coverShortfall) },
            { label: '2. P1 Savings Reserve', value: formatRp(p1Allocation), tone: 'positive' },
            {
              label: '3. Debt + Holiday Buffer',
              value: `${formatRp(debtPrepay)} debt · ${formatRp(livingAndReward)} buffer`,
            },
          ],
          data: {
            bonusRp,
            coverShortfall,
            p1Allocation,
            debtPrepay,
            livingAndReward,
          },
        };
      }

      case 'evaluate_custom_formula': {
        const [snapshot, pacing] = await Promise.all([
          this.snapshotsSelectors.getOrCreateDraftSnapshot(month, year, ctx.userId),
          this.financeSelectors.getPacing(month, year, undefined, undefined, ctx.userId),
        ]);
        const vars: Record<string, number> = {
          net_income: Math.round(Number(snapshot.finalTotalIncome ?? 0)),
          total_debt: Math.round(Number(snapshot.totalDeductions ?? 0)),
          living_pool: Math.round(Number(snapshot.actualDailyOperational ?? 0)),
          shortfall: Math.round(Number(snapshot.deficitUncovered ?? 0)),
          p1_savings: Math.round(Number(snapshot.actualSavings ?? 0)),
          p2_buffer: Math.round(Number(snapshot.selfReward ?? 0)),
          daily_rate: Math.round(Number(pacing.baselineDailyRate ?? 0)),
        };
        const rawExpr = String(
          args.expression || 'net_income - total_debt - living_pool',
        ).trim();
        const evaluated = evaluateSafeFormulaExpression(rawExpr, vars);

        return {
          ok: true,
          tool,
          summary: `Formula "${rawExpr}" evaluates to ${formatRp(evaluated.valueRp)} on ${periodTag} (${evaluated.substituted}).`,
          cards: [
            { label: 'Formula Expression', value: rawExpr },
            {
              label: 'Computed Output',
              value: formatRp(evaluated.valueRp),
              tone: evaluated.valueRp >= 0 ? 'positive' : 'urgency',
            },
            { label: 'Net Income Token', value: formatRp(vars.net_income) },
            { label: 'Total Debt Token', value: formatRp(vars.total_debt) },
          ],
          data: {
            expression: rawExpr,
            valueRp: evaluated.valueRp,
            substituted: evaluated.substituted,
            evaluated,
            vars,
          },
        };
      }

      case 'explain_period_variance': {
        const loc = (args.locale === 'id' || args.locale === 'zh' ? args.locale : 'en') as 'en' | 'id' | 'zh';
        const compareMonth =
          Number(args.compareMonth) || (month === 12 ? 1 : month + 1);
        const compareYear =
          Number(args.compareYear) || (month === 12 ? year + 1 : year);
        const compareTag = `${String(compareMonth).padStart(2, '0')}/${compareYear}`;

        const [currSnap, nextSnap, matrix] = await Promise.all([
          this.snapshotsSelectors.getOrCreateDraftSnapshot(month, year, ctx.userId),
          this.snapshotsSelectors.getOrCreateDraftSnapshot(
            compareMonth,
            compareYear,
            ctx.userId,
          ),
          this.creditSelectors.getLiabilityMatrix(month, year, 3, ctx.userId),
        ]);

        const incomeDelta = Math.round(
          Number(nextSnap.finalTotalIncome ?? 0) - Number(currSnap.finalTotalIncome ?? 0),
        );
        const debtDelta = Math.round(
          Number(nextSnap.totalDeductions ?? 0) - Number(currSnap.totalDeductions ?? 0),
        );
        const livingDelta = Math.round(
          Number(nextSnap.actualDailyOperational ?? 0) -
            Number(currSnap.actualDailyOperational ?? 0),
        );

        const summary =
          loc === 'id'
            ? `Perbandingan ${periodTag} ke ${compareTag}: penghasilan bersih berubah ${formatRp(incomeDelta)} (${formatRp(currSnap.finalTotalIncome ?? 0)} -> ${formatRp(nextSnap.finalTotalIncome ?? 0)}), total tagihan berubah ${formatRp(debtDelta)} (${formatRp(currSnap.totalDeductions ?? 0)} -> ${formatRp(nextSnap.totalDeductions ?? 0)}), dan dana hidup berubah ${formatRp(livingDelta)}.`
            : loc === 'zh'
              ? `对比 ${periodTag} 与 ${compareTag}：净收入变化 ${formatRp(incomeDelta)}（${formatRp(currSnap.finalTotalIncome ?? 0)} -> ${formatRp(nextSnap.finalTotalIncome ?? 0)}），总账单变化 ${formatRp(debtDelta)}（${formatRp(currSnap.totalDeductions ?? 0)} -> ${formatRp(nextSnap.totalDeductions ?? 0)}），生活预算变化 ${formatRp(livingDelta)}。`
              : `Comparing ${periodTag} to ${compareTag}: take-home pay shifts by ${formatRp(incomeDelta)} (${formatRp(currSnap.finalTotalIncome ?? 0)} to ${formatRp(nextSnap.finalTotalIncome ?? 0)}), total debt changes by ${formatRp(debtDelta)} (${formatRp(currSnap.totalDeductions ?? 0)} to ${formatRp(nextSnap.totalDeductions ?? 0)}), and funded living pool moves by ${formatRp(livingDelta)}.`;

        return {
          ok: true,
          tool,
          summary,
          cards: [
            {
              label:
                loc === 'id'
                  ? `Selisih Pemasukan (${periodTag} -> ${compareTag})`
                  : loc === 'zh'
                    ? `收入差额 (${periodTag} -> ${compareTag})`
                    : `${periodTag} vs ${compareTag} Income`,
              value: formatRp(incomeDelta),
              tone: incomeDelta >= 0 ? 'positive' : 'caution',
            },
            {
              label:
                loc === 'id'
                  ? `Selisih Tagihan (${periodTag} -> ${compareTag})`
                  : loc === 'zh'
                    ? `账单差额 (${periodTag} -> ${compareTag})`
                    : `${periodTag} vs ${compareTag} Debt`,
              value: formatRp(debtDelta),
              tone: debtDelta <= 0 ? 'positive' : 'caution',
            },
            {
              label:
                loc === 'id'
                  ? `Kekurangan ${periodTag}`
                  : loc === 'zh'
                    ? `${periodTag} 预算缺口`
                    : `${periodTag} Shortfall`,
              value: formatRp(currSnap.deficitUncovered ?? 0),
              tone: (currSnap.deficitUncovered ?? 0) > 0 ? 'urgency' : 'default',
            },
            {
              label:
                loc === 'id'
                  ? `Tabungan Inti ${compareTag}`
                  : loc === 'zh'
                    ? `${compareTag} 核心储蓄`
                    : `${compareTag} Core Savings`,
              value: formatRp(nextSnap.actualSavings ?? 0),
              tone: 'positive',
            },
          ],
          data: { currSnap, nextSnap, matrix, incomeDelta, debtDelta, livingDelta },
        };
      }

      case 'get_upcoming_bills': {
        const loc = (args.locale === 'id' || args.locale === 'zh' ? args.locale : 'en') as 'en' | 'id' | 'zh';
        const isOwner = ctx.userId === 1;
        const matrix = await this.creditSelectors.getLiabilityMatrix(month, year, 3, ctx.userId);
        const key = `${year}-${month}`;
        const payLater = Math.round(matrix.payLaterRow?.cells?.[key]?.amount ?? 0);
        const cc = Math.round(matrix.creditCardRow?.cells?.[key]?.amount ?? 0);
        const personal = Math.round(matrix.personalDebtRow?.cells?.[key]?.amount ?? 0);
        const total = Math.round(matrix.totalsPerMonth?.[key] ?? payLater + cc + personal);

        const summary =
          loc === 'id'
            ? `Total tagihan periode ${periodTag} sebesar ${formatRp(total)}: PayLater ${formatRp(payLater)}, Kartu Kredit ${formatRp(cc)}, dan Pinjaman Pribadi ${formatRp(personal)}.`
            : loc === 'zh'
              ? `账期 ${periodTag} 待付账单合计 ${formatRp(total)}：先享后付 ${formatRp(payLater)}、信用卡 ${formatRp(cc)}、个人借款 ${formatRp(personal)}。`
              : isOwner
                ? `Obligations due under ${periodTag} total ${formatRp(total)}: PayLater ${formatRp(payLater)} (due 24th/25th), Credit Card ${formatRp(cc)} (due 11th), and Personal Debt ${formatRp(personal)} (SPinjam due 8th/17th/23rd/24th).`
                : `Obligations due under ${periodTag} total ${formatRp(total)}: PayLater ${formatRp(payLater)}, Credit Card ${formatRp(cc)}, and Personal Loans ${formatRp(personal)}.`;

        return {
          ok: true,
          tool,
          summary,
          cards: [
            {
              label:
                loc === 'id'
                  ? 'PayLater'
                  : loc === 'zh'
                    ? '先享后付'
                    : isOwner
                      ? 'PayLater (24th/25th)'
                      : 'PayLater',
              value: formatRp(payLater),
            },
            {
              label:
                loc === 'id'
                  ? 'Kartu Kredit'
                  : loc === 'zh'
                    ? '信用卡'
                    : isOwner
                      ? 'Credit Card (11th)'
                      : 'Credit Card',
              value: formatRp(cc),
            },
            {
              label:
                loc === 'id'
                  ? 'Pinjaman Pribadi'
                  : loc === 'zh'
                    ? '个人借款'
                    : isOwner
                      ? 'Personal Debt / SPinjam'
                      : 'Personal Loans',
              value: formatRp(personal),
            },
            {
              label:
                loc === 'id'
                  ? 'Total Tagihan Siklus'
                  : loc === 'zh'
                    ? '本期账单总额'
                    : 'Total Cycle Bills',
              value: formatRp(total),
              tone: 'caution',
            },
          ],
          data: { payLater, cc, personal, total },
        };
      }

      case 'prepare_wallet_checkin':
      case 'wallet_checkin_guard': {
        const actualWalletBalance = Math.max(
          0,
          Math.round(Number(args.amountRp ?? args.actualWalletBalance ?? 0)),
        );
        const guardRes = await this.financeService.evaluateAndPersistWalletGuard(
          {
            month,
            year,
            actualWalletBalance,
            persist: Boolean(ctx.confirm),
            note: 'Marquee Wallet Check-In',
          },
          ctx.userId,
        );
        const g = guardRes?.guard;
        return {
          ok: true,
          tool,
          summary: `Wallet check-in at ${formatRp(actualWalletBalance)}: ${formatRp(g?.freeSpendableCash ?? 0)} is free to spend after holding ${formatRp(g?.reservedBillsTotal ?? 0)} for unpaid bills (${g?.guardStatus ?? 'SAFE'}).`,
          cards: [
            { label: 'Wallet Cash', value: formatRp(actualWalletBalance) },
            { label: 'Hold for Unpaid Bills', value: formatRp(g?.reservedBillsTotal ?? 0), tone: 'caution' },
            {
              label: 'Free Spendable Cash',
              value: formatRp(g?.freeSpendableCash ?? 0),
              tone: (g?.freeSpendableCash ?? 0) >= 0 ? 'positive' : 'urgency',
            },
            { label: 'Guard Status', value: String(g?.guardStatus ?? 'SAFE') },
          ],
          data: { guardRes },
        };
      }

      case 'analyze_debt_burndown':
      case 'get_debt_burndown': {
        const loc = (args.locale === 'id' || args.locale === 'zh' ? args.locale : 'en') as 'en' | 'id' | 'zh';
        const isOwner = ctx.userId === 1;
        const bd: any = await this.financeSelectors.getContractsBurndown(month, year, ctx.userId);
        const activeCount = bd.activeCount ?? bd.plans?.length ?? 0;
        const monthlyTotal = bd.totalMonthlyCommitmentRp ?? 0;
        const totalRem =
          bd.totalRemainingPrincipalRp ??
          (Array.isArray(bd.plans)
            ? bd.plans.reduce((s: number, p: any) => s + Number(p.remainingPrincipal ?? 0), 0)
            : 0);
        const horizon = String(bd.debtFreedomLabel ?? (isOwner ? "SEP '27" : 'Scheduled'));
        const summary =
          loc === 'id'
            ? `Anda memiliki ${activeCount} cicilan aktif dengan sisa pokok ${formatRp(totalRem)} (${formatRp(monthlyTotal)}/bln). Estimasi bebas cicilan: ${horizon}.`
            : loc === 'zh'
              ? `您当前共有 ${activeCount} 笔进行中的分期，剩余本金 ${formatRp(totalRem)}（月供 ${formatRp(monthlyTotal)}）。预计全部结清时间：${horizon}。`
              : isOwner
                ? `You have ${activeCount} active installment plans carrying ${formatRp(totalRem)} in remaining principal (${formatRp(monthlyTotal)}/mo). Milestones: 11.11 3x plans finish in JAN '27, SPinjam reaches Rp 0 in FEB '27, and your final card installment matures in ${horizon}.`
                : `You have ${activeCount} active installment plan(s) carrying ${formatRp(totalRem)} in remaining principal (${formatRp(monthlyTotal)}/mo). Projected debt-free horizon: ${horizon}.`;

        return {
          ok: true,
          tool,
          summary,
          cards: [
            {
              label: loc === 'id' ? 'Cicilan Aktif' : loc === 'zh' ? '进行中分期' : 'Active Plans',
              value: `${activeCount}`,
            },
            {
              label:
                loc === 'id'
                  ? 'Komitmen Bulanan'
                  : loc === 'zh'
                    ? '每月还款额'
                    : 'Monthly Commitment',
              value: `${formatRp(monthlyTotal)}/${loc === 'id' ? 'bln' : loc === 'zh' ? '月' : 'mo'}`,
            },
            {
              label:
                loc === 'id'
                  ? 'Sisa Pokok'
                  : loc === 'zh'
                    ? '剩余本金'
                    : 'Remaining Principal',
              value: formatRp(totalRem),
              tone: 'caution',
            },
            {
              label:
                loc === 'id'
                  ? 'Target Lunas'
                  : loc === 'zh'
                    ? '预计结清'
                    : 'Debt Freedom Horizon',
              value: horizon,
              tone: 'positive',
            },
          ],
          data: { bd },
        };
      }

      case 'get_savings_and_goals': {
        const loc = (args.locale === 'id' || args.locale === 'zh' ? args.locale : 'en') as 'en' | 'id' | 'zh';
        const [overview, goals] = await Promise.all([
          this.savingsSelectors.getOverview(undefined, ctx.userId),
          this.savingsSelectors.getGoals(undefined, ctx.userId),
        ]);
        const ov: any = overview ?? {};
        const totalBal = Math.round(ov.totalBalance ?? ov.totalNetSavings ?? 0);
        const rdpuBal = Math.round(ov.rdpuBalance ?? ov.investmentBalance ?? 0);
        const goalList = Array.isArray(goals) ? goals : [];
        const summary =
          loc === 'id'
            ? `Total Cadangan Tabungan Anda saat ini ${formatRp(totalBal)}${rdpuBal > 0 ? ` (${formatRp(rdpuBal)} di RDPU)` : ''} dengan ${goalList.length} target tabungan aktif.`
            : loc === 'zh'
              ? `当前核心储蓄余额为 ${formatRp(totalBal)}${rdpuBal > 0 ? `（含货币基金 ${formatRp(rdpuBal)}）` : ''}，共有 ${goalList.length} 个储蓄目标正在跟踪。`
              : `Core Savings Reserve holds ${formatRp(totalBal)} (${formatRp(rdpuBal)} in RDPU) across ${goalList.length} tracked goal(s).`;

        return {
          ok: true,
          tool,
          summary,
          cards: [
            {
              label:
                loc === 'id'
                  ? 'Total Tabungan'
                  : loc === 'zh'
                    ? '核心储蓄总额'
                    : 'Total Savings Reserve',
              value: formatRp(totalBal),
              tone: 'positive',
            },
            {
              label:
                loc === 'id'
                  ? 'Pasar Uang (RDPU)'
                  : loc === 'zh'
                    ? '货币基金 (RDPU)'
                    : 'Money Market (RDPU)',
              value: formatRp(rdpuBal),
            },
            {
              label:
                loc === 'id' ? 'Target Aktif' : loc === 'zh' ? '活跃目标' : 'Active Goals',
              value: `${goalList.length}`,
            },
          ],
          data: { overview, goals: goalList },
        };
      }

      case 'simulate_debt_payoff': {
        const lumpSumRp = Math.max(
          0,
          Math.round(Number(args.lumpSumRp ?? args.amountRp ?? 1_000_000)),
        );
        const intel: any = await this.financeSelectors.getIntelligenceBundle(
          month,
          year,
          lumpSumRp,
          ctx.userId,
        );
        const strategies: any[] = intel?.debtopt?.strategies ?? [];
        const top = strategies[0];
        return {
          ok: true,
          tool,
          summary: top
            ? `Applying ${formatRp(lumpSumRp)} via ${top.strategy} frees ${formatRp(top.immediateFreedMonthlyRp ?? 0)}/mo immediately and saves ${formatRp(top.estimatedInterestSavedRp ?? 0)} in interest.`
            : `Prepayment simulation for ${formatRp(lumpSumRp)} completed on ${periodTag}.`,
          cards: [
            { label: 'Extra Prepayment', value: formatRp(lumpSumRp) },
            { label: 'Top Strategy', value: String(top?.strategy ?? 'AVALANCHE'), tone: 'positive' },
            { label: 'Monthly Cashflow Freed', value: `${formatRp(top?.immediateFreedMonthlyRp ?? 0)}/mo` },
            { label: 'Estimated Interest Saved', value: formatRp(top?.estimatedInterestSavedRp ?? 0), tone: 'positive' },
          ],
          data: { debtopt: intel?.debtopt },
        };
      }

      case 'manage_liability_item': {
        const rawAction = String(args.action || 'SHIFT_EARLIER').toUpperCase();
        const isSettle = rawAction === 'SETTLE' || rawAction === 'UNSETTLE';
        const direction: 'EARLIER' | 'LATER' =
          rawAction === 'SHIFT_LATER' ? 'LATER' : 'EARLIER';
        const splitAmount =
          args.splitAmount && Number(args.splitAmount) > 0
            ? Math.round(Number(args.splitAmount))
            : undefined;

        let targetItem: any = null;
        if (args.itemId) {
          if (typeof (this.prisma as any)?.liabilityLineItem?.findUnique === 'function') {
            targetItem = await (this.prisma as any).liabilityLineItem.findUnique({
              where: { id: Number(args.itemId) },
            });
          } else if (typeof (this.prisma as any)?.liabilityLineItem?.findMany === 'function') {
            const list = await (this.prisma as any).liabilityLineItem.findMany({
              where: { userId: ctx.userId },
            });
            targetItem = (list ?? []).find((x: any) => Number(x.id) === Number(args.itemId)) ?? null;
          }
          if (!targetItem) {
            targetItem = {
              id: Number(args.itemId),
              title: String(args.title || `Item #${args.itemId}`),
              month,
              year,
            };
          }
        } else if (typeof (this.prisma as any)?.liabilityLineItem?.findMany === 'function') {
          const items: any[] = await (this.prisma as any).liabilityLineItem.findMany({
            where: { userId: ctx.userId },
            orderBy: [{ year: 'asc' }, { month: 'asc' }],
            take: 60,
          });
          const q = String(args.itemQuery || args.title || '').toLowerCase().trim();
          targetItem =
            items.find((i) => !q || String(i.title || '').toLowerCase().includes(q)) ??
            items[0] ??
            null;
        }

        if (!targetItem) {
          return {
            ok: false,
            tool,
            summary: 'No matching PayLater or installment item was found in your schedule.',
            cards: [],
          };
        }

        const itemId = Number(targetItem.id);
        const itemTitle = String(targetItem.title || `Item #${itemId}`);
        const itemAmt = Math.round(Number(targetItem.monthlyAmount ?? 0));

        if (!ctx.confirm) {
          if (isSettle) {
            const nextPaid = rawAction === 'SETTLE';
            return {
              ok: true,
              tool,
              summary: `Staged ${nextPaid ? 'settlement' : 'reopen'} for "${itemTitle}" (${formatRp(itemAmt)}). Confirm below to update the ledger.`,
              cards: [
                { label: 'Target Item', value: itemTitle },
                { label: 'Amount', value: formatRp(itemAmt) },
                { label: 'Action', value: nextPaid ? 'Mark Paid' : 'Mark Unpaid', tone: 'caution' },
              ],
              pendingAction: {
                type: 'CONFIRM_SETTLE_LIABILITY',
                title: itemTitle,
                payload: {
                  itemId,
                  title: itemTitle,
                  action: rawAction,
                  isSettled: nextPaid,
                  month: Number(targetItem.month ?? month),
                  year: Number(targetItem.year ?? year),
                },
              },
              data: { targetItem },
            };
          }

          return {
            ok: true,
            tool,
            summary: `Staged shift ${direction.toLowerCase()} for "${itemTitle}" (${formatRp(itemAmt)}). Confirm below to move its billing period.`,
            cards: [
              { label: 'Target Item', value: itemTitle },
              { label: 'Amount', value: formatRp(itemAmt) },
              { label: 'Move Direction', value: direction, tone: 'caution' },
            ],
            pendingAction: {
              type: 'CONFIRM_SHIFT_LIABILITY',
              title: itemTitle,
              payload: {
                itemId,
                title: itemTitle,
                action: rawAction,
                direction,
                ...(splitAmount ? { splitAmount } : {}),
                month: Number(targetItem.month ?? month),
                year: Number(targetItem.year ?? year),
              },
            },
            data: { targetItem },
          };
        }

        if (isSettle) {
          const updated = await this.creditService.toggleLineItemSettled(
            itemId,
            rawAction === 'SETTLE',
            ctx.userId,
          );
          return {
            ok: true,
            tool,
            summary: `Updated "${itemTitle}" settlement state cleanly.`,
            cards: [
              { label: 'Updated Item', value: itemTitle, tone: 'positive' },
              { label: 'Status', value: rawAction === 'SETTLE' ? 'Paid' : 'Unpaid' },
            ],
            data: { updated },
          };
        }

        const shiftDto: any = { direction };
        if (splitAmount) shiftDto.splitAmount = splitAmount;
        const shifted = await this.creditService.shiftLineItem(
          itemId,
          shiftDto,
          ctx.userId,
        );
        return {
          ok: true,
          tool,
          summary: `Moved "${itemTitle}" ${direction.toLowerCase()} across paycycles and recalculated totals.`,
          cards: [
            { label: 'Moved Item', value: itemTitle, tone: 'positive' },
            { label: 'Direction', value: direction },
            {
              label: 'Periods Updated',
              value: Array.isArray((shifted as any)?.affectedPeriods)
                ? (shifted as any).affectedPeriods
                    .map((p: any) => `${String(p.month).padStart(2, '0')}/${p.year}`)
                    .join(' -> ')
                : periodTag,
            },
          ],
          data: { shifted },
        };
      }

      case 'revise_budget_or_quota': {
        const category = String(args.category || 'DAILY_OPERATIONAL').toUpperCase();
        const newValueRp = Math.max(
          0,
          Math.round(Number(args.newValueRp ?? args.amountRp ?? 0)),
        );
        const reason = String(args.reason || `Updated via Marquee for ${periodTag}`).trim();

        if (!ctx.confirm) {
          return {
            ok: true,
            tool,
            summary: `Staged ${category} budget revision to ${formatRp(newValueRp)} for ${periodTag}. Confirm below to apply.`,
            cards: [
              { label: 'Target Bucket', value: category },
              { label: 'New Quota', value: formatRp(newValueRp), tone: 'caution' },
              { label: 'Period', value: periodTag },
            ],
            pendingAction: {
              type: 'CONFIRM_BUDGET_REVISION',
              title: `${category} -> ${formatRp(newValueRp)}`,
              payload: { category, newValueRp, month, year, reason },
            },
          };
        }

        let snapId = 0;
        if (typeof (this.snapshotsSelectors as any)?.getOrCreateDraftSnapshot === 'function') {
          const snap = await this.snapshotsSelectors.getOrCreateDraftSnapshot(
            month,
            year,
            ctx.userId,
          );
          snapId = Number((snap as any)?.id ?? 0);
        }

        let revision: any = null;
        if (typeof (this.snapshotsService as any)?.createBudgetRevision === 'function') {
          revision = await this.snapshotsService!.createBudgetRevision(
            snapId,
            { category: category as any, newValue: newValueRp, reason },
            ctx.userId,
          );
        } else if (typeof (this.snapshotsService as any)?.createRevision === 'function') {
          revision = await (this.snapshotsService as any).createRevision(
            month,
            year,
            { category, newValue: newValueRp, reason },
            ctx.userId,
          );
        }

        return {
          ok: true,
          tool,
          summary: `Revised ${category} in ${periodTag} to ${formatRp(newValueRp)} and recalculated allocations.`,
          cards: [
            { label: 'Updated Bucket', value: category, tone: 'positive' },
            { label: 'New Target', value: formatRp(newValueRp), tone: 'positive' },
            { label: 'Period', value: periodTag },
          ],
          data: { revision },
        };
      }

      case 'manage_savings_pocket_or_goal': {
        const action = String(args.action || 'TOPUP').toUpperCase();
        const amountRp = Math.max(0, Math.round(Number(args.amountRp ?? args.amount ?? 0)));
        const label = String(args.label || args.title || 'Savings Contribution').trim();
        const instrumentType = String(args.instrumentType || 'LIQUID_CASH').toUpperCase();

        if (!ctx.confirm) {
          return {
            ok: true,
            tool,
            summary: `Staged ${action.toLowerCase()} "${label}" (${formatRp(amountRp)}) in Savings Reserve. Confirm below to commit.`,
            cards: [
              { label: 'Action', value: action },
              { label: 'Label', value: label },
              { label: 'Amount', value: formatRp(amountRp), tone: 'positive' },
            ],
            pendingAction: {
              type: 'CONFIRM_SAVINGS_ACTION',
              title: label,
              payload: { action, label, amountRp, instrumentType, month, year },
            },
          };
        }

        let saved: any = null;
        if (action === 'CREATE_GOAL' && this.savingsService) {
          saved = await this.savingsService.createGoal(
            {
              title: label,
              targetAmount: amountRp,
              currentAllocatedAmount: 0,
            } as any,
            ctx.userId,
          );
        } else if (this.savingsService) {
          saved = await this.savingsService.createTransaction(
            {
              type: action === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'TOPUP',
              label,
              amount: amountRp,
              instrumentType,
              date: todayIso,
              periodMonth: month,
              periodYear: year,
            } as any,
            ctx.userId,
          );
        }

        return {
          ok: true,
          tool,
          summary: `Saved ${action.toLowerCase()} "${label}" (${formatRp(amountRp)}) into your Savings Reserve.`,
          cards: [
            { label: 'Saved Action', value: label, tone: 'positive' },
            { label: 'Amount', value: formatRp(amountRp), tone: 'positive' },
          ],
          data: { saved },
        };
      }

      case 'manage_wishlist_or_subscription': {
        const action = String(args.action || 'ADD_WISHLIST').toUpperCase();
        const title = String(args.title || args.label || 'New Item').trim();
        const amountRp = Math.max(0, Math.round(Number(args.amountRp ?? args.price ?? 0)));

        if (action === 'TOGGLE_KILL_SWITCH') {
          const itemId = Number(args.itemId ?? 0);
          if (!ctx.confirm) {
            return {
              ok: true,
              tool,
              summary: `Staged subscription kill-switch update for "${title}". Confirm below to apply.`,
              cards: [
                { label: 'Subscription', value: title },
                { label: 'Action', value: 'Confirm Cancel / Auto-Stop', tone: 'caution' },
              ],
              pendingAction: {
                type: 'CONFIRM_SUBSCRIPTION_ACTION',
                title,
                payload: { action, itemId, title, confirmCancel: Boolean(args.confirmCancel ?? true), month, year },
              },
            };
          }
          const updated =
            itemId > 0
              ? await this.creditService.updateKillSwitch(
                  itemId,
                  {
                    providerCancelConfirmed: Boolean(args.confirmCancel ?? true),
                    autoStopAfterPromo: true,
                  } as any,
                  ctx.userId,
                )
              : null;
          return {
            ok: true,
            tool,
            summary: `Updated kill-switch for "${title}".`,
            cards: [{ label: 'Updated', value: title, tone: 'positive' }],
            data: { updated },
          };
        }

        if (!ctx.confirm) {
          return {
            ok: true,
            tool,
            summary: `Staged wishlist item "${title}" (${formatRp(amountRp)}). Confirm below to save it.`,
            cards: [
              { label: 'Wishlist Target', value: title },
              { label: 'Estimated Price', value: formatRp(amountRp), tone: 'positive' },
            ],
            pendingAction: {
              type: 'CONFIRM_WISHLIST_ADD',
              title,
              payload: { action, title, amountRp, month, year },
            },
          };
        }

        const createdWish =
          this.wishlistService &&
          (typeof (this.wishlistService as any).createWishlist === 'function'
            ? await (this.wishlistService as any).createWishlist(
                { name: title, price: amountRp, targetMonth: month, targetYear: year },
                ctx.userId,
              )
            : await this.wishlistService.createItem(
                { name: title, price: amountRp, targetMonth: month, targetYear: year } as any,
                ctx.userId,
              ));

        return {
          ok: true,
          tool,
          summary: `Added "${title}" (${formatRp(amountRp)}) to your Wishlist.`,
          cards: [
            { label: 'Saved Target', value: title, tone: 'positive' },
            { label: 'Target Price', value: formatRp(amountRp) },
          ],
          data: { createdWish },
        };
      }

      case 'run_what_if_scenario': {
        const extraMonthlySavingsRp = Math.max(
          0,
          Math.round(Number(args.extraMonthlySavingsRp ?? args.amountRp ?? 500_000)),
        );
        const oneTimeBonusRp = Math.max(
          0,
          Math.round(Number(args.oneTimeBonusRp ?? 0)),
        );
        const extraDebtPrepaymentRp = Math.max(
          0,
          Math.round(Number(args.extraDebtPrepaymentRp ?? args.reduceMonthlyDebtRp ?? 0)),
        );
        const scenario: any = await this.financeSelectors.simulateScenarioForUser(
          {
            month,
            year,
            extraMonthlySavingsRp,
            oneTimeBonusRp,
            extraDebtPrepaymentRp,
          },
          ctx.userId,
        );
        const delta = Math.round(Number(scenario?.net12MDeltaRp ?? 0));
        const runwayDelta = Math.round(Number(scenario?.runwayDeltaDays ?? 0));
        return {
          ok: true,
          tool,
          summary: `Running 12-month simulation (+${formatRp(extraMonthlySavingsRp)}/mo savings): projected wealth shifts by +${formatRp(delta)} with ${runwayDelta >= 0 ? '+' : ''}${runwayDelta} runway days.`,
          cards: [
            { label: 'Extra Monthly Savings', value: `${formatRp(extraMonthlySavingsRp)}/mo` },
            { label: '12M Wealth Impact', value: `+${formatRp(delta)}`, tone: 'positive' },
            { label: 'Runway Gain', value: `+${runwayDelta}d`, tone: 'positive' },
          ],
          data: { scenario },
        };
      }

      case 'manage_user_memory': {
        const action = String(args.action || 'LIST').toUpperCase();
        if (action === 'LIST') {
          const rules = await this.getUserMemoryRules(ctx.userId);
          return {
            ok: true,
            tool,
            summary:
              rules.length > 0
                ? `Active preference rules (${rules.length}):\n${rules.map((r) => `- ${r.ruleText}`).join('\n')}`
                : 'No custom financial preference rules saved yet.',
            cards: [{ label: 'Saved Rules', value: String(rules.length) }],
            data: { rules },
          };
        }

        if (action === 'FORGET') {
          const idOrQuery = String(args.memoryId ?? args.merchantPattern ?? args.ruleText ?? '').trim();
          const res = await this.deleteUserMemoryRule(ctx.userId, idOrQuery);
          return {
            ok: true,
            tool,
            summary:
              res.removed > 0
                ? `Removed ${res.removed} saved rule (${res.remaining} remaining).`
                : 'No matching saved rule was found to remove.',
            cards: [
              { label: 'Removed', value: String(res.removed) },
              { label: 'Remaining Rules', value: String(res.remaining) },
            ],
            data: res,
          };
        }

        const ruleText = String(args.ruleText ?? args.rule ?? '').trim();
        if (!ruleText) {
          return {
            ok: false,
            tool,
            summary: 'Specify the preference or rule you want Marquee to remember.',
            cards: [],
          };
        }
        const merchantPattern = args.merchantPattern
          ? String(args.merchantPattern).trim().toLowerCase()
          : undefined;
        const defaultInstrument =
          args.defaultInstrument && ['CASH', 'PAYLATER', 'CREDIT_CARD'].includes(String(args.defaultInstrument).toUpperCase())
            ? (String(args.defaultInstrument).toUpperCase() as 'CASH' | 'PAYLATER' | 'CREDIT_CARD')
            : undefined;

        const existing = await this.getUserMemoryRules(ctx.userId);
        const newRule = {
          id: `mem_${Date.now()}`,
          ruleText,
          ...(merchantPattern ? { merchantPattern } : {}),
          ...(defaultInstrument ? { defaultInstrument } : {}),
          createdAt: new Date().toISOString(),
        };
        const updated = [
          ...existing.filter((r) => !merchantPattern || r.merchantPattern !== merchantPattern),
          newRule,
        ].slice(-25);

        if (this.prisma?.globalConfig) {
          const cfg = await this.prisma.globalConfig.findFirst({ where: { userId: ctx.userId } });
          if (cfg) {
            const policy =
              cfg.financialPolicyJson && typeof cfg.financialPolicyJson === 'object'
                ? { ...(cfg.financialPolicyJson as Record<string, any>) }
                : {};
            policy.marqueeMemory = updated;
            await this.prisma.globalConfig.update({
              where: { id: cfg.id },
              data: { financialPolicyJson: policy as any },
            });
          }
        }

        return {
          ok: true,
          tool,
          summary: `Remembered rule: "${ruleText}"${defaultInstrument ? ` (defaults to ${formatInstrumentLabel(defaultInstrument)})` : ''}.`,
          cards: [
            { label: 'Memory Rule', value: merchantPattern || 'General Policy', tone: 'positive' },
            ...(defaultInstrument ? [{ label: 'Default Method', value: formatInstrumentLabel(defaultInstrument) }] : []),
            { label: 'Total Saved Rules', value: String(updated.length) },
          ],
          data: { rule: newRule, rules: updated },
        };
      }

      case 'search_financial_history': {
        const query = String(args.query ?? args.searchQuery ?? args.title ?? '').trim();
        if (!this.prisma) {
          return {
            ok: false,
            tool,
            summary: 'Historical ledger search requires database access.',
            cards: [],
          };
        }

        const terms = expandSearchTerms(query);
        const [txs, ccTxs, lineItems] = await Promise.all([
          typeof this.prisma.transaction?.findMany === 'function'
            ? this.prisma.transaction
                .findMany({
                  where: { snapshot: { userId: ctx.userId } },
                  orderBy: { date: 'desc' },
                  take: 300,
                })
                .catch(() => [])
            : Promise.resolve([]),
          typeof this.prisma.creditCardTransaction?.findMany === 'function'
            ? this.prisma.creditCardTransaction
                .findMany({
                  where: { userId: ctx.userId },
                  orderBy: { transactionDate: 'desc' },
                  take: 200,
                })
                .catch(() => [])
            : Promise.resolve([]),
          typeof this.prisma.liabilityLineItem?.findMany === 'function'
            ? this.prisma.liabilityLineItem
                .findMany({
                  where: { userId: ctx.userId },
                  orderBy: [{ year: 'desc' }, { month: 'desc' }],
                  take: 300,
                })
                .catch(() => [])
            : Promise.resolve([]),
        ]);

        interface HistoryMatch {
          source: string;
          label: string;
          amountRp: number;
          period: string;
          score: number;
        }
        const candidates: HistoryMatch[] = [
          ...(Array.isArray(txs) ? txs : []).map((t: any) => {
            const d = t.date ? new Date(t.date) : null;
            return {
              source: 'Transaction',
              label: String(t.label ?? ''),
              amountRp: Math.round(Number(t.amount ?? 0)),
              period: d ? `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}` : periodTag,
              score: 0,
            };
          }),
          ...(Array.isArray(ccTxs) ? ccTxs : []).map((c: any) => ({
            source: 'Credit Card',
            label: String(c.label ?? ''),
            amountRp: Math.round(Number(c.amount ?? c.monthlyAmount ?? 0)),
            period: `${String(c.billingMonth ?? c.startMonth ?? month).padStart(2, '0')}/${c.billingYear ?? c.startYear ?? year}`,
            score: 0,
          })),
          ...(Array.isArray(lineItems) ? lineItems : []).map((li: any) => ({
            source: formatInstrumentLabel(String(li.category ?? 'Bill')),
            label: String(li.title ?? ''),
            amountRp: Math.round(Number(li.monthlyAmount ?? 0)),
            period: `${String(li.month ?? month).padStart(2, '0')}/${li.year ?? year}`,
            score: 0,
          })),
        ];

        const lowerQ = query.toLowerCase();
        const matches = candidates
          .map((item) => {
            const hay = item.label.toLowerCase();
            let score = lowerQ && hay.includes(lowerQ) ? 3 : 0;
            for (const t of terms) {
              if (hay.includes(t)) score += 1;
            }
            return { ...item, score };
          })
          .filter((item) => (terms.length > 0 ? item.score > 0 : true))
          .sort((a, b) => b.score - a.score || b.amountRp - a.amountRp);

        const totalMatchedRp = matches.reduce((s, m) => s + m.amountRp, 0);
        const topPreview = matches
          .slice(0, 8)
          .map((m) => `- [${m.period}] ${m.label} (${m.source}): ${formatRp(m.amountRp)}`)
          .join('\n');

        return {
          ok: true,
          tool,
          summary:
            matches.length > 0
              ? `Found ${matches.length} matching entries for "${query}" totaling ${formatRp(totalMatchedRp)}:\n${topPreview}`
              : `No matching entries found for "${query}" across your ledger history.`,
          cards: [
            { label: 'Query', value: query || 'All History' },
            { label: 'Matches', value: `${matches.length} entries` },
            { label: 'Matched Total', value: formatRp(totalMatchedRp), tone: matches.length > 0 ? 'positive' : 'default' },
          ],
          data: {
            query,
            expandedTerms: terms,
            matchCount: matches.length,
            totalMatchedRp,
            matches: matches.slice(0, 20),
          },
        };
      }
    }
  }
}
