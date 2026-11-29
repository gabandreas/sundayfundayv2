import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
  forwardRef,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { FinanceSelectors } from '../finance/finance.selectors';
import { CreditSelectors } from '../credit/credit.selectors';
import { CreditService } from '../credit/credit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RulesSelectors } from '../rules/rules.selectors';
import {
  decryptSecret,
  encryptSecret,
  hashSecretToken,
  maskSecretPreview,
  verifySecretToken,
} from '../common/crypto.util';
import { assertSafeExternalUrl } from '../common/ssrf-guard.util';
import { callGeminiGenerateContent } from '../common/gemini-client.util';
import { getPayrollPeriodForDate } from '../calculator/pacing';
import { resolveStudioConfig } from '../config/studio.defaults';
import {
  TestTelegramPingDto,
  UpdateTelegramConfigDto,
} from './dto/telegram-config.dto';

const MAX_TELEGRAM_PHOTO_BYTES = 5 * 1024 * 1024;

function formatRp(amount: number): string {
  const abs = Math.round(Math.abs(amount));
  const sign = amount < 0 ? '-' : '';
  return `${sign}Rp ${abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly financeService: FinanceService,
    private readonly financeSelectors: FinanceSelectors,
    private readonly creditSelectors: CreditSelectors,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
    @Optional()
    private readonly rulesSelectors?: RulesSelectors,
    @Optional()
    @Inject(forwardRef(() => CreditService))
    private readonly creditService?: CreditService,
  ) {}

  async getConfig(userId: number) {
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    let botPreview = '';
    if (cfg?.telegramBotTokenEnc) {
      try {
        botPreview = maskSecretPreview(decryptSecret(cfg.telegramBotTokenEnc));
      } catch {
        botPreview = '****';
      }
    }

    return {
      enabled: Boolean(cfg?.telegramEnabled),
      notifyOnCron: Boolean(cfg?.telegramNotifyOnCron),
      hasBotToken: Boolean(cfg?.telegramBotTokenEnc),
      botTokenPreview: botPreview,
      allowedChatId: cfg?.telegramAllowedChatId || '',
      webhookConfigured: Boolean(cfg?.telegramWebhookSecretHash),
      webhookPath: `/api/telegram/webhook/${userId}`,
    };
  }

  async updateConfig(userId: number, dto: UpdateTelegramConfigDto) {
    const existing = await this.prisma.globalConfig.findFirst({ where: { userId } });
    if (!existing) {
      throw new BadRequestException('Workspace GlobalConfig not found for user');
    }

    const updateData: Record<string, any> = {};
    if (dto.botToken !== undefined) {
      const cleanToken = String(dto.botToken ?? '').trim();
      updateData.telegramBotTokenEnc = cleanToken ? encryptSecret(cleanToken) : null;
    }
    if (dto.allowedChatId !== undefined) {
      const cleanChat = String(dto.allowedChatId ?? '').trim();
      if (cleanChat && !/^-?\d{4,20}$/.test(cleanChat)) {
        throw new BadRequestException('Invalid Telegram Chat ID format.');
      }
      updateData.telegramAllowedChatId = cleanChat || null;
    }
    if (dto.enabled !== undefined) {
      updateData.telegramEnabled = Boolean(dto.enabled);
    }
    if (dto.notifyOnCron !== undefined) {
      updateData.telegramNotifyOnCron = Boolean(dto.notifyOnCron);
    }

    let plainSecret: string | undefined;
    if (!existing.telegramWebhookSecretHash || dto.rotateWebhookSecret) {
      plainSecret = `tg_${crypto.randomBytes(24).toString('hex')}`;
      updateData.telegramWebhookSecretHash = hashSecretToken(plainSecret);
    }

    await this.prisma.globalConfig.update({
      where: { userId },
      data: updateData,
    });

    const summary = await this.getConfig(userId);
    return {
      ...summary,
      ...(plainSecret ? { webhookSecret: plainSecret } : {}),
    };
  }

  private resolveDecryptedBotToken(cfg: any): string | null {
    if (!cfg?.telegramBotTokenEnc) return null;
    try {
      return decryptSecret(cfg.telegramBotTokenEnc);
    } catch {
      return null;
    }
  }

  private resolveGeminiApiKey(cfg: any): string | null {
    const policy = (cfg?.financialPolicyJson ?? {}) as Record<string, any>;
    const enc = policy?.marqueeAi?.geminiApiKeyEnc;
    if (typeof enc === 'string' && enc.startsWith('v1:')) {
      try {
        return decryptSecret(enc);
      } catch {
        // fallback below
      }
    }
    return process.env.GEMINI_API_KEY?.trim() || null;
  }

  private async sendTelegramMessage(
    botToken: string,
    chatId: string,
    text: string,
    replyMarkup?: Record<string, any>,
  ): Promise<{ ok: boolean; status?: number }> {
    const endpoint = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    return { ok: res.ok, status: res.status };
  }

  private async answerCallbackQuery(
    botToken: string,
    callbackQueryId: string,
    text: string,
  ): Promise<void> {
    await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/answerCallbackQuery`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
      },
    ).catch(() => {});
  }

  private async editMessageText(
    botToken: string,
    chatId: string,
    messageId: number,
    text: string,
  ): Promise<void> {
    await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/editMessageText`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message_id: messageId, text }),
      },
    ).catch(() => {});
  }

  async detectChatId(userId: number) {
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    const botToken = this.resolveDecryptedBotToken(cfg);
    if (!botToken) {
      throw new BadRequestException('Configure your Telegram Token before detecting Chat ID.');
    }

    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getUpdates?limit=20`,
    );
    const json = (await res.json()) as any;
    if (!res.ok || !json?.ok) {
      throw new BadRequestException('Telegram API rejected getUpdates request.');
    }

    const msgs = (json.result || []).filter((u: any) => u?.message?.chat?.id);
    if (msgs.length === 0) {
      return {
        detected: false,
        allowedChatId: cfg?.telegramAllowedChatId || '',
        message: 'No Start/message found yet. Open the bot in Telegram, tap Start or send "hi", then try again.',
      };
    }

    const latest = msgs[msgs.length - 1];
    const chatId = String(latest.message.chat.id);
    await this.prisma.globalConfig.update({
      where: { userId },
      data: { telegramAllowedChatId: chatId, telegramEnabled: true },
    });

    return {
      detected: true,
      allowedChatId: chatId,
      firstName: latest.message.chat.first_name || '',
      username: latest.message.chat.username || '',
    };
  }

  async registerWebhook(userId: number, publicApiBaseUrl: string) {
    const cleanBase = String(publicApiBaseUrl || '').trim().replace(/\/+$/, '');
    const safeBase = assertSafeExternalUrl(cleanBase);
    if (new URL(safeBase).protocol !== 'https:') {
      throw new BadRequestException('Telegram webhooks require an https:// public API URL.');
    }

    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    const botToken = this.resolveDecryptedBotToken(cfg);
    if (!botToken) {
      throw new BadRequestException('Configure Telegram Token before registering webhook.');
    }

    const plainSecret = `tg_${crypto.randomBytes(24).toString('hex')}`;
    const webhookUrl = `${cleanBase}/api/telegram/webhook/${userId}`;

    const setRes = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/setWebhook`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: webhookUrl,
          secret_token: plainSecret,
          allowed_updates: ['message', 'callback_query'],
        }),
      },
    );
    const setJson = (await setRes.json()) as any;
    if (!setRes.ok || !setJson?.ok) {
      throw new BadRequestException(
        setJson?.description || 'Telegram setWebhook call failed.',
      );
    }

    await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/setMyCommands`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commands: [
            { command: 'pace', description: 'Check Safe-to-Spend Today & cash pool' },
            { command: 'bills', description: 'View unpaid bills & mark settled' },
            { command: 'summary', description: 'Cycle income, debt & savings snapshot' },
            { command: 'undo', description: 'Undo latest quick-logged entry' },
            { command: 'menu', description: 'Open quick action buttons' },
          ],
        }),
      },
    ).catch(() => {});

    await this.prisma.globalConfig.update({
      where: { userId },
      data: {
        telegramWebhookSecretHash: hashSecretToken(plainSecret),
        telegramEnabled: true,
      },
    });

    return {
      registered: true,
      webhookUrl,
      webhookConfigured: true,
    };
  }

  async getWebhookInfo(userId: number) {
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    const botToken = this.resolveDecryptedBotToken(cfg);
    if (!botToken) {
      return { configured: false, url: '', pendingUpdateCount: 0, lastErrorMessage: '' };
    }
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getWebhookInfo`,
    );
    const json = (await res.json().catch(() => ({}))) as any;
    return {
      configured: Boolean(json?.result?.url),
      url: String(json?.result?.url || ''),
      pendingUpdateCount: Number(json?.result?.pending_update_count || 0),
      lastErrorMessage: String(json?.result?.last_error_message || ''),
    };
  }

  async sendTestPing(userId: number, dto: TestTelegramPingDto = {}) {
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    const botToken = this.resolveDecryptedBotToken(cfg);
    const chatId = cfg?.telegramAllowedChatId?.trim();

    if (!botToken || !chatId) {
      throw new BadRequestException(
        'Configure both Telegram Token and Allowed Chat ID before sending a test ping.',
      );
    }

    const active = getPayrollPeriodForDate();
    const pacing = await this.financeSelectors.getPacing(
      active.month,
      active.year,
      undefined,
      undefined,
      userId,
    );
    const safeRp = Math.round(
      Number(pacing?.weightedSafeToSpendToday ?? pacing?.safeToSpendToday ?? 0),
    );
    const text =
      dto.message?.trim() ||
      `Sunday Funday ERP connected.\nSafe-to-Spend Today: ${formatRp(safeRp)}\nSend expenses like "kopi 32rb cash" or send a receipt photo.`;

    if (dto.dryRun) {
      return {
        status: 'DRY_RUN_PREVIEW',
        chatId,
        previewText: text,
      };
    }

    const outcome = await this.sendTelegramMessage(
      botToken,
      chatId,
      text,
      this.buildMenuKeyboard('EN'),
    );
    if (!outcome.ok) {
      throw new BadRequestException(
        `Telegram API rejected ping request (HTTP ${outcome.status ?? 0}).`,
      );
    }

    return {
      status: 'SENT',
      chatId,
      previewText: text,
    };
  }

  async sendCronSummary(userId: number, summaryText: string): Promise<boolean> {
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    if (!cfg?.telegramEnabled || !cfg?.telegramNotifyOnCron) return false;
    const botToken = this.resolveDecryptedBotToken(cfg);
    const chatId = cfg?.telegramAllowedChatId?.trim();
    if (!botToken || !chatId) return false;
    try {
      const res = await this.sendTelegramMessage(
        botToken,
        chatId,
        summaryText,
        this.buildMenuKeyboard('EN'),
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  private buildMenuKeyboard(locale: string) {
    const isId = locale === 'ID';
    const isZh = locale === 'ZH';
    return {
      inline_keyboard: [
        [
          {
            text: isId ? 'Limit Harian (/pace)' : isZh ? '今日额度 (/pace)' : 'Safe Today (/pace)',
            callback_data: 'cmd:pace',
          },
          {
            text: isId ? 'Tagihan (/bills)' : isZh ? '未付账单 (/bills)' : 'Unpaid Bills (/bills)',
            callback_data: 'cmd:bills',
          },
        ],
        [
          {
            text: isId ? 'Ringkasan Siklus' : isZh ? '周期汇总' : 'Cycle Summary',
            callback_data: 'cmd:summary',
          },
          {
            text: isId ? 'Panduan Catat' : isZh ? '记账格式帮助' : 'Format Guide',
            callback_data: 'cmd:help',
          },
        ],
      ],
    };
  }

  private async buildPaceOutput(userId: number, locale: string) {
    const active = getPayrollPeriodForDate();
    const pacing = await this.financeSelectors.getPacing(
      active.month,
      active.year,
      undefined,
      undefined,
      userId,
    );
    const safeRp = Math.round(
      Number(pacing?.weightedSafeToSpendToday ?? pacing?.safeToSpendToday ?? 0),
    );
    const remRp = Math.round(Number(pacing?.remainingBudget ?? 0));
    const daysLeft = Number(pacing?.daysRemaining ?? 0);
    const text =
      locale === 'ID'
        ? `Posisi Kas (${active.month}/${active.year})\nBatas Aman Hari Ini: ${formatRp(safeRp)}\nSisa Pool Harian: ${formatRp(remRp)} (${daysLeft} hari tersisa)`
        : locale === 'ZH'
          ? `资金节奏 (${active.month}/${active.year})\n今日安全额度: ${formatRp(safeRp)}\n剩余预算池: ${formatRp(remRp)} (余 ${daysLeft} 天)`
          : `Live Pace (${active.month}/${active.year})\nSafe-to-Spend Today: ${formatRp(safeRp)}\nRemaining Living Pool: ${formatRp(remRp)} (${daysLeft} days left)`;
    return { text, replyMarkup: this.buildMenuKeyboard(locale) };
  }

  private async buildSummaryOutput(userId: number, locale: string) {
    const active = getPayrollPeriodForDate();
    const [payroll, snap, pacing] = await Promise.all([
      typeof this.financeSelectors.getPayroll === 'function'
        ? this.financeSelectors.getPayroll(active.month, active.year, userId)
        : Promise.resolve(null),
      typeof (this.prisma as any)?.monthlySnapshot?.findUnique === 'function'
        ? (this.prisma as any).monthlySnapshot.findUnique({
            where: {
              userId_month_year: { userId, month: active.month, year: active.year },
            },
          })
        : Promise.resolve(null),
      this.financeSelectors.getPacing(active.month, active.year, undefined, undefined, userId),
    ]);

    const incomeRp = Math.round(Number(snap?.finalTotalIncome ?? payroll?.finalTotalIncome ?? 0));
    const dedRp = Math.round(Number(snap?.totalDeductions ?? (payroll as any)?.totalDeductions ?? 0));
    const savRp = Math.round(Number(snap?.actualSavings ?? (payroll as any)?.actualSavings ?? 0));
    const safeRp = Math.round(
      Number(pacing?.weightedSafeToSpendToday ?? pacing?.safeToSpendToday ?? 0),
    );
    const text =
      locale === 'ID'
        ? `Ringkasan Siklus ${active.month}/${active.year}\nMoney In: ${formatRp(incomeRp)}\nTagihan & Utang: ${formatRp(dedRp)}\nCore Savings: ${formatRp(savRp)}\nSafe-to-Spend: ${formatRp(safeRp)}/hari`
        : locale === 'ZH'
          ? `周期财务摘要 (${active.month}/${active.year})\n总入账: ${formatRp(incomeRp)}\n债务与账单: ${formatRp(dedRp)}\n核心储蓄: ${formatRp(savRp)}\n今日安全额度: ${formatRp(safeRp)}/天`
          : `Cycle Summary (${active.month}/${active.year})\nMoney In: ${formatRp(incomeRp)}\nDebt & Bills: ${formatRp(dedRp)}\nCore Savings: ${formatRp(savRp)}\nSafe-to-Spend: ${formatRp(safeRp)}/day`;
    return { text, replyMarkup: this.buildMenuKeyboard(locale) };
  }

  private async buildBillsOutput(userId: number, locale: string) {
    const active = getPayrollPeriodForDate();
    const matrix = await this.creditSelectors.getLiabilityMatrix(
      active.month,
      active.year,
      2,
      userId,
    );
    const key = `${active.year}-${active.month}`;
    const unpaid = (matrix.lineItemsPerMonth?.[key] ?? []).filter((i: any) => !i.isSettled);
    if (unpaid.length === 0) {
      return {
        text:
          locale === 'ID'
            ? `Semua tagihan ${active.month}/${active.year} sudah lunas.`
            : locale === 'ZH'
              ? `${active.month}/${active.year} 期所有账单已结清。`
              : `All obligations for ${active.month}/${active.year} are settled.`,
        replyMarkup: this.buildMenuKeyboard(locale),
      };
    }

    const slice = unpaid.slice(0, 6);
    const lines = slice
      .map(
        (it: any) =>
          `- ${it.title}: ${formatRp(it.monthlyAmount)} (${String(it.dueDateIso || '').slice(0, 10)})`,
      )
      .join('\n');
    const actionRows = slice
      .filter((it: any) => it.id)
      .slice(0, 4)
      .map((it: any) => [
        {
          text:
            locale === 'ID'
              ? `Tandai Lunas: ${String(it.title).slice(0, 22)}`
              : `Mark Paid: ${String(it.title).slice(0, 22)}`,
          callback_data: `bill:paid:${it.id}`,
        },
      ]);

    return {
      text: `${locale === 'ID' ? 'Tagihan Belum Lunas' : 'Unpaid Bills'} (${active.month}/${active.year}):\n${lines}`,
      replyMarkup: { inline_keyboard: actionRows },
    };
  }

  private buildHelpText(locale: string): string {
    if (locale === 'ID') {
      return (
        'Contoh Catat Cepat:\n' +
        '• kopi kenangan 32rb cash\n' +
        '• indihome 125rb tgl 15 cash\n' +
        '• makan sate 60rb spaylater 3x\n' +
        '• +bonus lembur 500rb\n' +
        '• talangin andi 150rb piutang\n' +
        '• Atau kirim foto struk belanja langsung.'
      );
    }
    if (locale === 'ZH') {
      return (
        '快捷记账示例:\n' +
        '• kopi kenangan 32rb cash\n' +
        '• netflix 180k cc\n' +
        '• +bonus 500k\n' +
        '• 或直接发送购物小票照片进行 OCR 识别。'
      );
    }
    return (
      'Quick-Capture Examples:\n' +
      '• kopi kenangan 32rb cash\n' +
      '• lunch sate 60k kemarin\n' +
      '• sneakers 900k spaylater 3x\n' +
      '• +bonus freelance 500k\n' +
      '• Or send a receipt photo directly.'
    );
  }

  private async extractReceiptFromTelegramPhoto(
    botToken: string,
    geminiKey: string,
    fileId: string,
  ): Promise<{ merchant: string; amountRp: number; itemsSummary?: string } | null> {
    const getFileRes = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getFile?file_id=${encodeURIComponent(fileId)}`,
    );
    if (!getFileRes.ok) return null;
    const fileJson = (await getFileRes.json()) as any;
    const filePath = fileJson?.result?.file_path;
    const fileSize = Number(fileJson?.result?.file_size ?? 0);
    if (!filePath || fileSize > MAX_TELEGRAM_PHOTO_BYTES) return null;

    const imgRes = await fetch(
      `https://api.telegram.org/file/bot${encodeURIComponent(botToken)}/${String(filePath).replace(/^\/+/, '')}`,
    );
    if (!imgRes.ok) return null;
    const arrayBuf = await imgRes.arrayBuffer();
    if (arrayBuf.byteLength > MAX_TELEGRAM_PHOTO_BYTES) return null;

    const base64 = Buffer.from(arrayBuf).toString('base64');
    const mimeType = filePath.endsWith('.png') ? 'image/png' : 'image/jpeg';

    const gemRes = await callGeminiGenerateContent({
      apiKey: geminiKey,
      timeoutMs: 20_000,
      body: {
        contents: [
          {
            parts: [
              {
                text: 'Extract this Indonesian/English purchase receipt strictly as JSON with keys: {"merchant": string, "amountRp": number, "itemsSummary": string}. Return ONLY JSON.',
              },
              { inline_data: { mime_type: mimeType, data: base64 } },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      },
    });
    if (!gemRes.ok) return null;
    const textPart = gemRes.payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textPart) return null;
    const parsed = JSON.parse(String(textPart));
    const amountRp = Math.round(Number(parsed?.amountRp ?? 0));
    const merchant = String(parsed?.merchant || 'Receipt Purchase').trim();
    if (amountRp <= 0) return null;
    return {
      merchant,
      amountRp,
      itemsSummary: parsed?.itemsSummary ? String(parsed.itemsSummary) : undefined,
    };
  }

  async handleWebhookUpdate(
    userId: number,
    secretHeader: string | undefined,
    update: any,
    options?: { skipOutboundSend?: boolean },
  ) {
    const cfg = await this.prisma.globalConfig.findFirst({ where: { userId } });
    if (!cfg || !cfg.telegramWebhookSecretHash) {
      throw new UnauthorizedException('Telegram webhook is not configured for user.');
    }
    if (!verifySecretToken(secretHeader || '', cfg.telegramWebhookSecretHash)) {
      throw new UnauthorizedException('Invalid X-Telegram-Bot-Api-Secret-Token');
    }

    const studio = resolveStudioConfig(userId, cfg.formulaParamsJson, cfg);
    const locale = String(studio.displayPreferences?.defaultLanguage || 'EN').toUpperCase();
    const botToken = this.resolveDecryptedBotToken(cfg);
    const active = getPayrollPeriodForDate();

    const cb = update?.callback_query;
    if (cb) {
      const cbChatId = String(cb.message?.chat?.id ?? cb.from?.id ?? '');
      if (!cfg.telegramEnabled || !cfg.telegramAllowedChatId || cbChatId !== cfg.telegramAllowedChatId) {
        return { handled: false, ignored: true, reason: 'CHAT_NOT_ALLOWLISTED' };
      }

      const dataStr = String(cb.data || '');
      let replyText = '';
      let replyMarkup: Record<string, any> | undefined;

      if (dataStr === 'cmd:pace') {
        const out = await this.buildPaceOutput(userId, locale);
        replyText = out.text;
        replyMarkup = out.replyMarkup;
      } else if (dataStr === 'cmd:bills') {
        const out = await this.buildBillsOutput(userId, locale);
        replyText = out.text;
        replyMarkup = out.replyMarkup;
      } else if (dataStr === 'cmd:summary') {
        const out = await this.buildSummaryOutput(userId, locale);
        replyText = out.text;
        replyMarkup = out.replyMarkup;
      } else if (dataStr === 'cmd:help') {
        replyText = this.buildHelpText(locale);
      } else if (dataStr.startsWith('bill:paid:')) {
        const lineItemId = parseInt(dataStr.slice('bill:paid:'.length), 10);
        if (!Number.isFinite(lineItemId) || lineItemId <= 0 || !this.creditService) {
          return { handled: false, reason: 'INVALID_BILL_ACTION' };
        }
        await this.creditService.toggleLineItemSettled(lineItemId, true, userId);
        await this.notificationsService.syncUserNotifications(userId).catch(() => {});
        replyText =
          locale === 'ID'
            ? `Tagihan #${lineItemId} berhasil ditandai LUNAS dan disinkronkan ke ERP.`
            : `Bill #${lineItemId} marked PAID and synced to ERP.`;
      } else if (dataStr.startsWith('tx:undo:')) {
        const txId = parseInt(dataStr.slice('tx:undo:'.length), 10);
        if (!Number.isFinite(txId) || txId <= 0) {
          return { handled: false, reason: 'INVALID_UNDO_ACTION' };
        }
        await this.financeService.deleteTransaction(txId, userId);
        replyText =
          locale === 'ID'
            ? `Transaksi #${txId} dibatalkan (undo) dan kas harian dipulihkan.`
            : `Transaction #${txId} undone and daily balance restored.`;
      }

      if (!options?.skipOutboundSend && botToken && cb.id) {
        await this.answerCallbackQuery(botToken, String(cb.id), replyText.slice(0, 120) || 'OK');
        if (dataStr.startsWith('bill:paid:') || dataStr.startsWith('tx:undo:')) {
          if (cb.message?.message_id) {
            await this.editMessageText(botToken, cbChatId, Number(cb.message.message_id), replyText);
          }
        } else if (replyText) {
          await this.sendTelegramMessage(botToken, cbChatId, replyText, replyMarkup);
        }
      }

      return { handled: true, callbackData: dataStr, replyText, replyMarkup };
    }

    const msg = update?.message;
    if (!msg?.chat?.id) {
      return { handled: false, ignored: true, reason: 'NO_MESSAGE' };
    }

    const incomingChatId = String(msg.chat.id);
    if (!cfg.telegramEnabled || !cfg.telegramAllowedChatId || incomingChatId !== cfg.telegramAllowedChatId) {
      return { handled: false, ignored: true, reason: 'CHAT_NOT_ALLOWLISTED' };
    }

    const dispatchReply = async (replyText: string, replyMarkup?: Record<string, any>) => {
      if (!options?.skipOutboundSend && botToken) {
        await this.sendTelegramMessage(botToken, incomingChatId, replyText, replyMarkup).catch((err) => {
          this.logger.warn(`Failed sending Telegram reply: ${err?.message ?? err}`);
        });
      }
      return replyText;
    };

    const rawText = String(msg.text ?? msg.caption ?? '').trim();

    if (rawText === '/start' || rawText === '/menu' || rawText === '/help') {
      const pace = await this.buildPaceOutput(userId, locale);
      const reply =
        rawText === '/help'
          ? this.buildHelpText(locale)
          : `${pace.text}\n\n${this.buildHelpText(locale)}`;
      const markup = this.buildMenuKeyboard(locale);
      await dispatchReply(reply, markup);
      return { handled: true, command: rawText, replyText: reply, replyMarkup: markup };
    }

    if (rawText === '/pace' || rawText === '/status') {
      const out = await this.buildPaceOutput(userId, locale);
      await dispatchReply(out.text, out.replyMarkup);
      return { handled: true, command: rawText, replyText: out.text, replyMarkup: out.replyMarkup };
    }

    if (rawText === '/summary') {
      const out = await this.buildSummaryOutput(userId, locale);
      await dispatchReply(out.text, out.replyMarkup);
      return { handled: true, command: '/summary', replyText: out.text, replyMarkup: out.replyMarkup };
    }

    if (rawText === '/bills') {
      const out = await this.buildBillsOutput(userId, locale);
      await dispatchReply(out.text, out.replyMarkup);
      return { handled: true, command: '/bills', replyText: out.text, replyMarkup: out.replyMarkup };
    }

    if (rawText === '/undo') {
      const txs = await this.financeSelectors.listTransactions(
        active.month,
        active.year,
        userId,
      );
      const manualTxs = (txs || []).filter((t: any) => !t.sourceType || t.sourceType === 'MANUAL');
      if (manualTxs.length === 0) {
        const none =
          locale === 'ID'
            ? 'Tidak ada transaksi manual yang bisa dibatalkan pada siklus ini.'
            : 'No manual transactions to undo in this cycle.';
        await dispatchReply(none);
        return { handled: true, command: '/undo', replyText: none };
      }
      const latest = manualTxs[manualTxs.length - 1];
      await this.financeService.deleteTransaction(latest.id, userId);
      const undoneMsg =
        locale === 'ID'
          ? `Transaksi terakhir dibatalkan: ${latest.label} (${formatRp(latest.amount)})`
          : `Undid latest transaction: ${latest.label} (${formatRp(latest.amount)})`;
      await dispatchReply(undoneMsg);
      return { handled: true, command: '/undo', undoneId: latest.id, replyText: undoneMsg };
    }

    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      const geminiKey = this.resolveGeminiApiKey(cfg);
      if (!botToken || !geminiKey) {
        const noOcrReply =
          locale === 'ID'
            ? 'OCR struk memerlukan Telegram Token dan Gemini API Key aktif di Preferences.'
            : 'Receipt OCR requires Telegram Token and Gemini API Key configured in Preferences.';
        await dispatchReply(noOcrReply);
        return { handled: false, replyText: noOcrReply };
      }

      const largest = msg.photo[msg.photo.length - 1];
      const ocr = await this.extractReceiptFromTelegramPhoto(
        botToken,
        geminiKey,
        String(largest.file_id),
      );
      if (!ocr) {
        const failReply =
          locale === 'ID'
            ? 'Gagal membaca total nominal dari foto struk. Kirim teks cepat misal: "kopi 32rb cash".'
            : 'Could not extract total amount from receipt photo. Send text like "coffee 32k cash".';
        await dispatchReply(failReply);
        return { handled: false, replyText: failReply };
      }

      const committed = await this.financeService.commitQuickAdd(
        { input: `${ocr.merchant} ${ocr.amountRp} cash` },
        userId,
      );
      const pacing = await this.financeSelectors.getPacing(
        active.month,
        active.year,
        undefined,
        undefined,
        userId,
      );
      const safeRp = Math.round(
        Number(pacing?.weightedSafeToSpendToday ?? pacing?.safeToSpendToday ?? 0),
      );
      const category = committed.parsed.category || 'Living Spend';

      await this.notificationsService.createTelegramCaptureNotification({
        userId,
        label: ocr.merchant,
        amountRp: ocr.amountRp,
        category,
        safeToSpendTodayRp: safeRp,
        locale,
        txId: committed.record?.id,
      });

      const replyMarkup = committed.record?.id
        ? {
            inline_keyboard: [
              [
                {
                  text: locale === 'ID' ? 'Batalkan (Undo)' : 'Undo Entry',
                  callback_data: `tx:undo:${committed.record.id}`,
                },
              ],
            ],
          }
        : undefined;

      const reply =
        locale === 'ID'
          ? `Struk tercatat: ${ocr.merchant} (${formatRp(ocr.amountRp)})\nKategori: ${category}\nBatas Aman Hari Ini: ${formatRp(safeRp)}`
          : `Receipt logged: ${ocr.merchant} (${formatRp(ocr.amountRp)})\nCategory: ${category}\nSafe-to-Spend Today: ${formatRp(safeRp)}`;
      await dispatchReply(reply, replyMarkup);
      return {
        handled: true,
        ocrMerchant: ocr.merchant,
        amountRp: ocr.amountRp,
        category,
        replyText: reply,
        replyMarkup,
      };
    }

    if (rawText) {
      try {
        const committed = await this.financeService.commitQuickAdd(
          { input: rawText },
          userId,
        );
        const pacing = await this.financeSelectors.getPacing(
          active.month,
          active.year,
          undefined,
          undefined,
          userId,
        );
        const safeRp = Math.round(
          Number(pacing?.weightedSafeToSpendToday ?? pacing?.safeToSpendToday ?? 0),
        );
        const category = committed.parsed.category || 'Living Spend';
        await this.notificationsService.createTelegramCaptureNotification({
          userId,
          label: committed.parsed.label,
          amountRp: committed.parsed.amountRp,
          category,
          safeToSpendTodayRp: safeRp,
          locale,
          txId: committed.record?.id,
        });

        const replyMarkup =
          committed.committedKind === 'TRANSACTION' && committed.record?.id
            ? {
                inline_keyboard: [
                  [
                    {
                      text: locale === 'ID' ? 'Batalkan (Undo)' : 'Undo Entry',
                      callback_data: `tx:undo:${committed.record.id}`,
                    },
                  ],
                ],
              }
            : undefined;

        const reply =
          locale === 'ID'
            ? `Tercatat: ${committed.parsed.label} (${formatRp(committed.parsed.amountRp)})\nKategori: ${category}\nBatas Aman Hari Ini: ${formatRp(safeRp)}`
            : locale === 'ZH'
              ? `已记账: ${committed.parsed.label} (${formatRp(committed.parsed.amountRp)})\n分类: ${category}\n今日安全额度: ${formatRp(safeRp)}`
              : `Logged: ${committed.parsed.label} (${formatRp(committed.parsed.amountRp)})\nCategory: ${category}\nSafe-to-Spend Today: ${formatRp(safeRp)}`;
        await dispatchReply(reply, replyMarkup);
        return {
          handled: true,
          committed,
          replyText: reply,
          replyMarkup,
        };
      } catch {
        const help = this.buildHelpText(locale);
        await dispatchReply(help, this.buildMenuKeyboard(locale));
        return { handled: false, replyText: help };
      }
    }

    return { handled: false, ignored: true, reason: 'EMPTY_UPDATE' };
  }
}
