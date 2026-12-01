import { TransactionType } from '@prisma/client';
import { diffStatementItemsTs } from '../calculator/erp-engines';
import { resetGeminiCircuitBreaker } from '../common/gemini-client.util';
import { encryptSecret } from '../common/crypto.util';
import { FinanceSelectors } from './finance.selectors';
import { FinanceService } from './finance.service';

describe('Visual Statement Reconciler (BANK_ACCOUNT Vision + Diff + Apply)', () => {
  const origFetch = global.fetch;

  beforeEach(() => {
    resetGeminiCircuitBreaker();
  });

  afterEach(() => {
    global.fetch = origFetch;
    jest.restoreAllMocks();
  });

  function createSelectors(opts?: { transactions?: any[]; geminiKey?: string }) {
    const encKey = opts?.geminiKey ? encryptSecret(opts.geminiKey) : '';
    const prismaMock: any = {
      globalConfig: {
        findFirst: jest.fn().mockResolvedValue(
          encKey
            ? {
                userId: 1,
                financialPolicyJson: { marqueeAi: { geminiApiKeyEnc: encKey } },
              }
            : { userId: 1, financialPolicyJson: {} },
        ),
      },
      monthlySnapshot: {
        findUnique: jest.fn().mockResolvedValue({
          id: 5,
          month: 12,
          year: 2026,
          userId: 1,
          transactions: opts?.transactions ?? [],
        }),
      },
    };
    const goBridgeMock: any = {
      diffStatementItems: jest.fn(async (req: any) => ({
        ...diffStatementItemsTs(req),
        engineSource: 'TS_MIRROR',
      })),
    };
    return {
      selectors: new FinanceSelectors(prismaMock, {} as any, goBridgeMock, undefined, undefined),
      prismaMock,
    };
  }

  it('normalizes image/jpg, builds BANK_ACCOUNT prompt without deprecated sampling params, strips thought parts, parses Rp amounts, sanitizes invalid dates, and excludes self-transfers', async () => {
    const seenFetches: Array<{ url: string; body: any }> = [];
    global.fetch = jest.fn(async (url: string, init: any) => {
      const body = JSON.parse(init.body);
      seenFetches.push({ url, body });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    thought: true,
                    text: 'Thinking about myBCA screenshot... ignoring {"reportedTotalRp": 999999}',
                  },
                  {
                    text: [
                      '```json',
                      JSON.stringify({
                        reportedTotalRp: 'Rp 79.000,00',
                        items: [
                          {
                            dateIso: '2026-12-01',
                            label: 'QRIS Kopi Kenangan',
                            amountRp: 'Rp 45.000,00',
                            chargeType: 'FULL',
                            currentSlice: 1,
                            totalTenor: 1,
                            category: 'Coffee',
                          },
                          {
                            dateIso: 'not-a-date',
                            label: 'Biaya Admin myBCA',
                            amountRp: '34.000',
                            chargeType: 'FULL',
                            currentSlice: 1,
                            totalTenor: 1,
                            category: 'Bank Fee',
                          },
                          {
                            dateIso: '2026-11-29',
                            label: 'Transfer ke blu by BCA',
                            amountRp: 1000000,
                            chargeType: 'FULL',
                            category: 'Transfer',
                          },
                          {
                            dateIso: '2026-11-29',
                            label: 'Topup ShopeePay',
                            amountRp: 616000,
                            chargeType: 'FULL',
                            category: 'Transfer',
                          },
                          {
                            dateIso: '2026-11-28',
                            label: 'Pembayaran Kartu Kredit Permata',
                            amountRp: 704196,
                            chargeType: 'FULL',
                            category: 'Bill',
                          },
                          {
                            dateIso: '2026-12-01',
                            label: 'Bayar SPayLater',
                            amountRp: 500000,
                            chargeType: 'FULL',
                            category: 'Bill',
                          },
                        ],
                      }),
                      '```',
                    ].join('\n'),
                  },
                ],
              },
            },
          ],
        }),
      } as any;
    }) as any;

    const { selectors } = createSelectors({ geminiKey: 'AIzaTestVisionKey123' });
    const res = await selectors.extractVisualStatementDiff(
      {
        month: 12,
        year: 2026,
        instrument: 'BANK_ACCOUNT',
        images: [
          {
            imageBase64: 'data:image/jpg;base64,AAAA',
            mimeType: 'image/jpg',
          },
        ],
      },
      1,
    );

    expect(seenFetches).toHaveLength(1);
    const reqUrl = seenFetches[0].url;
    expect(reqUrl).toContain('gemini-3.8-flash:generateContent');
    const reqBody = seenFetches[0].body;
    expect(reqBody.generationConfig.temperature).toBeUndefined();
    expect(reqBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });

    const parts = reqBody.contents[0].parts;
    expect(parts[0].text).toContain('12/2026');
    expect(parts[0].text).toMatch(/outgoing (?:bank )?debits/i);
    expect(parts[1].inlineData.mimeType).toBe('image/jpeg');
    expect(parts[1].inlineData.data).toBe('AAAA');

    expect(res.sourceMode).toBe('SCREENSHOT_VISION');
    expect(res.detectedStatementTotalRp).toBe(79000);
    expect(res.extractedLines).toHaveLength(6);
    expect(res.extractedLines[0]).toMatchObject({
      dateIso: '2026-12-01',
      label: 'QRIS Kopi Kenangan',
      amountRp: 45000,
    });
    expect(res.extractedLines[1]).toMatchObject({
      dateIso: '2026-12-01',
      label: 'Biaya Admin myBCA',
      amountRp: 34000,
    });

    expect(res.diff.selfTransferIgnoredCount).toBe(4);
    expect(res.diff.statementTotalRp).toBe(79000);
    expect(res.diff.missingCount).toBe(2);
    expect(res.diff.mathVerified).toBe(true);
  });

  it('creates CASH DEDUCTION with sanitized date on BANK_ACCOUNT CREATE_ITEM and keeps DEFER_TO_NEXT_CYCLE as safe no-op', async () => {
    const prismaMock: any = {
      monthlySnapshot: {
        findUnique: jest.fn().mockResolvedValue({
          id: 5,
          month: 12,
          year: 2026,
          status: 'DRAFT',
          userId: 1,
        }),
      },
      transaction: {
        create: jest.fn().mockResolvedValue({
          id: 999,
          snapshotId: 5,
          type: TransactionType.DEDUCTION,
          label: 'QRIS Warteg',
          amount: 25000,
        }),
        update: jest.fn(),
        delete: jest.fn(),
      },
      creditCardTransaction: {
        update: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 1 }),
      },
    };
    const snapshotsSelectorsMock: any = {
      getOrCreateDraftSnapshot: jest.fn().mockResolvedValue({
        id: 5,
        month: 12,
        year: 2026,
        status: 'DRAFT',
        userId: 1,
      }),
    };
    const snapshotsServiceMock: any = {
      assertSnapshotUnlocked: jest.fn().mockResolvedValue(undefined),
      recalculateSnapshot: jest.fn().mockResolvedValue(undefined),
    };
    const auditLogServiceMock: any = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const service = new FinanceService(
      prismaMock,
      snapshotsSelectorsMock,
      snapshotsServiceMock,
      auditLogServiceMock,
      {} as any,
      undefined,
      undefined,
      undefined,
      undefined,
    );

    const createRes = await service.applyStatementDiff(
      {
        month: 12,
        year: 2026,
        instrument: 'BANK_ACCOUNT',
        actions: [
          {
            action: 'CREATE_ITEM',
            label: 'QRIS Warteg',
            amountRp: 25000,
            dateIso: 'invalid-date-string',
            category: 'Food',
          },
        ],
      },
      1,
    );

    expect(createRes.appliedCount).toBe(1);
    expect(prismaMock.transaction.create).toHaveBeenCalledTimes(1);
    const createdDate: Date = prismaMock.transaction.create.mock.calls[0][0].data.date;
    expect(Number.isNaN(createdDate.getTime())).toBe(false);
    expect(createdDate.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(snapshotsServiceMock.recalculateSnapshot).toHaveBeenCalledWith(5);

    prismaMock.transaction.create.mockClear();
    prismaMock.transaction.update.mockClear();
    snapshotsServiceMock.recalculateSnapshot.mockClear();

    const deferRes = await service.applyStatementDiff(
      {
        month: 12,
        year: 2026,
        instrument: 'BANK_ACCOUNT',
        actions: [
          {
            action: 'DEFER_TO_NEXT_CYCLE',
            existingItemId: 8265,
            label: 'Transport Quota',
            amountRp: 300000,
          },
        ],
      },
      1,
    );

    expect(deferRes.appliedCount).toBe(0);
    expect(prismaMock.transaction.update).not.toHaveBeenCalled();
    expect(prismaMock.transaction.delete).not.toHaveBeenCalled();
    expect(prismaMock.creditCardTransaction.update).not.toHaveBeenCalled();
  });
});
