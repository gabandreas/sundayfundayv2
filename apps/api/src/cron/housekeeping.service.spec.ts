import { HttpException } from '@nestjs/common';
import { HousekeepingService } from './housekeeping.service';
import { RateLimiterService } from '../auth/rate-limiter.service';

describe('HousekeepingService & AI Endpoint Rate Limiter (TDD)', () => {
  it('revokes idle (>7d) & max-age (>30d) sessions, purges 6-month audit logs and 90-day notifications, and supports dryRun', async () => {
    const updateManyTokens = jest.fn(async () => ({ count: 2 }));
    const deleteManyTokens = jest.fn(async () => ({ count: 3 }));
    const deleteManyResets = jest.fn(async () => ({ count: 1 }));
    const deleteManyIdempotency = jest.fn(async () => ({ count: 4 }));
    const deleteManyAudits = jest.fn(async () => ({ count: 12 }));
    const deleteManyNotifs = jest.fn(async () => ({ count: 5 }));
    const createAudit = jest.fn(async () => ({ id: 999 }));

    const prisma: any = {
      refreshToken: {
        count: jest.fn(async () => 2),
        updateMany: updateManyTokens,
        deleteMany: deleteManyTokens,
      },
      passwordResetToken: {
        deleteMany: deleteManyResets,
      },
      idempotencyRecord: {
        deleteMany: deleteManyIdempotency,
      },
      auditLog: {
        count: jest.fn(async () => 12),
        deleteMany: deleteManyAudits,
        create: createAudit,
      },
      erpNotification: {
        count: jest.fn(async () => 5),
        deleteMany: deleteManyNotifs,
      },
      user: {
        findFirst: jest.fn(async () => ({ id: 1 })),
      },
    };

    const service = new HousekeepingService(prisma);

    const policy = service.getRetentionPolicy();
    expect(policy.sessionIdleRevokeDays).toBe(7);
    expect(policy.sessionMaxAgeDays).toBe(30);
    expect(policy.expiredTokenPurgeDays).toBe(7);
    expect(policy.auditLogRetentionDays).toBe(180);
    expect(policy.notificationRetentionDays).toBe(90);

    const dry = await service.runHygieneSweep({ dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.revokedSessions).toBe(2);
    expect(dry.purgedAuditLogs).toBe(12);
    expect(updateManyTokens).not.toHaveBeenCalled();
    expect(deleteManyAudits).not.toHaveBeenCalled();

    const live = await service.runHygieneSweep({ dryRun: false });
    expect(live.dryRun).toBe(false);
    expect(live.revokedSessions).toBe(2);
    expect(live.purgedExpiredTokens).toBe(3);
    expect(live.purgedAuditLogs).toBe(12);
    expect(live.purgedNotifications).toBe(5);
    expect(updateManyTokens).toHaveBeenCalledTimes(1);
    expect(deleteManyAudits).toHaveBeenCalledTimes(1);
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SYSTEM_HYGIENE_PURGE' }),
      }),
    );
  });

  it('persists Superadmin-configurable retention policy with safe bounds and reports tableCounts in getStatusSnapshot', async () => {
    const storedPolicy: any = {};
    const createAudit = jest.fn(async () => ({ id: 1001 }));
    const prisma: any = {
      globalConfig: {
        findFirst: jest.fn(async () => ({
          id: 1,
          userId: 1,
          financialPolicyJson: storedPolicy,
        })),
        update: jest.fn(async ({ data }: any) => {
          Object.assign(storedPolicy, data.financialPolicyJson);
          return { id: 1, financialPolicyJson: storedPolicy };
        }),
      },
      refreshToken: { count: jest.fn(async () => 4) },
      auditLog: {
        count: jest.fn(async () => 42),
        findFirst: jest.fn(async () => ({ createdAt: new Date('2026-11-28T00:00:00Z') })),
        create: createAudit,
      },
      erpNotification: { count: jest.fn(async () => 11) },
      user: { findFirst: jest.fn(async () => ({ id: 1 })) },
    };

    const service = new HousekeepingService(prisma);
    const saved = await service.updateRetentionPolicy(
      {
        auditLogRetentionDays: 365,
        sessionIdleRevokeDays: 14,
        notificationRetentionDays: 9999, // must clamp to 365
      },
      1,
    );

    expect(saved.auditLogRetentionDays).toBe(365);
    expect(saved.sessionIdleRevokeDays).toBe(14);
    expect(saved.notificationRetentionDays).toBe(365);
    expect(createAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'HYGIENE_POLICY_UPDATED' }),
      }),
    );

    const status = await service.getStatusSnapshot();
    expect(status.policy.auditLogRetentionDays).toBe(365);
    expect(status.policy.sessionIdleRevokeDays).toBe(14);
    expect(status.tableCounts).toEqual({
      refreshTokens: 4,
      auditLogs: 42,
      notifications: 11,
    });
    expect(status.lastSweepAtIso).toBe('2026-11-28T00:00:00.000Z');
  });

  it('enforces per-user sliding-window rate limits for AI/Vision endpoints cleanly with HTTP 429', () => {
    const limiter = new RateLimiterService();
    limiter.checkEndpointQuota('vision:user:7', 2, 60_000);
    limiter.checkEndpointQuota('vision:user:7', 2, 60_000);
    expect(() => limiter.checkEndpointQuota('vision:user:7', 2, 60_000)).toThrow(HttpException);
    // Isolated per user bucket
    expect(() => limiter.checkEndpointQuota('vision:user:8', 2, 60_000)).not.toThrow();
  });
});
