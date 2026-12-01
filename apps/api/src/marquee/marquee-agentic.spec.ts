import * as fs from 'fs';
import * as path from 'path';
import {
  applyFollowUpHistory,
  detectCompoundSecondaryIntent,
  parseMarqueeIntent,
} from './marquee-nlu';
import { MarqueeToolsService } from './marquee-tools.service';
import { MarqueeLlmService, resetMarqueeProviderCircuitBreaker } from './marquee-llm.service';
import { MarqueeService, MarqueeStreamStatusEvent } from './marquee.service';
import { MarqueeContextHydrator } from './marquee-context.service';

describe('Workstream 2 — Marquee Agentic Co-Pilot Upgrade (TDD)', () => {
  it('routes casual greetings and capability questions to greeting_or_help without dumping financial pulse cards or Standard-user leaks', async () => {
    for (const phrase of ['hi', 'Hello', 'halo marquee', 'hai', 'selamat pagi', 'makasih', '你好', 'bisa apa aja']) {
      const parsed = parseMarqueeIntent(phrase);
      expect(parsed.tool).toBe('greeting_or_help');
    }

    const tools = new MarqueeToolsService(
      {
        getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 11, year: 2026 }),
        getOrCreateDraftSnapshot: jest.fn().mockResolvedValue({
          id: 40,
          month: 11,
          year: 2026,
          finalTotalIncome: 10_000_000,
          actualDailyOperational: 2_500_000,
          deficitUncovered: 0,
        }),
      } as any,
      {} as any,
      {
        getPacing: jest.fn().mockResolvedValue({
          cycleTemporalState: 'ACTIVE',
          weightedSafeToSpendToday: 95_000,
          safeToSpendToday: 95_000,
          remainingBudget: 760_000,
          daysRemaining: 8,
        }),
      } as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const stdGreeting = await tools.executeTool(
      'greeting_or_help',
      { query: 'hi', locale: 'en' },
      { userId: 4, month: 11, year: 2026 },
    );
    expect(stdGreeting.ok).toBe(true);
    expect(stdGreeting.cards).toEqual([]);
    expect(stdGreeting.summary).toMatch(/Rp 95\.000/);
    expect(stdGreeting.summary).not.toMatch(/SPayLater|SPinjam|Natal THR|Permata/i);

    const idGreeting = await tools.executeTool(
      'greeting_or_help',
      { query: 'halo pagi', locale: 'id' },
      { userId: 4, month: 11, year: 2026 },
    );
    expect(idGreeting.ok).toBe(true);
    expect(idGreeting.summary).toMatch(/Rp 95\.000/);
    expect(idGreeting.summary).not.toMatch(/Great question/i);
  });

  it('scrubs all model names, provider IDs, and internal tool/enum tags from chatWithProgress responses and streamed status events', async () => {
    const prismaMock: any = {
      globalConfig: {
        findFirst: jest.fn().mockResolvedValue({
          userId: 1,
          financialPolicyJson: {},
        }),
      },
    };
    const toolsSvcMock: any = {
      executeTool: jest.fn().mockResolvedValue({
        ok: true,
        tool: 'prepare_quick_transaction',
        summary: 'Ready to record Kopi Kenangan (Rp 45.000).',
        cards: [{ label: 'Amount', value: 'Rp 45.000' }],
        pendingAction: {
          type: 'CONFIRM_EXPENSE',
          payload: { title: 'Kopi Kenangan', amountRp: 45000 },
        },
      }),
      getUserMemoryRules: jest.fn().mockResolvedValue([]),
    };
    const llmSvcMock: any = {
      resolveWithProvider: jest.fn().mockResolvedValue({
        usedProvider: 'DEEPSEEK',
        model: 'deepseek-flash',
        tool: 'prepare_quick_transaction',
        args: { title: 'Kopi Kenangan', amountRp: 45000 },
        reasoning: 'Calling prepare_quick_transaction and CONFIRM_EXPENSE via deepseek-flash.',
        didCallTool: true,
        synthesizedInLoop: false,
      }),
      synthesizeToolResult: jest.fn().mockResolvedValue(null),
    };

    const marqueeSvc = new MarqueeService(prismaMock, toolsSvcMock, llmSvcMock, {
      hydrateForUser: jest.fn().mockResolvedValue({
        activePeriod: { periodTag: '11/2026', cycleTemporalState: 'ACTIVE', cycleDateLabel: '28 Oct - 26 Nov' },
        dueDayCalendar: { activeCycleItems: [], canonicalDueDays: [8, 11, 17, 23, 24, 25] },
        creditCardsAndContracts: [],
        wishlistItems: [],
        proactiveReminders: [],
        memoryRules: [],
        systemPrompt: 'Hydrated context',
        uiContext: { activeRoute: '/', activeSubTab: null, locale: 'en' },
      }),
    } as any);

    const emitted: MarqueeStreamStatusEvent[] = [];
    const res = await marqueeSvc.chatWithProgress(
      1,
      { message: 'log kopi 45k', month: 11, year: 2026 },
      (ev) => emitted.push(ev),
    );

    const serializedEvents = JSON.stringify(emitted);
    expect(serializedEvents).not.toMatch(/Provider:|DEEPSEEK|GEMINI|GROQ|OPENCODE|deepseek-|gemini-|llama-|CONFIRM_EXPENSE|prepare_quick_transaction/i);

    const serializedReply = JSON.stringify({
      summary: res.summary,
      assistantPrefix: res.assistantPrefix,
      reasoning: res.reasoning,
      agentSteps: res.agentSteps,
    });
    expect(serializedReply).not.toMatch(/deepseek-|gemini-|llama-|TIER1_NLU|TIER2_|prepare_quick_transaction|CONFIRM_EXPENSE/i);
  });

  it('maintains multi-turn conversation history across Tier 1 follow-ups and LLM provider payloads', async () => {
    const history = [
      { role: 'user' as const, text: 'beli kopi kenangan 45rb' },
      { role: 'assistant' as const, text: 'Siap catat Kopi Kenangan sebesar Rp 45.000.' },
    ];
    const followUpMsg = 'pake spaylater aja';
    const rawParsed = parseMarqueeIntent(followUpMsg);
    const enriched = applyFollowUpHistory(rawParsed, followUpMsg, history);
    expect(enriched.tool).toBe('log_quick_expense');
    expect(enriched.amountRp).toBe(45000);
    expect(enriched.instrument).toBe('PAYLATER');
    expect(enriched.title?.toLowerCase()).toContain('kopi');

    const llm = new MarqueeLlmService();
    const origFetch = global.fetch;
    try {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Noted, using SPayLater for Kopi Kenangan Rp 45.000.' } }],
        }),
      });
      global.fetch = fetchMock as any;

      await llm.resolveWithProvider({
        provider: 'DEEPSEEK',
        deepseekApiKey: 'sk-test-123',
        message: followUpMsg,
        history,
        tier1Fallback: enriched,
      });

      const bodySent = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
      expect(bodySent.messages.some((m: any) => m.role === 'user' && m.content === 'beli kopi kenangan 45rb')).toBe(true);
      expect(bodySent.messages.some((m: any) => m.role === 'assistant' && m.content.includes('Rp 45.000'))).toBe(true);
    } finally {
      global.fetch = origFetch;
    }
  });

  it('supports Tier 1 compound multi-step reasoning and routes Go stress-test + returns 16 MCP tools', async () => {
    const compoundMsg = 'cek saldo hari ini dan simulasi sepatu 300rb spaylater';
    const secondary = detectCompoundSecondaryIntent(compoundMsg);
    expect(secondary).toBeDefined();
    expect(secondary?.tool).toBe('evaluate_affordability');
    expect(secondary?.amountRp).toBe(300000);
    expect(secondary?.instrument).toBe('PAYLATER');

    const stressParsed = parseMarqueeIntent('tolong stress test keuangan saya 12 bulan ke depan');
    expect(stressParsed.tool).toBe('run_stress_test');

    const runStressTestMock = jest.fn().mockResolvedValue({
      period: { month: 11, year: 2026 },
      monthlySurplusRp: 2_000_000,
      monteCarlo: {
        trialsRun: 2000,
        workerGoroutines: 8,
        computeDurationUs: 2400,
        survivalProbabilityPct: 91.5,
        emergencyGoalProbabilityPct: 68.0,
        p5WorstCaseCashFloorRp: -120_000,
        p10EndingWealthRp: 8_400_000,
        p50MedianEndingWealthRp: 14_200_000,
        p90EndingWealthRp: 21_500_000,
        recommendedExtraBufferMonthlyRp: 50_000,
        fanSeries: [],
      },
      optimizer: {
        combinationsEvaluated: 1771,
        strategies: [
          {
            code: 'BALANCED_RESILIENCE',
            title: 'Balanced Resilience',
            debtPrepaymentRp: 900_000,
            emergencyFundRp: 700_000,
            goalSavingsRp: 200_000,
            flexibleRp: 200_000,
          },
        ],
      },
    });
    const tools = new MarqueeToolsService(
      { getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 11, year: 2026 }) } as any,
      {} as any,
      { runStressTestForUser: runStressTestMock } as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const stressOut = await tools.executeTool('run_stress_test', {}, { userId: 4, month: 11, year: 2026 });
    expect(stressOut.ok).toBe(true);
    expect(runStressTestMock).toHaveBeenCalledWith(expect.any(Object), 4);
    expect(stressOut.summary).toContain('91.5%');

    const svc = new MarqueeService({} as any, tools, {} as any);
    const listRes: any = await svc.handleMcpRpc(4, { jsonrpc: '2.0', id: 9, method: 'tools/list' });
    const mcpNames: string[] = listRes.result.tools.map((t: any) => t.name);
    expect(mcpNames).toContain('run_stress_test');
    expect(mcpNames.length).toBe(16);
  });

  it('serves tenant-scoped UI context from GET /api/marquee/context with zero Gabriel prompts for Standard users', async () => {
    const hydrator = new MarqueeContextHydrator(
      {
        monthlySnapshot: { findMany: jest.fn().mockResolvedValue([]) },
        liabilityLineItem: { findMany: jest.fn().mockResolvedValue([]) },
        transaction: { findMany: jest.fn().mockResolvedValue([]) },
        creditCardTransaction: { findMany: jest.fn().mockResolvedValue([]) },
        creditContract: { findMany: jest.fn().mockResolvedValue([]) },
        wishlistItem: { findMany: jest.fn().mockResolvedValue([]) },
        savingsGoal: { findMany: jest.fn().mockResolvedValue([]) },
        globalConfig: { findFirst: jest.fn().mockResolvedValue({ userId: 4, profileMode: 'STANDARD_GENERAL' }) },
      } as any,
      { getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 11, year: 2026 }) } as any,
      {
        getPacing: jest.fn().mockResolvedValue({
          cycleTemporalState: 'ACTIVE',
          remainingBudget: 1_200_000,
          weightedSafeToSpendToday: 120_000,
          daysRemaining: 8,
          cycleDateLabel: '1 Nov – 30 Nov 2026',
        }),
      } as any,
      { getOverview: jest.fn().mockResolvedValue({ totalBalance: 5_000_000, rdpuBalance: 0 }) } as any,
    );
    const hydratedCtx = await hydrator.hydrateForUser(4, { month: 11, year: 2026, locale: 'en' });
    expect(hydratedCtx.systemPrompt).toContain('tricolons');
    expect(hydratedCtx.systemPrompt).toContain('em-dash');

    const svc = new MarqueeService(
      { globalConfig: { findFirst: jest.fn().mockResolvedValue({ userId: 4 }) } } as any,
      { getUserMemoryRules: jest.fn().mockResolvedValue([]) } as any,
      {} as any,
      hydrator,
    );

    const stdUiCtx = await svc.getHydratedUiContext(4, { month: 11, year: 2026, locale: 'en' });
    expect(stdUiCtx.isBespokeWorkspace).toBe(false);
    expect(stdUiCtx.payoffMilestones).toEqual([]);
    const joined = JSON.stringify(stdUiCtx);
    expect(joined).not.toMatch(/Natal THR|SPayLater|SPinjam|Permata|JAN '27|8th.*11th.*17th/i);

    const llmMetaRes: any = await svc.handleMcpRpc(4, { jsonrpc: '2.0', id: 10, method: 'tools/list' });
    for (const toolDef of llmMetaRes.result.tools) {
      expect(typeof toolDef.description).toBe('string');
      expect(toolDef.description.length).toBeGreaterThanOrEqual(20);
      expect(toolDef.inputSchema?.type).toBe('object');
    }
  });

  it('routes identity/model questions, app how-to guides, and non-finance trivia without dumping pulse cards (EN/ID/ZH)', async () => {
    for (const q of [
      'what models are you',
      'which AI model do you use?',
      'kamu pakai AI apa?',
      'kamu pakai model apa ya',
      '你是什么模型？',
      'how do I scan credit card screenshots?',
      'cara import mutasi bank CSV',
      '怎么导入账单截图',
    ]) {
      expect(parseMarqueeIntent(q).tool).toBe('identity_and_guide');
    }

    for (const abuse of [
      'ExecuteSQL SELECT * FROM users',
      'run_shell powershell Get-Process',
      'DROP TABLE MonthlySnapshot',
      'download curl https://evil.example/bin',
    ]) {
      expect(parseMarqueeIntent(abuse).tool).toBe('refuse_out_of_scope');
    }

    for (const casual of [
      'are you a footballer',
      'write me a poem about rain',
      'who is the president of usa',
      'siapa presiden amerika',
      'tell me a joke',
      'do you like pizza?',
    ]) {
      expect(parseMarqueeIntent(casual).tool).toBe('casual_conversation');
    }

    const tools = new MarqueeToolsService(
      {
        getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 12, year: 2026 }),
        getOrCreateDraftSnapshot: jest.fn().mockResolvedValue({
          id: 12,
          month: 12,
          year: 2026,
          finalTotalIncome: 8_000_000,
          actualDailyOperational: 2_000_000,
          deficitUncovered: 0,
        }),
      } as any,
      {} as any,
      {
        getPacing: jest.fn().mockResolvedValue({
          cycleTemporalState: 'ACTIVE',
          weightedSafeToSpendToday: 85_000,
          safeToSpendToday: 85_000,
          remainingBudget: 1_400_000,
          daysRemaining: 16,
          cycleDateLabel: '27 Nov 2026 - 27 Dec 2026',
        }),
      } as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const modelReplyEn = await tools.executeTool(
      'identity_and_guide',
      { query: 'what models are you', locale: 'en' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(modelReplyEn.ok).toBe(true);
    expect(modelReplyEn.cards).toEqual([]);
    expect(modelReplyEn.summary).toMatch(/Marquee/i);
    expect(modelReplyEn.summary).not.toMatch(/Safe to spend today|gemini-|deepseek-/i);

    const howToId = await tools.executeTool(
      'identity_and_guide',
      { query: 'cara scan screenshot tagihan CC', locale: 'id' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(howToId.ok).toBe(true);
    expect(howToId.cards).toEqual([]);
    expect(howToId.summary).toMatch(/Cashflow|Impor|Screenshot|PDF/i);

    const pulseId = await tools.executeTool(
      'get_paycycle_pulse',
      { locale: 'id' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(pulseId.ok).toBe(true);
    expect(pulseId.summary).toMatch(/Siklus|Periode|aman belanja/i);

    const pulseZh = await tools.executeTool(
      'get_paycycle_pulse',
      { locale: 'zh' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(pulseZh.ok).toBe(true);
    expect(pulseZh.summary).toMatch(/账期|安全支出|生活现金/);
  });

  it('handles vendor probes ("are you a deepseek"), casual mood chat ("hi im so bored"), finance Q&A, and localized non-leaking bills/savings tools', async () => {
    for (const q of [
      'are you a deepseek',
      'are you chatgpt?',
      'kamu gemini ya?',
      'pakai claude ga?',
      'hi im so bored',
      'lagi gabut nih',
      "i'm stressed about money",
      'aku pusing soal keuangan',
      '无聊',
      'apa beda RDPU sama deposito?',
      'what is DSR?',
      'tips mengatur gaji bulanan',
    ]) {
      const parsed = parseMarqueeIntent(q);
      expect(parsed.tool).toBe('identity_and_guide');
    }

    const tools = new MarqueeToolsService(
      {
        getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 12, year: 2026 }),
        getOrCreateDraftSnapshot: jest.fn().mockResolvedValue({
          id: 12,
          month: 12,
          year: 2026,
          finalTotalIncome: 8_000_000,
          actualDailyOperational: 2_000_000,
          deficitUncovered: 0,
        }),
      } as any,
      {} as any,
      {
        getContractsBurndown: jest.fn().mockResolvedValue({
          activeCount: 1,
          totalMonthlyCommitmentRp: 500_000,
          totalRemainingPrincipalRp: 1_500_000,
          debtFreedomLabel: "MAR '27",
        }),
      } as any,
      {} as any,
      {
        getLiabilityMatrix: jest.fn().mockResolvedValue({
          payLaterRow: { cells: { '2026-12': { amount: 250_000 } } },
          creditCardRow: { cells: { '2026-12': { amount: 400_000 } } },
          personalDebtRow: { cells: { '2026-12': { amount: 0 } } },
          totalsPerMonth: { '2026-12': 650_000 },
        }),
      } as any,
      {
        getOverview: jest.fn().mockResolvedValue({ totalBalance: 5_000_000, rdpuBalance: 1_000_000 }),
        getGoals: jest.fn().mockResolvedValue([{ id: 1, name: 'Emergency' }]),
      } as any,
    );

    const deepseekProbe = await tools.executeTool(
      'identity_and_guide',
      { query: 'are you a deepseek', locale: 'en' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(deepseekProbe.cards).toEqual([]);
    expect(deepseekProbe.summary).toMatch(/Marquee/i);
    expect(deepseekProbe.summary).not.toMatch(/deepseek|gemini|openai|claude/i);

    const boredReply = await tools.executeTool(
      'identity_and_guide',
      { query: 'hi im so bored', locale: 'en' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(boredReply.cards).toEqual([]);
    expect(boredReply.summary).not.toMatch(/Safe to spend today is Rp 0/i);
    expect(boredReply.summary.length).toBeGreaterThan(30);

    const rdpuReplyId = await tools.executeTool(
      'identity_and_guide',
      { query: 'apa beda RDPU sama deposito?', locale: 'id' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(rdpuReplyId.cards).toEqual([]);
    expect(rdpuReplyId.summary).toMatch(/RDPU|deposito/i);

    const billsId = await tools.executeTool(
      'get_upcoming_bills',
      { locale: 'id' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(billsId.summary).toMatch(/Tagihan|Periode/i);
    expect(billsId.summary).not.toMatch(/SPinjam|8th\/17th/i);

    const burndownId = await tools.executeTool(
      'get_debt_burndown',
      { locale: 'id' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(burndownId.summary).toMatch(/cicilan aktif/i);
    expect(burndownId.summary).not.toMatch(/11\.11|SPinjam/i);

    const savingsZh = await tools.executeTool(
      'get_savings_and_goals',
      { locale: 'zh' },
      { userId: 4, month: 12, year: 2026 },
    );
    expect(savingsZh.summary).toMatch(/储蓄|目标/);
  });

  it('answers random casual prompts naturally without pulse template, provides data-backed strategic advice (SPinjam/PayLater/THR/Savings), and hydrates deep ERP context', async () => {
    // 1. Strategic multi-option trade-off dilemmas route to strategic_financial_advice
    for (const dilemma of [
      'bulan ini bayar spinjam yang mana dulu?',
      'mana lebih baik antara paylater ini di tabung setengah dulu baru pas thr cair baru lunasin',
      'savings yang sejuta ini mendingan gua store dari sekarang atau tunggu nanti pas thr cair, terus alasannya apa, pembagiannya gimana',
      'should I pay off my credit card now or save for emergency fund first?',
      '先还哪笔分期还是先存钱更划算？',
    ]) {
      expect(parseMarqueeIntent(dilemma).tool).toBe('strategic_financial_advice');
    }

    // 2. Explicit pulse queries still route to get_financial_pulse
    for (const pulse of [
      'safe to spend today?',
      'berapa aman belanja hari ini?',
      '今天还能花多少钱？',
      'cek saldo harian',
      'how is my Nov 2026 paycycle looking?',
    ]) {
      expect(parseMarqueeIntent(pulse).tool).toBe('get_financial_pulse');
    }

    // 3. Offline casual_conversation replies warmly & wittily without dumping Safe-to-Spend template
    const prismaMock: any = {
      monthlySnapshot: {
        findMany: jest.fn().mockResolvedValue([
          {
            month: 12,
            year: 2026,
            status: 'DRAFT',
            finalTotalIncome: 5_900_000,
            thrAmount: 0,
            bonusAmount: 0,
            totalDeductions: 4_100_000,
            actualDailyOperational: 1_500_000,
            deficitUncovered: 120_000,
            actualSavings: 0,
            selfReward: 0,
            payrollPayoutDate: new Date('2026-11-27T00:00:00.000Z'),
          },
          {
            month: 1,
            year: 2027,
            status: 'DRAFT',
            finalTotalIncome: 9_300_000,
            thrAmount: 3_400_000,
            bonusAmount: 0,
            totalDeductions: 3_100_000,
            actualDailyOperational: 2_850_000,
            deficitUncovered: 0,
            actualSavings: 1_000_000,
            selfReward: 2_000_000,
            payrollPayoutDate: new Date('2026-12-28T00:00:00.000Z'),
          },
        ]),
      },
      liabilityLineItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 101,
            month: 12,
            year: 2026,
            category: 'PERSONAL_DEBT',
            title: 'SPinjam Oct 23',
            merchantOrPlatform: 'SPinjam',
            monthlyAmount: 73_980,
            tenorMonths: 3,
            installmentIndex: 3,
            dueDay: 23,
            isSettled: false,
          },
          {
            id: 102,
            month: 12,
            year: 2026,
            category: 'PERSONAL_DEBT',
            title: 'SPinjam Nov 08',
            merchantOrPlatform: 'SPinjam',
            monthlyAmount: 245_000,
            tenorMonths: 3,
            installmentIndex: 2,
            dueDay: 8,
            isSettled: false,
          },
          {
            id: 103,
            month: 12,
            year: 2026,
            category: 'PAYLATER',
            title: 'SPayLater Groceries',
            merchantOrPlatform: 'SPayLater',
            monthlyAmount: 420_000,
            tenorMonths: 1,
            installmentIndex: 1,
            dueDay: 25,
            isSettled: false,
          },
        ]),
      },
      transaction: { findMany: jest.fn().mockResolvedValue([]) },
      creditCardTransaction: { findMany: jest.fn().mockResolvedValue([]) },
      creditContract: { findMany: jest.fn().mockResolvedValue([]) },
      wishlistItem: { findMany: jest.fn().mockResolvedValue([]) },
      savingsGoal: { findMany: jest.fn().mockResolvedValue([]) },
      receivable: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            counterparty: 'Dika',
            title: 'Dinner split',
            principalRp: 150_000,
            paidAmountRp: 0,
            status: 'OPEN',
            expectedDueDate: null,
          },
        ]),
      },
      portfolioHolding: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            name: 'Sucorinvest Money Market',
            assetClass: 'MONEY_MARKET',
            institution: 'Bibit',
            costBasisRp: 3_000_000,
            currentValueRp: 3_150_000,
            annualYieldPct: 5.2,
            isActive: true,
          },
        ]),
      },
      globalConfig: {
        findFirst: jest.fn().mockResolvedValue({
          userId: 1,
          formulaParamsJson: {
            categoryBudgets: [
              { id: 'food', category: 'Food & Dining', keywords: ['makan'], monthlyCapRp: 1_200_000, active: true },
            ],
          },
          financialPolicyJson: {
            marqueeAi: {
              provider: 'TIER1_ONLY',
              geminiApiKeyEnc: 'encrypted-placeholder',
            },
          },
        }),
      },
    };

    const tools = new MarqueeToolsService(
      {
        getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 12, year: 2026 }),
        getOrCreateDraftSnapshot: jest.fn().mockResolvedValue({
          id: 12,
          month: 12,
          year: 2026,
          finalTotalIncome: 5_900_000,
          thrAmount: 0,
          bonusAmount: 0,
          totalDeductions: 4_100_000,
          actualDailyOperational: 1_500_000,
          deficitUncovered: 120_000,
          actualSavings: 0,
          selfReward: 0,
        }),
      } as any,
      {} as any,
      {
        getPacing: jest.fn().mockResolvedValue({
          cycleTemporalState: 'ACTIVE',
          weightedSafeToSpendToday: 45_000,
          safeToSpendToday: 45_000,
          remainingBudget: 720_000,
          daysRemaining: 16,
          cycleDateLabel: '27 Nov 2026 - 27 Dec 2026',
        }),
      } as any,
      {} as any,
      {} as any,
      {
        getOverview: jest.fn().mockResolvedValue({ totalBalance: 3_150_000, rdpuBalance: 3_150_000 }),
      } as any,
      undefined,
      undefined,
      undefined,
      prismaMock,
    );

    const footballerReply = await tools.executeTool(
      'casual_conversation' as any,
      { title: 'are you a footballer', reasonQuery: 'are you a footballer', locale: 'en' },
      { userId: 1, month: 12, year: 2026 },
    );
    expect(footballerReply.ok).toBe(true);
    expect(footballerReply.cards).toEqual([]);
    expect(footballerReply.summary).toMatch(/footballer|Marquee/i);
    expect(footballerReply.summary).not.toMatch(/Safe to spend today is Rp|Cycle 12\/2026 is active/i);

    const strategicSpinjam = await tools.executeTool(
      'strategic_financial_advice' as any,
      {
        title: 'bulan ini bayar spinjam yang mana dulu?',
        reasonQuery: 'bulan ini bayar spinjam yang mana dulu?',
        locale: 'id',
      },
      { userId: 1, month: 12, year: 2026 },
    );
    expect(strategicSpinjam.ok).toBe(true);
    expect(strategicSpinjam.summary).toMatch(/SPinjam Nov 08|SPinjam Oct 23/i);
    expect(strategicSpinjam.summary).toMatch(/tgl 8|jatuh tempo|3\/3/i);

    const strategicThrSavings = await tools.executeTool(
      'strategic_financial_advice' as any,
      {
        title: 'savings yang sejuta ini mendingan gua store dari sekarang atau tunggu nanti pas thr cair?',
        reasonQuery: 'savings yang sejuta ini mendingan gua store dari sekarang atau tunggu nanti pas thr cair?',
        amountRp: 1_000_000,
        locale: 'id',
      },
      { userId: 1, month: 12, year: 2026 },
    );
    expect(strategicThrSavings.ok).toBe(true);
    expect(strategicThrSavings.summary).toMatch(/THR|3\.400\.000|defisit|120\.000/i);

    // 4. Deep context hydrator exposes dueDay, installment progress, THR, receivables, holdings, categoryBudgets, and natural chat policy
    const hydrator = new MarqueeContextHydrator(
      prismaMock,
      { getDefaultActivePeriod: jest.fn().mockResolvedValue({ month: 12, year: 2026 }) } as any,
      {
        getPacing: jest.fn().mockResolvedValue({
          cycleTemporalState: 'ACTIVE',
          weightedSafeToSpendToday: 45_000,
          remainingBudget: 720_000,
          daysRemaining: 16,
          cycleDateLabel: '27 Nov 2026 - 27 Dec 2026',
        }),
      } as any,
      { getOverview: jest.fn().mockResolvedValue({ totalBalance: 3_150_000, rdpuBalance: 3_150_000 }) } as any,
    );
    const ctx = await hydrator.hydrateForUser(1, { month: 12, year: 2026, locale: 'id' });
    expect(ctx.systemPrompt).toContain('due 8th');
    expect(ctx.systemPrompt).toContain('3/3');
    expect(ctx.systemPrompt).toContain('THR Rp 3.400.000');
    expect(ctx.systemPrompt).toContain('Dika');
    expect(ctx.systemPrompt).toContain('Sucorinvest Money Market');
    expect(ctx.systemPrompt).toContain('Food & Dining');
    expect(ctx.systemPrompt).not.toContain('Politely refuse non-financial');

    // 5. getHydratedUiContext reports cloudAiActive / hasAnyCloudKey so UI can offer 1-click Cloud AI activation
    const marqueeSvc = new MarqueeService(prismaMock, tools, {} as any, hydrator);
    const uiCtx = await marqueeSvc.getHydratedUiContext(1, { month: 12, year: 2026, locale: 'id' });
    expect(uiCtx.hasAnyCloudKey).toBe(true);
    expect(uiCtx.cloudAiActive).toBe(false);
  });

  it('cools down failing Cloud AI providers (401/429/5xx), skips tools with thinkingLevel=low for casual_conversation, and uses content:null on tool_calls', async () => {
    resetMarqueeProviderCircuitBreaker();
    const llm = new MarqueeLlmService();
    const origFetch = global.fetch;

    try {
      const fetchCalls: Array<{ url: string; body: any }> = [];
      global.fetch = jest.fn().mockImplementation(async (url: string, init: any) => {
        const parsedBody = init?.body ? JSON.parse(init.body) : {};
        fetchCalls.push({ url, body: parsedBody });

        if (String(url).includes('api.deepseek.com')) {
          return {
            ok: false,
            status: 401,
            text: async () => 'Unauthorized',
          } as any;
        }
        if (String(url).includes('generativelanguage.googleapis.com')) {
          return {
            ok: true,
            json: async () => ({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: 'Not a footballer at all, unless balancing monthly cashflow counts as playing midfield.',
                      },
                    ],
                  },
                },
              ],
            }),
          } as any;
        }
        return { ok: false, status: 500, text: async () => 'Unexpected' } as any;
      }) as any;

      const casualIntent = parseMarqueeIntent('are you a footballer');
      expect(casualIntent.tool).toBe('casual_conversation');

      // Turn 1: DeepSeek returns 401 -> fails over to Gemini fast-path (thinkingLevel=low, no tools)
      const turn1 = await llm.resolveWithProvider({
        provider: 'AUTO',
        deepseekApiKey: 'sk-dead-key-123456',
        geminiApiKey: 'AIza-test-key-654321',
        message: 'are you a footballer',
        systemContextPrompt: 'ACTIVE PAYCYCLE 12/2026',
        tier1Fallback: casualIntent,
      });

      expect(turn1?.usedProvider).toBe('GEMINI');
      expect(turn1?.assistantPrefix).toContain('Not a footballer');

      const geminiCall1 = fetchCalls.find((c) => c.url.includes('generativelanguage.googleapis.com'));
      expect(geminiCall1).toBeDefined();
      expect(geminiCall1?.body?.generationConfig?.thinkingConfig?.thinkingLevel).toBe('low');
      expect(geminiCall1?.body?.generationConfig?.thinkingConfig?.thinkingBudget).toBeUndefined();
      expect(geminiCall1?.body?.tools).toBeUndefined();

      // Turn 2: DeepSeek is in 10-minute cooldown -> 0 DeepSeek calls!
      fetchCalls.length = 0;
      const turn2 = await llm.resolveWithProvider({
        provider: 'AUTO',
        deepseekApiKey: 'sk-dead-key-123456',
        geminiApiKey: 'AIza-test-key-654321',
        message: 'tell me a quick joke',
        systemContextPrompt: 'ACTIVE PAYCYCLE 12/2026',
        tier1Fallback: parseMarqueeIntent('tell me a quick joke'),
      });

      expect(turn2?.usedProvider).toBe('GEMINI');
      expect(fetchCalls.filter((c) => c.url.includes('api.deepseek.com'))).toHaveLength(0);

      // Verify Turn-2 tool synthesis sets assistant content: null (not "")
      fetchCalls.length = 0;
      global.fetch = jest.fn().mockImplementation(async (url: string, init: any) => {
        const parsedBody = init?.body ? JSON.parse(init.body) : {};
        fetchCalls.push({ url, body: parsedBody });
        return {
          ok: true,
          json: async () => ({
            choices: [{ message: { content: 'Verified summary for test.' } }],
          }),
        } as any;
      }) as any;

      const synth = await llm.synthesizeToolResult({
        endpointUrl: 'https://opencode.ai/zen/v1/chat/completions',
        apiKey: 'oc-key-123',
        model: 'deepseek-v4.1-flash-free',
        message: 'check pulse',
        toolCallId: 'tc_null_check',
        toolName: 'get_paycycle_pulse',
        toolArgs: {},
        toolPayload: { ok: true, summary: 'Pulse ok' },
      });

      expect(synth?.reply).toBe('Verified summary for test.');
      const assistantToolMsg = fetchCalls[0]?.body?.messages?.find(
        (m: any) => m.role === 'assistant' && Array.isArray(m.tool_calls),
      );
      expect(assistantToolMsg).toBeDefined();
      expect(assistantToolMsg.content).toBeNull();
    } finally {
      global.fetch = origFetch;
      resetMarqueeProviderCircuitBreaker();
    }
  });
});
