import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PortfolioSelectors {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: number) {
    const raw = await this.prisma.portfolioHolding.findMany({
      where: { userId, isActive: true },
      orderBy: [{ currentValueRp: 'desc' }, { id: 'asc' }],
    });

    let totalCostBasisRp = 0;
    let totalCurrentValueRp = 0;
    const byClass = new Map<string, { assetClass: string; costBasisRp: number; currentValueRp: number; count: number }>();

    const holdings = raw.map((h: any) => {
      const cost = Math.round(Number(h.costBasisRp) || 0);
      const current = Math.round(Number(h.currentValueRp) || 0);
      const gainLoss = current - cost;
      const returnPct = cost > 0 ? Math.round(((current - cost) / cost) * 1000) / 10 : 0;
      totalCostBasisRp += cost;
      totalCurrentValueRp += current;

      const cls = String(h.assetClass || 'MONEY_MARKET');
      const curCls = byClass.get(cls) ?? {
        assetClass: cls,
        costBasisRp: 0,
        currentValueRp: 0,
        count: 0,
      };
      curCls.costBasisRp += cost;
      curCls.currentValueRp += current;
      curCls.count += 1;
      byClass.set(cls, curCls);

      return {
        ...h,
        costBasisRp: cost,
        currentValueRp: current,
        unrealizedGainLossRp: gainLoss,
        unrealizedReturnPct: returnPct,
      };
    });

    const unrealizedGainLossRp = totalCurrentValueRp - totalCostBasisRp;
    const unrealizedReturnPct =
      totalCostBasisRp > 0
        ? Math.round(((totalCurrentValueRp - totalCostBasisRp) / totalCostBasisRp) * 1000) / 10
        : 0;

    const allocationByClass = Array.from(byClass.values()).map((c) => ({
      ...c,
      sharePct:
        totalCurrentValueRp > 0
          ? Math.round((c.currentValueRp / totalCurrentValueRp) * 1000) / 10
          : 0,
    }));

    return {
      holdings,
      summary: {
        holdingCount: holdings.length,
        totalCostBasisRp,
        totalCurrentValueRp,
        unrealizedGainLossRp,
        unrealizedReturnPct,
      },
      allocationByClass,
    };
  }
}
