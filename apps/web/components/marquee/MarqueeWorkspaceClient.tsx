"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Send, Settings2, Trash2 } from "lucide-react";
import { MarqueeRobotAvatar } from "@/components/primitives/MarqueeRobotAvatar";
import {
  MarqueeChatResponse,
  MarqueeMemoryRule,
  MarqueeStreamStatusEvent,
  MarqueeUiContextResponse,
  deleteMarqueeMemory,
  fetchMarqueeMemory,
  fetchMarqueeUiContext,
  sendMarqueeChat,
  sendMarqueeChatStream,
  updateMarqueeConfig,
} from "@/lib/api";
import { usePeriod } from "@/context/PeriodContext";
import { useLanguage } from "@/context/LanguageContext";
import { MarqueeResponseCards, MarqueeTypingBubble } from "./MarqueeResponseCards";

interface WorkspaceTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: MarqueeChatResponse;
}

type ExampleGroup = { label: string; prompts: string[] };

function getExampleGroups(
  isBespoke: boolean,
  locale: "en" | "id" | "zh",
): ExampleGroup[] {
  if (isBespoke) {
    if (locale === "id") {
      return [
        {
          label: "Cek Siklus & Stress Test",
          prompts: [
            "Aman belanja berapa hari ini?",
            "Stress test keuangan 12 bulan",
            "Dompet saya ada 350rb aman?",
          ],
        },
        {
          label: "Catat Cepat & Cut-Off",
          prompts: [
            "Catat kopi kenangan 34rb cash",
            "Catat spaylater sepatu 900rb 3x",
            "Ingat kalau beli kopi catat ke SPayLater",
          ],
        },
        {
          label: "Strategi THR, Cicilan & Cari",
          prompts: [
            "Bagi bonus THR 3.8jt bulan ini",
            "Cari histori beli kopi bulan ini",
            "Lebih baik bayar SPinjam yang mana dulu?",
          ],
        },
      ];
    }
    if (locale === "zh") {
      return [
        {
          label: "日常额度与压力测试",
          prompts: [
            "今天还能安全花费多少？",
            "运行 12 个月现金流压力测试",
            "现在额外花 350k 安全吗？",
          ],
        },
        {
          label: "快速记账与截账日",
          prompts: [
            "记录买咖啡 34rb 现金",
            "记录先享后付买鞋 900rb 分 3 期",
            "记住以后买咖啡默认记为先享后付",
          ],
        },
        {
          label: "奖金分配与账本检索",
          prompts: [
            "规划本月 3.8jt 奖金分配",
            "搜索本月买咖啡的历史记录",
            "本月优先还哪笔 SPinjam 更划算？",
          ],
        },
      ];
    }
    return [
      {
        label: "Paycycle Pulse & Variance",
        prompts: [
          "Safe to spend today?",
          "Stress test keuangan 12 bulan",
          "Dompet saya ada 350rb aman?",
        ],
      },
      {
        label: "Quick-Capture & Cutoff Routing",
        prompts: [
          "Log kopi kenangan 34k",
          "Catat spaylater sepatu 900rb 3x",
          "Ingat kalau beli kopi catat ke SPayLater",
        ],
      },
      {
        label: "THR Split, Debt & History Search",
        prompts: [
          "Split my 3.8jt Natal THR bonus",
          "Cari histori beli kopi bulan ini",
          "Check today's pace & simulate 300rb shoes on SPayLater",
        ],
      },
    ];
  }

  if (locale === "id") {
    return [
      {
        label: "Pacing Harian & Stress Test",
        prompts: [
          "Batas aman belanja hari ini berapa?",
          "Uji ketahanan arus kas 12 bulan",
          "Cek progres tabungan & target saya",
        ],
      },
      {
        label: "Catat Pengeluaran & Tagihan",
        prompts: [
          "Catat kopi 45rb cash",
          "Tinjau tagihan jatuh tempo bulan ini",
          "Ingat kalau beli kopi catat ke Cash",
        ],
      },
      {
        label: "Pecah Bonus & Cari Riwayat",
        prompts: [
          "Pecah bonus 3jt saya secara proporsional",
          "Cari riwayat pengeluaran terbaru",
          "Halo Marquee, apa saja yang bisa kamu bantu?",
        ],
      },
    ];
  }
  if (locale === "zh") {
    return [
      {
        label: "每日花销节奏与压力测试",
        prompts: [
          "今天的安全花费额度是多少？",
          "运行 12 个月现金流压力测试",
          "查看我的储蓄进度与目标",
        ],
      },
      {
        label: "快速记账与账单检查",
        prompts: [
          "记录咖啡 45k 现金",
          "查看本月即将到期的账单",
          "记住以后买咖啡默认记为现金",
        ],
      },
      {
        label: "奖金分配与历史搜索",
        prompts: [
          "按比例分配我的 3jt 奖金",
          "搜索近期消费记录",
          "你好 Marquee，你能帮我做什么？",
        ],
      },
    ];
  }
  return [
    {
      label: "Daily Pacing & Stress Test",
      prompts: [
        "Safe to spend today?",
        "Run 12-month cashflow stress test",
        "Check my savings progress & goals",
      ],
    },
    {
      label: "Quick Expense & Bill Capture",
      prompts: [
        "Log coffee 45k cash",
        "Review upcoming bills this month",
        "Remember coffee purchases use Cash",
      ],
    },
    {
      label: "Bonus Split & History Search",
      prompts: [
        "Split my 3jt bonus",
        "Search recent spending history",
        "Hi Marquee, what can you help with?",
      ],
    },
  ];
}

