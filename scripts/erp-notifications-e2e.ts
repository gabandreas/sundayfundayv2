/**
 * Layer 3 Multi-Layer E2E Suite: Real-Time Notifications, Adaptive Cron, Merchant Rules & Telegram Capture
 *
 * Tests against BOTH:
 * 1) Local PostgreSQL (127.0.0.1:5432/finance_erp) via direct NestJS / Prisma runtime
 * 2) Live Running API (http://localhost:3001) using ONLY Demo Sandbox (userId = 2)
 *    with complete teardown of temporary sandbox rows and ZERO mutations to User #1.
 */
import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { PrismaClient } from '../apps/api/node_modules/@prisma/client';
import { getUser1Password } from './_env-auth';

const API_BASE = (process.env.API_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
const LOCAL_DB_URL =
  process.env.LOCAL_DATABASE_URL ||
  'postgresql://postgres:password@127.0.0.1:5432/finance_erp?schema=public';
const CRON_SECRET =
  process.env.CRON_SECRET || 'sundayfunday-local-cron-secret-2026';

async function apiJson<T = any>(
  path: string,
  opts: RequestInit & { token?: string; cronSecret?: string } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts.cronSecret) headers['X-Cron-Secret'] = opts.cronSecret;

  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers,
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

async function runLocalDbChecks() {
  console.log('1) Local PG (127.0.0.1:5432/finance_erp) schema & dedupe verification...');
  const localPrisma = new PrismaClient({
    datasources: { db: { url: LOCAL_DB_URL } },
  });
  await localPrisma.$connect();
  try {
    const [{ count: notifCount }] = await localPrisma.$queryRaw<
      Array<{ count: bigint }>
    >`SELECT COUNT(*) AS count FROM "ErpNotification"`;
    const [{ count: ruleCount }] = await localPrisma.$queryRaw<
      Array<{ count: bigint }>
    >`SELECT COUNT(*) AS count FROM "TransactionRule"`;
    console.log(
      `   Local DB tables reachable: ErpNotification (${notifCount}), TransactionRule (${ruleCount})`,
    );

    const user2 = await localPrisma.user.findUnique({ where: { id: 2 } });
    if (user2) {
      const uniqueKey = `LOCAL_TEST_DEDUPE_${Date.now()}`;
      const row = await localPrisma.erpNotification.create({
        data: {
          userId: 2,
          dedupeKey: uniqueKey,
          type: 'BILL_DUE_REMINDER',
          severity: 'CAUTION',
          title: 'Local PG Dedupe Probe',
          body: 'Testing unique constraint (userId, dedupeKey)',
        },
      });

      let dupRejected = false;
      try {
        await localPrisma.erpNotification.create({
          data: {
            userId: 2,
            dedupeKey: uniqueKey,
            type: 'BILL_DUE_REMINDER',
            severity: 'CAUTION',
            title: 'Duplicate Should Fail',
            body: 'Must hit unique key',
          },
        });
      } catch {
        dupRejected = true;
      }
      await localPrisma.erpNotification.delete({ where: { id: row.id } });
      assert.equal(dupRejected, true, 'Local PG unique (userId, dedupeKey) must prevent spam duplicates');
      console.log('   Local PG unique constraint & cleanup verified OK.');
    }
  } finally {
    await localPrisma.$disconnect();
  }
}

async function runLiveSandboxFlow() {
  console.log('2) Live :3001 API End-to-End Flow on Demo Sandbox (userId = 2)...');

  const u1Pwd = getUser1Password();
  const [demoLogin, u1Login] = await Promise.all([
    apiJson('/api/auth/demo-login', { method: 'POST', body: '{}' }),
    apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'cheeseburger', password: u1Pwd }),
    }),
  ]);
  assert.equal(demoLogin.status, 200, 'Demo login must succeed');
  assert.equal(u1Login.status, 200, `User #1 login failed: ${JSON.stringify(u1Login.data)}`);
  const demoToken: string = demoLogin.data.accessToken;
  const u1Token: string = u1Login.data.accessToken;
  assert.ok(demoToken, 'Demo accessToken required');
  assert.ok(u1Token, 'User #1 accessToken required');

  // Read User #1 baseline notification count before test (read-only check!)
  const u1NotifBefore = await apiJson('/api/notifications?limit=5', { token: u1Token });
  assert.equal(u1NotifBefore.status, 200, 'User #1 notifications GET must succeed');

  // Snapshot original Telegram & rules state for cleanup
  const origRulesRes = await apiJson<any[]>('/api/rules', { token: demoToken });
  assert.equal(origRulesRes.status, 200, 'Demo rules list must succeed');

  const createdRuleIds: number[] = [];
  const createdLineItemIds: number[] = [];
  let createdTxId: number | null = null;
  const createdNotifIdsToDelete: number[] = [];

  try {
    // A. Create Merchant Rule on Demo Sandbox
    const ruleRes = await apiJson('/api/rules', {
      method: 'POST',
      token: demoToken,
      body: JSON.stringify({
        name: 'E2E Coffee Rule',
        pattern: 'kopi|kenangan|!refund',
        matchField: 'ANY',
        targetType: 'EXPENSE',
        targetCategory: 'Coffee & Nicotine',
        priority: 1,
        isActive: true,
      }),
    });
    assert.equal(ruleRes.status, 201, `Rule creation failed: ${JSON.stringify(ruleRes.data)}`);
    createdRuleIds.push(ruleRes.data.id);

    const ruleTest = await apiJson('/api/rules/test', {
      method: 'POST',
      token: demoToken,
      body: JSON.stringify({ label: 'Kopi Kenangan Mantan 32rb' }),
    });
    assert.equal(ruleTest.status, 200);
    assert.equal(ruleTest.data.matched, true);
    assert.equal(ruleTest.data.targetCategory, 'Coffee & Nicotine');
    console.log('   Merchant Rule CRUD & Go match test OK.');

    // B. Create two temporary PayLater bills due tomorrow (H-1 in WIB) on active cycle
    const nowJkt = new Date(Date.now() + 7 * 3600 * 1000);
    const tomorrow = new Date(nowJkt.getTime() + 24 * 3600 * 1000);
    const dueMonth = tomorrow.getUTCMonth() + 1;
    const dueYear = tomorrow.getUTCFullYear();
    const dueDay = tomorrow.getUTCDate();

    for (const label of ['E2E Bill To Settle', 'E2E Bill To Defer']) {
      const liRes = await apiJson('/api/credit/line-items', {
        method: 'POST',
        token: demoToken,
        body: JSON.stringify({
          title: label,
          merchantOrPlatform: 'SPayLater',
          category: 'PAYLATER',
          principalAmount: 125000,
          monthlyAmount: 125000,
          tenorMonths: 1,
          startMonth: dueMonth,
          startYear: dueYear,
          dueDay,
          cutoffDay: 15,
        }),
      });
      assert.equal(
        liRes.status,
        201,
        `Create temporary bill failed: ${JSON.stringify(liRes.data)}`,
      );
      const itemId = liRes.data?.items?.[0]?.id;
      assert.ok(itemId, 'Created line item id required');
      createdLineItemIds.push(itemId);
    }

    // C. Verify Cron fails cleanly without secret (401), succeeds with CRON_SECRET, and dedupes on repeat!
    const badCron = await apiJson('/api/cron/daily-digest', {
      method: 'POST',
      cronSecret: 'wrong-secret',
      body: JSON.stringify({ dryRun: true, includeDemo: true }),
    });
    assert.equal(badCron.status, 401, 'Cron without valid secret must return 401');

    const cron1 = await apiJson('/api/cron/daily-digest', {
      method: 'POST',
      cronSecret: CRON_SECRET,
      body: JSON.stringify({ dryRun: true, includeDemo: true }),
    });
    assert.equal(cron1.status, 200, `Cron daily digest failed: ${JSON.stringify(cron1.data)}`);
    const u2Cron1 = (cron1.data.results || []).find((r: any) => r.userId === 2);
    assert.ok(u2Cron1, 'Demo user #2 must be evaluated when includeDemo=true');
    assert.ok(
      u2Cron1.createdNotifications >= 2,
      `Expected >=2 created bill notifications, got ${JSON.stringify(u2Cron1)}`,
    );

    const cron2 = await apiJson('/api/cron/daily-digest', {
      method: 'POST',
      cronSecret: CRON_SECRET,
      body: JSON.stringify({ dryRun: true, includeDemo: true }),
    });
    assert.equal(cron2.status, 200);
    const u2Cron2 = (cron2.data.results || []).find((r: any) => r.userId === 2);
    assert.equal(
      u2Cron2.createdNotifications,
      0,
      'Second Cron trigger on same day MUST create 0 duplicate notifications',
    );
    console.log('   Adaptive Cron auth + daily-digest + repeat-dedupe (0 spam) verified OK.');

    // D. Live SSE stream + Telegram webhook quick-add + real-time push reception
    const tgCfg = await apiJson('/api/telegram/config', {
      method: 'PATCH',
      token: demoToken,
      body: JSON.stringify({
        botToken: '999999:E2E-Dummy-Token-ABC',
        allowedChatId: '777888999',
        enabled: true,
        notifyOnCron: false,
        rotateWebhookSecret: true,
      }),
    });
    assert.equal(tgCfg.status, 200, `Telegram config update failed: ${JSON.stringify(tgCfg.data)}`);
    assert.equal(tgCfg.data.hasBotToken, true);
    assert.ok(tgCfg.data.webhookSecret, 'Webhook secret expected');
    assert.ok(
      !JSON.stringify(tgCfg.data).includes('E2E-Dummy-Token-ABC'),
      'Telegram config response must never leak plaintext botToken',
    );

    // Open SSE stream for Demo Sandbox and listen for notification event!
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${API_BASE}/api/notifications/stream`, {
      headers: {
        Authorization: `Bearer ${demoToken}`,
        Accept: 'text/event-stream',
      },
      signal: sseAbort.signal,
    });
    assert.equal(sseRes.status, 200, 'SSE stream must connect with HTTP 200');
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();

    const waitForEvent = async (expectedSubstring: string, timeoutMs = 4000) => {
      let buf = '';
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const chunk = await Promise.race([
          reader.read(),
          new Promise<{ done: true; value: undefined }>((resolve) =>
            setTimeout(() => resolve({ done: true, value: undefined }), 1000),
          ),
        ]);
        if (chunk.value) {
          buf += decoder.decode(chunk.value, { stream: true });
          if (buf.includes(expectedSubstring)) return buf;
        }
        if (chunk.done && !chunk.value) continue;
      }
      throw new Error(`Timed out waiting for SSE event "${expectedSubstring}". Got:\n${buf}`);
    };

    const connFrame = await waitForEvent('event: connected');
    assert.ok(connFrame.includes('event: connected'));

    // Reject wrong webhook secret (401)
    const badWh = await apiJson('/api/telegram/webhook/2', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' },
      body: JSON.stringify({ message: { chat: { id: 777888999 }, text: 'kopi 32rb cash' } }),
    });
    assert.equal(badWh.status, 401);

    // Trigger valid Telegram quick-add webhook while SSE listener is open!
    const goodWh = await apiJson('/api/telegram/webhook/2', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': tgCfg.data.webhookSecret },
      body: JSON.stringify({
        message: { chat: { id: 777888999 }, text: 'kopi kenangan 32rb cash' },
      }),
    });
    assert.equal(goodWh.status, 200, `Webhook failed: ${JSON.stringify(goodWh.data)}`);
    assert.equal(goodWh.data.handled, true);
    createdTxId = goodWh.data?.committed?.record?.id ?? null;
    assert.ok(createdTxId, 'Telegram quick-add must persist Transaction');

    const pushFrame = await waitForEvent('event: notification');
    assert.ok(pushFrame.includes('CREATED'), `Expected CREATED SSE frame, got: ${pushFrame}`);
    sseAbort.abort();

    // Verify 2-Way Telegram /summary + tx:undo callback cleanly deletes temp tx!
    const sumWh = await apiJson('/api/telegram/webhook/2', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': tgCfg.data.webhookSecret },
      body: JSON.stringify({ message: { chat: { id: 777888999 }, text: '/summary' } }),
    });
    assert.equal(sumWh.status, 200);
    assert.equal(sumWh.data.handled, true);

    const undoCb = await apiJson('/api/telegram/webhook/2', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': tgCfg.data.webhookSecret },
      body: JSON.stringify({
        callback_query: {
          id: 'e2e-cb-undo',
          from: { id: 777888999 },
          data: `tx:undo:${createdTxId}`,
          message: { chat: { id: 777888999 }, message_id: 901 },
        },
      }),
    });
    assert.equal(undoCb.status, 200);
    assert.equal(undoCb.data.handled, true);
    createdTxId = null; // Already undone cleanly via 2-way callback

    const hkRes = await apiJson('/api/cron/housekeeping', {
      method: 'POST',
      cronSecret: CRON_SECRET,
      body: JSON.stringify({ dryRun: true }),
    });
    assert.equal(hkRes.status, 200);
    assert.equal(hkRes.data.dryRun, true);
    assert.equal(hkRes.data.policy.auditLogRetentionDays, 180);

    console.log('   Live SSE stream + Telegram Webhook + 2-Way Callback Undo + Housekeeping verified OK.');

    // E. 1-Click MARK_PAID & DEFER_NEXT_CYCLE + IDOR check
    const notifList = await apiJson('/api/notifications?status=ALL&limit=50', {
      token: demoToken,
    });
    assert.equal(notifList.status, 200);
    const items: any[] = notifList.data.items || [];

    const settleNotif = items.find(
      (n) => n.actionPayloadJson?.lineItemId === createdLineItemIds[0],
    );
    const deferNotif = items.find(
      (n) => n.actionPayloadJson?.lineItemId === createdLineItemIds[1],
    );
    const tgNotif = items.find(
      (n) => n.type === 'TELEGRAM_CAPTURE' && n.actionPayloadJson?.txId === createdTxId,
    );
    if (settleNotif) createdNotifIdsToDelete.push(settleNotif.id);
    if (deferNotif) createdNotifIdsToDelete.push(deferNotif.id);
    if (tgNotif) createdNotifIdsToDelete.push(tgNotif.id);

    assert.ok(settleNotif, 'Settle bill notification must exist');
    assert.ok(deferNotif, 'Defer bill notification must exist');

    // IDOR: User #1 attempting Demo user's notification (or vice versa)
    const idorAttempt = await apiJson(`/api/notifications/${settleNotif.id}/action`, {
      method: 'POST',
      token: u1Token,
      body: JSON.stringify({ action: 'DISMISS' }),
    });
    assert.ok(
      idorAttempt.status === 403 || idorAttempt.status === 404,
      `IDOR attempt must be blocked (got ${idorAttempt.status})`,
    );

    // 1-Click MARK_PAID
    const markPaidRes = await apiJson(`/api/notifications/${settleNotif.id}/action`, {
      method: 'POST',
      token: demoToken,
      body: JSON.stringify({ action: 'MARK_PAID' }),
    });
    assert.equal(markPaidRes.status, 200, `MARK_PAID failed: ${JSON.stringify(markPaidRes.data)}`);
    assert.equal(markPaidRes.data.notification.status, 'ACTIONED');
    assert.equal(markPaidRes.data.sideEffect.isSettled, true);

    // 1-Click DEFER_NEXT_CYCLE
    const deferRes = await apiJson(`/api/notifications/${deferNotif.id}/action`, {
      method: 'POST',
      token: demoToken,
      body: JSON.stringify({ action: 'DEFER_NEXT_CYCLE' }),
    });
    assert.equal(deferRes.status, 200, `DEFER_NEXT_CYCLE failed: ${JSON.stringify(deferRes.data)}`);
    assert.equal(deferRes.data.notification.status, 'ACTIONED');
    assert.equal(deferRes.data.sideEffect.shiftedCount, 1);

    console.log('   1-Click MARK_PAID, DEFER_NEXT_CYCLE & IDOR isolation verified OK.');
  } finally {
    // Cleanup temporary Demo Sandbox mutations
    if (createdTxId) {
      await apiJson(`/api/finance/transactions/${createdTxId}`, {
        method: 'DELETE',
        token: demoToken,
      }).catch(() => {});
    }
    for (const liId of createdLineItemIds) {
      await apiJson(`/api/credit/line-items/${liId}`, {
        method: 'DELETE',
        token: demoToken,
      }).catch(() => {});
    }
    for (const rId of createdRuleIds) {
      await apiJson(`/api/rules/${rId}`, {
        method: 'DELETE',
        token: demoToken,
      }).catch(() => {});
    }
    await apiJson('/api/telegram/config', {
      method: 'PATCH',
      token: demoToken,
      body: JSON.stringify({
        botToken: null,
        allowedChatId: null,
        enabled: false,
        notifyOnCron: false,
      }),
    }).catch(() => {});
    if (createdNotifIdsToDelete.length > 0 && process.env.DATABASE_URL) {
      const neonPrisma = new PrismaClient({
        datasources: { db: { url: process.env.DATABASE_URL } },
      });
      await neonPrisma.erpNotification
        .deleteMany({ where: { userId: 2, id: { in: createdNotifIdsToDelete } } })
        .catch(() => {});
      await neonPrisma.$disconnect().catch(() => {});
    }
    console.log('   Temporary Demo Sandbox records cleaned up.');
  }
}

async function main() {
  await runLocalDbChecks();
  await runLiveSandboxFlow();
  console.log('ALL LAYER 3 NOTIFICATION / CRON / RULES / TELEGRAM E2E CHECKS PASSED!');
}

main().catch((err) => {
  console.error('ERP Notifications E2E FAILED:', err);
  process.exit(1);
});
