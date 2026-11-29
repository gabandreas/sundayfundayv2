import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReceivablesSelectors {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: number, referenceDate: Date = new Date()) {
    const items = await this.prisma.receivable.findMany({
      where: { userId },
      include: {
        payments: {
          orderBy: [{ paidDate: 'desc' }, { id: 'desc' }],
        },
      },
      orderBy: [{ status: 'asc' }, { issuedDate: 'desc' }, { id: 'desc' }],
    });

    const refMs = referenceDate.getTime();
    let totalOpenRp = 0;
    let collectedTotalRp = 0;
    let writtenOffTotalRp = 0;
    let d0_7Rp = 0;
    let d8_30Rp = 0;
    let d31PlusRp = 0;
    let overdueCount = 0;

    const mapped = items.map((r: any) => {
      const principal = Math.round(Number(r.principalRp) || 0);
      const paid = Math.round(Number(r.paidAmountRp) || 0);
      const remaining = Math.max(0, principal - paid);
      collectedTotalRp += paid;

      const issuedMs = new Date(r.issuedDate).getTime();
      const ageDays = Math.max(0, Math.floor((refMs - issuedMs) / 86_400_000));
      const isClosed = r.status === 'SETTLED' || r.status === 'WRITTEN_OFF';
      const isOverdue = Boolean(
        !isClosed &&
          r.expectedDueDate &&
          new Date(r.expectedDueDate).getTime() < refMs &&
          remaining > 0,
      );

      if (r.status === 'WRITTEN_OFF') {
        writtenOffTotalRp += remaining;
      } else if (remaining > 0 && r.status !== 'SETTLED') {
        totalOpenRp += remaining;
        if (ageDays <= 7) d0_7Rp += remaining;
        else if (ageDays <= 30) d8_30Rp += remaining;
        else d31PlusRp += remaining;
        if (isOverdue) overdueCount++;
      }

      return {
        ...r,
        principalRp: principal,
        paidAmountRp: paid,
        remainingRp: remaining,
        ageDays,
        isOverdue,
      };
    });

    const byPerson = new Map<
      string,
      {
        counterparty: string;
        openRp: number;
        collectedRp: number;
        openCount: number;
        overdueCount: number;
      }
    >();

    for (const item of mapped) {
      const personKey = String(item.counterparty || 'Unknown').trim();
      const entry = byPerson.get(personKey) ?? {
        counterparty: personKey,
        openRp: 0,
        collectedRp: 0,
        openCount: 0,
        overdueCount: 0,
      };
      entry.collectedRp += item.paidAmountRp;
      if (item.status !== 'SETTLED' && item.status !== 'WRITTEN_OFF' && item.remainingRp > 0) {
        entry.openRp += item.remainingRp;
        entry.openCount += 1;
        if (item.isOverdue) entry.overdueCount += 1;
      }
      byPerson.set(personKey, entry);
    }

    const perPersonSummary = Array.from(byPerson.values()).sort(
      (a, b) => b.openRp - a.openRp || b.collectedRp - a.collectedRp,
    );

    return {
      items: mapped,
      perPersonSummary,
      summary: {
        totalOpenRp,
        collectedTotalRp,
        writtenOffTotalRp,
        openCount: mapped.filter(
          (i: any) => i.status !== 'SETTLED' && i.status !== 'WRITTEN_OFF' && i.remainingRp > 0,
        ).length,
        agingBuckets: {
          d0_7Rp,
          d8_30Rp,
          d31PlusRp,
          overdueCount,
        },
      },
    };
  }
}
