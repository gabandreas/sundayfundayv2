import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuditCategory, AuditSeverity, NotificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface RetentionPolicyConfig {
  sessionIdleRevokeDays: number;
  sessionMaxAgeDays: number;
  expiredTokenPurgeDays: number;
  auditLogRetentionDays: number;
  notificationRetentionDays: number;
}

export interface HygieneSweepResult {
  dryRun: boolean;
  executedAtIso: string;
  policy: RetentionPolicyConfig;
  revokedSessions: number;
  purgedExpiredTokens: number;
  purgedPasswordResets: number;
  purgedIdempotencyKeys: number;
  purgedAuditLogs: number;
  purgedNotifications: number;
}

@Injectable()
export class HousekeepingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HousekeepingService.name);
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private sweepInterval: ReturnType<typeof setInterval> | null = null;

  private lastSweepAtIso: string | null = null;

  private readonly defaultPolicy: RetentionPolicyConfig = {
    sessionIdleRevokeDays: 7,
    sessionMaxAgeDays: 30,
    expiredTokenPurgeDays: 7,
    auditLogRetentionDays: 180, // 6 months
    notificationRetentionDays: 90,
  };

  constructor(private readonly prisma: PrismaService) {}

  private clampDays(raw: unknown, fallback: number, min: number, max: number): number {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  private normalizePolicy(raw?: Partial<RetentionPolicyConfig> | null): RetentionPolicyConfig {
    return {
      sessionIdleRevokeDays: this.clampDays(
        raw?.sessionIdleRevokeDays,
        this.defaultPolicy.sessionIdleRevokeDays,
        1,
        90,
      ),
      sessionMaxAgeDays: this.clampDays(
        raw?.sessionMaxAgeDays,
        this.defaultPolicy.sessionMaxAgeDays,
        7,
        180,
      ),
      expiredTokenPurgeDays: this.clampDays(
        raw?.expiredTokenPurgeDays,
        this.defaultPolicy.expiredTokenPurgeDays,
        1,
        60,
      ),
      auditLogRetentionDays: this.clampDays(
        raw?.auditLogRetentionDays,
        this.defaultPolicy.auditLogRetentionDays,
        30,
        730,
      ),
      notificationRetentionDays: this.clampDays(
        raw?.notificationRetentionDays,
        this.defaultPolicy.notificationRetentionDays,
        14,
        365,
      ),
    };
  }

  async loadPersistedPolicy(): Promise<RetentionPolicyConfig> {
    try {
      if (typeof (this.prisma as any)?.globalConfig?.findFirst !== 'function') {
        return { ...this.defaultPolicy };
      }
      const ownerCfg = await this.prisma.globalConfig.findFirst({
        orderBy: { userId: 'asc' },
        select: { financialPolicyJson: true },
      });
      const rawPolicy = (ownerCfg?.financialPolicyJson as any)?.systemHygiene;
      if (rawPolicy && typeof rawPolicy === 'object') {
        return this.normalizePolicy(rawPolicy);
      }
    } catch {
      // Fallback safely to defaults
    }
    return { ...this.defaultPolicy };
  }

  async updateRetentionPolicy(
    patch: Partial<RetentionPolicyConfig>,
    actorUserId: number = 1,
  ): Promise<RetentionPolicyConfig> {
    const current = await this.loadPersistedPolicy();
    const next = this.normalizePolicy({ ...current, ...patch });

    if (typeof (this.prisma as any)?.globalConfig?.findFirst === 'function') {
      const ownerCfg = await this.prisma.globalConfig.findFirst({
        orderBy: { userId: 'asc' },
      });
      if (ownerCfg) {
        const policyObj =
          ownerCfg.financialPolicyJson && typeof ownerCfg.financialPolicyJson === 'object'
            ? { ...(ownerCfg.financialPolicyJson as Record<string, any>) }
            : {};
        policyObj.systemHygiene = {
          ...next,
          updatedAtIso: new Date().toISOString(),
        };
        await this.prisma.globalConfig.update({
          where: { id: ownerCfg.id },
          data: { financialPolicyJson: policyObj as any },
        });
      }
    }

    try {
      if (typeof (this.prisma as any)?.auditLog?.create === 'function') {
        await this.prisma.auditLog.create({
          data: {
            userId: actorUserId,
            action: 'HYGIENE_POLICY_UPDATED',
            category: AuditCategory.SETTINGS,
            severity: AuditSeverity.INFO,
            summary: `Updated retention policy: ${next.sessionIdleRevokeDays}d idle session revoke, ${next.auditLogRetentionDays}d system log retention, ${next.notificationRetentionDays}d notification retention.`,
            details: JSON.stringify(next),
          },
        });
      }
    } catch {
      // Non-blocking audit record
    }

    return next;
  }

  onModuleInit() {
    // Non-serverless runtimes (local dev / persistent Node container) auto-sweep every 12h;
    // Vercel serverless invokes POST /api/cron/daily-digest cleanly via vercel.json.
    if (process.env.NODE_ENV === 'test' || process.env.VERCEL) {
      return;
    }
    this.startupTimer = setTimeout(() => {
      void this.runHygieneSweep({ dryRun: false }).catch((err: any) => {
        this.logger.warn(`Background hygiene startup sweep skipped: ${err?.message ?? 'unknown error'}`);
      });
    }, 20_000);
    if (typeof this.startupTimer.unref === 'function') {
      this.startupTimer.unref();
    }

    const twelveHoursMs = 12 * 60 * 60 * 1000;
    this.sweepInterval = setInterval(() => {
      void this.runHygieneSweep({ dryRun: false }).catch((err: any) => {
        this.logger.warn(`Background hygiene interval sweep skipped: ${err?.message ?? 'unknown error'}`);
      });
    }, twelveHoursMs);
    if (typeof this.sweepInterval.unref === 'function') {
      this.sweepInterval.unref();
    }
  }

  onModuleDestroy() {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
  }

  getRetentionPolicy(): RetentionPolicyConfig {
    return { ...this.defaultPolicy };
  }

  async getStatusSnapshot() {
    const res = await this.runHygieneSweep({ dryRun: true });
    const [totalTokens, totalAudits, totalNotifs, latestPurge] = await Promise.all([
      typeof this.prisma.refreshToken?.count === 'function'
        ? this.prisma.refreshToken.count().catch(() => 0)
        : Promise.resolve(0),
      typeof this.prisma.auditLog?.count === 'function'
        ? this.prisma.auditLog.count().catch(() => 0)
        : Promise.resolve(0),
      typeof this.prisma.erpNotification?.count === 'function'
        ? this.prisma.erpNotification.count().catch(() => 0)
        : Promise.resolve(0),
      typeof (this.prisma as any).auditLog?.findFirst === 'function'
        ? this.prisma.auditLog
            .findFirst({
              where: { action: 'SYSTEM_HYGIENE_PURGE' },
              orderBy: { createdAt: 'desc' },
              select: { createdAt: true },
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    return {
      policy: res.policy,
      lastSweepAtIso:
        this.lastSweepAtIso ??
        (latestPurge?.createdAt ? new Date(latestPurge.createdAt).toISOString() : null),
      tableCounts: {
        refreshTokens: totalTokens,
        auditLogs: totalAudits,
        notifications: totalNotifs,
      },
      eligibleForSweep: {
        staleActiveSessions: res.revokedSessions,
        oldAuditLogs: res.purgedAuditLogs,
        oldNotifications: res.purgedNotifications,
      },
    };
  }

  async runHygieneSweep(options?: {
    dryRun?: boolean;
    sessionIdleDays?: number;
    sessionMaxAgeDays?: number;
    expiredTokenPurgeDays?: number;
    auditRetentionDays?: number;
    notificationRetentionDays?: number;
  }): Promise<HygieneSweepResult> {
    const dryRun = Boolean(options?.dryRun);
    const persisted = await this.loadPersistedPolicy();
    const policy: RetentionPolicyConfig = this.normalizePolicy({
      sessionIdleRevokeDays: options?.sessionIdleDays ?? persisted.sessionIdleRevokeDays,
      sessionMaxAgeDays: options?.sessionMaxAgeDays ?? persisted.sessionMaxAgeDays,
      expiredTokenPurgeDays: options?.expiredTokenPurgeDays ?? persisted.expiredTokenPurgeDays,
      auditLogRetentionDays: options?.auditRetentionDays ?? persisted.auditLogRetentionDays,
      notificationRetentionDays:
        options?.notificationRetentionDays ?? persisted.notificationRetentionDays,
    });

    const now = new Date();
    const idleCutoff = new Date(
      now.getTime() - policy.sessionIdleRevokeDays * 86400000,
    );
    const maxAgeCutoff = new Date(
      now.getTime() - policy.sessionMaxAgeDays * 86400000,
    );
    const expiredPurgeCutoff = new Date(
      now.getTime() - policy.expiredTokenPurgeDays * 86400000,
    );
    const auditCutoff = new Date(
      now.getTime() - policy.auditLogRetentionDays * 86400000,
    );
    const notifCutoff = new Date(
      now.getTime() - policy.notificationRetentionDays * 86400000,
    );

    const staleSessionWhere = {
      revokedAt: null,
      OR: [
        { lastUsedAt: { lt: idleCutoff } },
        { createdAt: { lt: maxAgeCutoff } },
      ],
    };

    const expiredOrOldRevokedWhere = {
      OR: [
        { expiresAt: { lt: expiredPurgeCutoff } },
        { revokedAt: { lt: expiredPurgeCutoff } },
      ],
    };

    const oldAuditWhere = {
      createdAt: { lt: auditCutoff },
    };

    const oldNotifWhere = {
      status: {
        in: [NotificationStatus.ACTIONED, NotificationStatus.DISMISSED],
      },
      updatedAt: { lt: notifCutoff },
    };

    if (dryRun) {
      const [staleCount, auditCount, notifCount] = await Promise.all([
        this.prisma.refreshToken.count({ where: staleSessionWhere }),
        this.prisma.auditLog.count({ where: oldAuditWhere }),
        this.prisma.erpNotification.count({ where: oldNotifWhere }),
      ]);
      return {
        dryRun: true,
        executedAtIso: now.toISOString(),
        policy,
        revokedSessions: staleCount,
        purgedExpiredTokens: 0,
        purgedPasswordResets: 0,
        purgedIdempotencyKeys: 0,
        purgedAuditLogs: auditCount,
        purgedNotifications: notifCount,
      };
    }

    const [
      revokedRes,
      purgedTokensRes,
      purgedResetsRes,
      purgedIdemRes,
      purgedAuditsRes,
      purgedNotifsRes,
    ] = await Promise.all([
      this.prisma.refreshToken.updateMany({
        where: staleSessionWhere,
        data: {
          revokedAt: now,
          revokeReason: 'AUTO_IDLE_REVOKE',
        },
      }),
      this.prisma.refreshToken.deleteMany({ where: expiredOrOldRevokedWhere }),
      this.prisma.passwordResetToken.deleteMany({
        where: {
          OR: [{ expiresAt: { lt: now } }, { usedAt: { lt: expiredPurgeCutoff } }],
        },
      }),
      this.prisma.idempotencyRecord.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      this.prisma.auditLog.deleteMany({ where: oldAuditWhere }),
      this.prisma.erpNotification.deleteMany({ where: oldNotifWhere }),
    ]);

    const totalTouched =
      revokedRes.count +
      purgedTokensRes.count +
      purgedResetsRes.count +
      purgedIdemRes.count +
      purgedAuditsRes.count +
      purgedNotifsRes.count;

    if (totalTouched > 0) {
      try {
        const owner = await this.prisma.user.findFirst({
          where: { status: 'ACTIVE' },
          orderBy: { id: 'asc' },
          select: { id: true },
        });
        if (owner) {
          await this.prisma.auditLog.create({
            data: {
              userId: owner.id,
              action: 'SYSTEM_HYGIENE_PURGE',
              category: AuditCategory.SETTINGS,
              severity: AuditSeverity.INFO,
              summary: `Auto-hygiene swept ${revokedRes.count} idle/expired session(s), deleted ${purgedTokensRes.count} stale token(s), and purged ${purgedAuditsRes.count} audit log(s) older than ${policy.auditLogRetentionDays}d.`,
              details: JSON.stringify({
                revokedSessions: revokedRes.count,
                purgedExpiredTokens: purgedTokensRes.count,
                purgedPasswordResets: purgedResetsRes.count,
                purgedIdempotencyKeys: purgedIdemRes.count,
                purgedAuditLogs: purgedAuditsRes.count,
                purgedNotifications: purgedNotifsRes.count,
              }),
            },
          });
        }
      } catch {
        // Non-blocking audit record creation
      }
    }

    this.lastSweepAtIso = now.toISOString();

    return {
      dryRun: false,
      executedAtIso: now.toISOString(),
      policy,
      revokedSessions: revokedRes.count,
      purgedExpiredTokens: purgedTokensRes.count,
      purgedPasswordResets: purgedResetsRes.count,
      purgedIdempotencyKeys: purgedIdemRes.count,
      purgedAuditLogs: purgedAuditsRes.count,
      purgedNotifications: purgedNotifsRes.count,
    };
  }
}