export function MarqueeWorkspaceClient() {
  const { month, year, refreshPeriod } = usePeriod();
  const { locale } = useLanguage();

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState<MarqueeStreamStatusEvent | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [turns, setTurns] = useState<WorkspaceTurn[]>([]);
  const [memoryRules, setMemoryRules] = useState<MarqueeMemoryRule[]>([]);
  const [confirmedPulse, setConfirmedPulse] = useState(false);
  const [contextData, setContextData] = useState<MarqueeUiContextResponse | null>(null);
  const [activatingCloud, setActivatingCloud] = useState(false);

  const handleEnableCloudAi = async () => {
    if (activatingCloud) return;
    setActivatingCloud(true);
    try {
      const updated = await updateMarqueeConfig({ provider: "AUTO" });
      if (updated) {
        const refreshed = await fetchMarqueeUiContext(month, year, locale);
        if (refreshed) setContextData(refreshed);
      }
    } finally {
      setActivatingCloud(false);
    }
  };

  const reloadMemory = async () => {
    const rules = await fetchMarqueeMemory();
    setMemoryRules(rules);
  };

  useEffect(() => {
    void reloadMemory();
  }, []);

  useEffect(() => {
    let active = true;
    void fetchMarqueeUiContext(month, year, locale).then((ctx) => {
      if (active && ctx) setContextData(ctx);
    });
    return () => {
      active = false;
    };
  }, [month, year, locale]);

  const periodTag = `${String(month).padStart(2, "0")}/${year}`;

  const handleSend = async (customText?: string) => {
    const msg = (customText ?? input).trim();
    if (!msg || sending) return;

    setTurns((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: msg }]);
    if (!customText) setInput("");
    setSending(true);
    setLiveStatus({
      type: "status",
      phase: "THINKING",
      label: locale === "id" ? "Sedang berpikir..." : locale === "zh" ? "正在思考..." : "Thinking...",
      detail: locale === "id" ? "Membaca permintaan & konteks siklus" : locale === "zh" ? "正在解析指令与当前账期" : "Reading prompt & active cycle",
      timestamp: new Date().toISOString(),
    });

    try {
      const historySnapshot = turns
        .slice(-8)
        .map((t) => ({ role: t.role, text: t.text }));
      const res = await sendMarqueeChatStream(
        {
          message: msg,
          month,
          year,
          locale,
          activeRoute: "/marquee",
          history: historySnapshot,
        },
        (ev) => setLiveStatus(ev),
      );
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res?.summary || "No response from Marquee service.",
          response: res ?? undefined,
        },
      ]);
      void reloadMemory();
    } finally {
      setSending(false);
      setLiveStatus(null);
    }
  };

  const handleConfirm = async (turnId: string, res: MarqueeChatResponse) => {
    if (!res.pendingAction) return;
    setConfirmingId(turnId);
    try {
      const committed = await sendMarqueeChat({
        message: res.summary,
        confirm: true,
        pendingAction: res.pendingAction,
        month,
        year,
        locale,
        activeRoute: "/marquee",
      });
      if (committed) {
        setTurns((prev) => [
          ...prev,
          {
            id: `c-${Date.now()}`,
            role: "assistant",
            text: committed.summary,
            response: committed,
          },
        ]);
        refreshPeriod();
        setConfirmedPulse(true);
        setTimeout(() => setConfirmedPulse(false), 2200);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("erp:data-mutated"));
        }
      }
    } finally {
      setConfirmingId(null);
    }
  };

  const robotState = confirmedPulse
    ? "confirmed"
    : confirmingId || liveStatus?.phase === "ANALYZING"
      ? "analyzing"
      : sending
        ? "thinking"
        : "idle";

  const exampleGroups = getExampleGroups(
    Boolean(contextData?.isBespokeWorkspace),
    locale,
  );

  return (
    <div className="space-y-6 w-full max-w-full pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <MarqueeRobotAvatar state={robotState} size={36} className="mt-0.5" />
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-sans text-text-tertiary">
              <span>
                {locale === "id"
                  ? "Asisten Keuangan Terhubung Ledger"
                  : locale === "zh"
                    ? "实时账本财务助手"
                    : "Context-Hydrated Financial Co-Pilot"}
                {" · "}
                <span className="font-mono tabular-nums">{periodTag}</span>
              </span>
              {contextData?.cloudAiActive ? (
                <span className="inline-flex items-center gap-1 text-delta-positive font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-delta-positive" aria-hidden="true" />
                  {locale === "id" ? "AI Cloud Aktif" : locale === "zh" ? "云端 AI 已启用" : "Cloud AI Active"}
                </span>
              ) : contextData?.hasAnyCloudKey ? (
                <button
                  type="button"
                  data-compact="true"
                  disabled={activatingCloud}
                  onClick={() => void handleEnableCloudAi()}
                  className="text-delta-positive hover:underline font-medium cursor-pointer disabled:opacity-50"
                >
                  {activatingCloud
                    ? locale === "id"
                      ? "Mengaktifkan..."
                      : locale === "zh"
                        ? "启用中..."
                        : "Enabling..."
                    : locale === "id"
                      ? "Aktifkan AI Cloud"
                      : locale === "zh"
                        ? "启用云端 AI"
                        : "Enable Cloud AI"}
                </button>
              ) : null}
              {sending && (
                <span className="text-caution">· {liveStatus?.label || "Thinking..."}</span>
              )}
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-text-primary mt-0.5">
              {locale === "id"
                ? "Marquee Asisten Keuangan"
                : locale === "zh"
                  ? "Marquee 财务助手"
                  : "Marquee Financial Co-Pilot"}
            </h1>
            <p className="text-xs font-sans text-text-secondary mt-1">
              {locale === "id"
                ? "Diskusikan prioritas cicilan, strategi tabungan & THR, catat pengeluaran cepat, atau obrolan santai dalam Bahasa Indonesia, English, maupun 中文."
                : locale === "zh"
                  ? "支持中文、英文与印尼语：分析分期还款优先级、储蓄与奖金规划、快速记账、账单模拟或自然对话。"
                  : "Ask strategic questions about payoff order, savings & bonus timing, log bills, check cutoff rules, or chat naturally in English, Bahasa Indonesia, or Chinese."}
            </p>
          </div>
        </div>

        <Link
          href="/preferences?sub=ai"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-border bg-surface hover:bg-surface-hover text-xs font-sans font-medium text-text-primary"
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>
            {locale === "id"
              ? "Pengaturan AI"
              : locale === "zh"
                ? "AI 设置"
                : "AI Provider Settings"}
          </span>
        </Link>
      </div>

      {/* Intentional Asymmetric 12-Column Workstation: 8-col Conversation Canvas + 4-col Hydrated Ledger Context Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 min-w-0 space-y-4">
          <div className="rounded-lg border border-border bg-surface p-5 space-y-4">
            <div className="space-y-3 min-h-[280px] max-h-[540px] overflow-y-auto pr-1">
              {turns.length === 0 ? (
                <div className="space-y-4 py-4">
                  <div className="text-xs font-sans text-text-secondary">
                    {locale === "id"
                      ? `Pilih contoh pertanyaan di bawah atau ketik langsung. Setiap sesi otomatis membaca siklus ${periodTag}, jadwal jatuh tempo, tagihan, dan target tabungan Anda.`
                      : locale === "zh"
                        ? `点击下方示例或直接提问。每次对话都会实时关联 ${periodTag} 账期状态、到期日历与储蓄目标。`
                        : `Choose a prompt below or type naturally. Every turn hydrates your live ${periodTag} paycycle state, due-day calendar, and installment milestones before responding.`}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border-subtle border-y border-border-subtle py-3 gap-3">
                    {exampleGroups.map((grp, idx) => (
                      <div
                        key={grp.label}
                        className={idx === 0 ? "md:pr-3" : idx === 1 ? "md:px-3 pt-3 md:pt-0" : "md:pl-3 pt-3 md:pt-0"}
                      >
                        <div className="text-[11px] font-sans font-medium text-text-tertiary mb-2">
                          {grp.label}
                        </div>
                        <div className="space-y-1.5">
                          {grp.prompts.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => void handleSend(p)}
                              className="w-full text-left px-2.5 py-1.5 rounded border border-border-subtle bg-canvas/70 hover:border-border-strong text-xs font-sans text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {turns.map((turn) => (
                    <div
                      key={turn.id}
                      className={`marquee-msg-enter rounded-lg px-4 py-3 space-y-2 ${
                        turn.role === "user"
                          ? "border border-border bg-surface ml-10"
                          : "border border-border-subtle/80 bg-surface-subtle/40 mr-6"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-sans font-medium text-text-tertiary">
                        <span className="inline-flex items-center gap-1.5">
                          {turn.role === "assistant" && (
                            <MarqueeRobotAvatar state="idle" size={16} />
                          )}
                          <span>
                            {turn.role === "user"
                              ? locale === "id"
                                ? "Anda"
                                : locale === "zh"
                                  ? "你"
                                  : "You"
                              : "Marquee"}
                          </span>
                        </span>
                        {turn.response?.hydratedContext?.periodTag && (
                          <span className="font-mono tabular-nums text-[10px] text-text-tertiary/80">
                            {turn.response.hydratedContext.periodTag}
                          </span>
                        )}
                      </div>
                      {turn.response ? (
                        <MarqueeResponseCards
                          response={turn.response}
                          busyConfirm={confirmingId === turn.id}
                          onConfirm={(r) => void handleConfirm(turn.id, r)}
                        />
                      ) : (
                        <div className="text-xs font-sans text-text-primary">{turn.text}</div>
                      )}
                    </div>
                  ))}
                  {sending && (
                    <MarqueeTypingBubble status={liveStatus} robotState={robotState} />
                  )}
                </>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="pt-3 border-t border-border-subtle flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  locale === "id"
                    ? "Tanya strategi cicilan/THR, catat pengeluaran, atau ngobrol langsung..."
                    : locale === "zh"
                      ? "询问还款策略、储蓄计划、快速记账或直接对话..."
                      : "Ask payoff or savings strategy, log an expense, or chat naturally..."
                }
                className="flex-1 bg-canvas border border-border rounded px-3.5 py-2.5 text-xs font-sans text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="px-4 py-2.5 rounded erp-btn-primary hover:opacity-90 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5 text-xs font-sans font-medium"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sending
                    ? locale === "id"
                      ? "Memproses..."
                      : locale === "zh"
                        ? "处理中..."
                        : "Running..."
                    : locale === "id"
                      ? "Kirim"
                      : locale === "zh"
                        ? "发送"
                        : "Send"}
                </span>
              </button>
            </form>
          </div>
        </div>

        {/* Right 4-Column Hydrated Ledger & Paycycle Domain Reference Rail */}
        <aside className="lg:col-span-4 min-w-0 xl:sticky xl:top-6 rounded-lg border border-border bg-surface p-5 space-y-4 text-xs">
          <div className="border-b border-border-subtle pb-3">
            <div className="text-[11px] font-sans font-medium text-text-tertiary">
              {locale === "id"
                ? "Konteks Ledger Aktif"
                : locale === "zh"
                  ? "实时账本上下文"
                  : "Hydrated Ledger Context"}
            </div>
            <h2 className="text-sm font-semibold text-text-primary mt-0.5">
              {locale === "id"
                ? `Siklus & Jadwal Aktif (${contextData?.cycleDateLabel || periodTag})`
                : locale === "zh"
                  ? `当前账期与日程 (${contextData?.cycleDateLabel || periodTag})`
                  : `Active Cycle & Schedule (${contextData?.cycleDateLabel || periodTag})`}
            </h2>
          </div>

          <div className="divide-y divide-border-subtle">
            <div className="py-2.5 space-y-1">
              <div className="text-[11px] font-sans font-medium text-text-tertiary">
                {locale === "id" ? "Jadwal Gajian" : locale === "zh" ? "发薪日程" : "Payday Schedule"}
              </div>
              <div className="text-text-secondary font-sans leading-relaxed">
                {contextData?.paydayRules || "Standard monthly cycle schedule"}
              </div>
            </div>

            <div className="py-2.5 space-y-1">
              <div className="text-[11px] font-sans font-medium text-text-tertiary">
                {locale === "id"
                  ? "Jatuh Tempo & Cutoff"
                  : locale === "zh"
                    ? "到期日与截账规则"
                    : "Due-Day & Cutoff Calendar"}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-text-primary">
                {locale === "id" ? "Tgl jatuh tempo:" : locale === "zh" ? "到期日:" : "Due days:"}{" "}
                {(contextData?.canonicalDueDays ?? [1, 15, 25]).join(" · ")}
              </div>
              <div className="text-[11px] font-sans text-text-tertiary">
                {contextData?.cutoffRules ||
                  (locale === "id"
                    ? "Aturan cut-off siklus sinkron dengan konfigurasi Anda"
                    : locale === "zh"
                      ? "账单截账规则已与系统配置同步"
                      : "Cycle cutoff rules synced with your configuration")}
              </div>
            </div>

            <div className="py-2.5 space-y-1">
              <div className="text-[11px] font-sans font-medium text-text-tertiary">
                {locale === "id" ? "Target Pelunasan" : locale === "zh" ? "结清里程碑" : "Payoff Milestones"}
              </div>
              {contextData?.payoffMilestones && contextData.payoffMilestones.length > 0 ? (
                <ul className="space-y-1 text-[11px] text-text-secondary font-sans">
                  {contextData.payoffMilestones.map((m, i) => (
                    <li key={`${m.periodLabel ?? m.period ?? i}-${m.event ?? m.label ?? i}`}>
                      <span className="font-mono tabular-nums text-text-primary">{m.periodLabel ?? m.period ?? "Milestone"}</span>
                      {" · "}
                      <span>{m.event ?? m.label ?? ""}</span>
                      {typeof m.debtClearPct === "number" ? ` (${m.debtClearPct}%)` : ""}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[11px] font-sans text-text-tertiary">
                  {locale === "id"
                    ? "Belum ada jadwal pelunasan aktif."
                    : locale === "zh"
                      ? "当前暂无分期结清节点。"
                      : "No active payoff milestones for this workspace."}
                </div>
              )}
            </div>

            <div className="py-2.5 space-y-1.5">
              <div className="text-[11px] font-sans font-medium text-text-tertiary">
                {locale === "id"
                  ? "Kemampuan Terintegrasi"
                  : locale === "zh"
                    ? "核心分析能力"
                    : "Built-In Capabilities"}
              </div>
              <div className="flex flex-wrap gap-1 pt-1">
                {(locale === "id"
                  ? [
                      "Strategi Pelunasan & THR",
                      "Uji Ketahanan 12 Bulan",
                      "Simulasi Cut-Off",
                      "Catat Pengeluaran",
                      "Geser Tagihan & Tempo",
                      "Cari Riwayat Arsip",
                      "Memori Preferensi",
                      "Pecah Bonus & Gaji",
                      "Siap Server MCP",
                    ]
                  : locale === "zh"
                    ? [
                        "还款与奖金策略",
                        "12个月压力测试",
                        "截账期模拟",
                        "快速记账预览",
                        "账单与到期顺延",
                        "历史账本检索",
                        "偏好规则记忆",
                        "收入与奖金分配",
                        "支持 MCP 协议",
                      ]
                    : [
                        "Payoff & THR Strategy",
                        "12-Month Stress Test",
                        "Cutoff Simulation",
                        "Expense Staging",
                        "Bill & Due-Date Shifts",
                        "History Archive Search",
                        "Preference Memory",
                        "Income & Bonus Split",
                        "MCP Server Ready",
                      ]
                ).map((cap) => (
                  <span
                    key={cap}
                    className="px-1.5 py-0.5 rounded border border-border-subtle bg-canvas text-[10px] font-sans text-text-secondary"
                  >
                    {cap}
                  </span>
                ))}
              </div>
              <p className="text-[10px] font-sans text-text-tertiary leading-relaxed pt-1">
                {locale === "id"
                  ? "Data keuangan hanya dibaca dari workspace akun Anda sendiri tanpa akses lintas akun atau database mentah."
                  : locale === "zh"
                    ? "仅读取您个人账户的账本数据，严格隔离跨账户访问与底层数据库操作。"
                    : "Strictly scoped to your own workspace ledger with zero cross-account reads or raw database exposure."}
              </p>
            </div>

            <div className="pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-sans font-medium text-text-tertiary">
                <span>
                  {locale === "id"
                    ? `Memori Preferensi (${memoryRules.length})`
                    : locale === "zh"
                      ? `偏好记忆 (${memoryRules.length})`
                      : `Saved Preference Memory (${memoryRules.length})`}
                </span>
                <Link href="/preferences?sub=ai" className="text-text-secondary hover:text-text-primary">
                  {locale === "id" ? "Atur" : locale === "zh" ? "设置" : "Settings"}
                </Link>
              </div>
              {memoryRules.length === 0 ? (
                <div className="text-[11px] text-text-tertiary">
                  {locale === "id"
                    ? "Ajari Marquee aturan tetap, mis. \"Ingat beli kopi selalu pakai Cash\"."
                    : locale === "zh"
                      ? "教给 Marquee 默认规则，例如：\"记住买咖啡统一记为现金支出\"。"
                      : "Teach Marquee a default rule, e.g. \"Remember coffee purchases use Cash\"."}
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {memoryRules.map((rule) => (
                    <li
                      key={rule.id}
                      className="flex items-start justify-between gap-2 rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-text-secondary leading-snug">{rule.ruleText}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (await deleteMarqueeMemory(rule.id)) {
                            setMemoryRules((prev) => prev.filter((r) => r.id !== rule.id));
                          }
                        }}
                        aria-label={
                          locale === "id"
                            ? `Hapus aturan ${rule.id}`
                            : locale === "zh"
                              ? `删除规则 ${rule.id}`
                              : `Remove rule ${rule.id}`
                        }
                        className="p-0.5 text-text-tertiary hover:text-delta-negative cursor-pointer shrink-0"
                        title={
                          locale === "id"
                            ? "Lupakan aturan"
                            : locale === "zh"
                              ? "遗忘此规则"
                              : "Forget rule"
                        }
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
