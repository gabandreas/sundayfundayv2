import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RateLimiterService } from './rate-limiter.service';
import { hashOpaqueToken } from './auth.utils';

describe('Session Idle Expiry, Auto-Revoke & Revoke Others (TDD)', () => {
  it('auto-revokes refresh tokens idle > 7 days during rotateRefreshToken', async () => {
    const rawToken = 'rf_idle_stale_token_1234567890';
    const tokenHash = hashOpaqueToken(rawToken);
    const eightDaysAgo = new Date(Date.now() - 8 * 86400000);
    const twentyDaysLater = new Date(Date.now() + 20 * 86400000);

    const updateToken = jest.fn(async () => ({ id: 'sess-idle-1' }));
    const prismaMock: any = {
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(async ({ where }: any) =>
          where.tokenHash === tokenHash
            ? {
                id: 'sess-idle-1',
                userId: 1,
                familyId: 'fam-1',
                tokenHash,
                deviceId: null,
                revokedAt: null,
                lastUsedAt: eightDaysAgo,
                expiresAt: twentyDaysLater,
                user: { id: 1, status: 'ACTIVE', role: 'SUPERADMIN' },
              }
            : null,
        ),
        update: updateToken,
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };

    const service = new AuthService(prismaMock, new RateLimiterService());
    await expect(
      service.rotateRefreshToken({ refreshToken: rawToken } as any, '127.0.0.1'),
    ).rejects.toThrow(UnauthorizedException);

    expect(updateToken).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sess-idle-1' },
        data: expect.objectContaining({
          revokeReason: 'AUTO_IDLE_REVOKE',
        }),
      }),
    );
  });

  it('listSessions stays read-only, filters out idle > 7d sessions, and exposes idleRevokeAt', async () => {
    const now = Date.now();
    const updateFn = jest.fn();
    const prismaMock: any = {
      refreshToken: {
        create: jest.fn(),
        findMany: jest.fn(async () => [
          {
            id: 'sess-fresh',
            deviceId: null,
            deviceName: 'Chrome Desktop',
            platform: 'WEB',
            clientIp: '127.0.0.1',
            lastUsedAt: new Date(now - 2 * 3600 * 1000),
            createdAt: new Date(now - 1 * 86400000),
            expiresAt: new Date(now + 29 * 86400000),
          },
          {
            id: 'sess-idle-8d',
            deviceId: null,
            deviceName: 'Old Tablet',
            platform: 'WEB',
            clientIp: '127.0.0.1',
            lastUsedAt: new Date(now - 8 * 86400000),
            createdAt: new Date(now - 10 * 86400000),
            expiresAt: new Date(now + 20 * 86400000),
          },
        ]),
        update: updateFn,
        updateMany: updateFn,
      },
    };

    const service = new AuthService(prismaMock, new RateLimiterService());
    const sessions: any[] = await service.listSessions(1, 'sess-fresh');
    expect(updateFn).not.toHaveBeenCalled();
    expect(sessions.length).toBe(1);
    expect(sessions[0].sessionId).toBe('sess-fresh');
    expect(sessions[0].isCurrent).toBe(true);
    expect(typeof sessions[0].idleRevokeAt).toBe('string');
  });

  it('revokeOtherSessions revokes all other active sessions while preserving currentSessionId', async () => {
    const updateManyTokens = jest.fn(async () => ({ count: 2 }));
    const prismaMock: any = {
      refreshToken: {
        create: jest.fn(),
        updateMany: updateManyTokens,
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };

    const service = new AuthService(prismaMock, new RateLimiterService());
    const res = await (service as any).revokeOtherSessions(1, 'sess-current');
    expect(res).toEqual({ success: true, revokedCount: 2 });
    expect(updateManyTokens).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 1,
          revokedAt: null,
          id: { not: 'sess-current' },
        }),
        data: expect.objectContaining({
          revokeReason: 'USER_REVOKED_OTHERS',
        }),
      }),
    );
  });
});
