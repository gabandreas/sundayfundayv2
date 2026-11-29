import { Injectable } from '@nestjs/common';
import { NotificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsSelectors {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(
    userId: number,
    options?: { status?: 'UNREAD' | 'ALL'; limit?: number },
  ) {
    const mode = options?.status === 'UNREAD' ? 'UNREAD' : 'ALL';
    const limit = Math.min(Math.max(options?.limit ?? 40, 1), 100);
    const now = new Date();

    const rows = await this.prisma.erpNotification.findMany({
      where: {
        userId,
        ...(mode === 'UNREAD'
          ? {
              status: { in: [NotificationStatus.UNREAD, NotificationStatus.SNOOZED] },
            }
          : {
              status: { not: NotificationStatus.DISMISSED },
            }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });

    const visibleItems = rows.filter((row) => {
      if (row.status === NotificationStatus.SNOOZED && row.snoozedUntil) {
        return new Date(row.snoozedUntil).getTime() <= now.getTime();
      }
      return true;
    });

    const allUnreadRows = await this.prisma.erpNotification.findMany({
      where: {
        userId,
        status: { in: [NotificationStatus.UNREAD, NotificationStatus.SNOOZED] },
      },
      select: { id: true, status: true, severity: true, snoozedUntil: true },
    });

    const activeUnread = allUnreadRows.filter((row) => {
      if (row.status === NotificationStatus.SNOOZED && row.snoozedUntil) {
        return new Date(row.snoozedUntil).getTime() <= now.getTime();
      }
      return true;
    });

    const urgentCount = activeUnread.filter((r) => r.severity === 'URGENCY').length;

    return {
      items: visibleItems,
      unreadCount: activeUnread.length,
      urgentCount,
    };
  }
}
