import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GoBridgeService } from '../calculator/go-bridge.service';
import { analyzePortfolioTs, PortfolioHoldingInput } from '../calculator/erp-engines';

@Injectable()
export class PortfolioSelectors {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly goBridge?: GoBridgeService,
  ) {}

  async listForUser(userId: number, plannedTopUpRp: number = 0) {
    const raw = await this.prisma.portfolioHolding.findMany({
      where: { userId, isActive: true },
      orderBy: [{ currentValueRp: 'desc' }, { id: 'asc' }],
    });

    const txRows: any[] =
      typeof (this.prisma as any).portfolioTransaction?.findMany === 'function'
        ? await (this.prisma as any).portfolioTransaction.findMany({
            where: { userId },
            orderBy: [{ txDate: 'desc' }, { id: 'desc' }],
          })
        : [];
    const txByHolding = new Map<number, any[]>();
    for (const tx of txRows) {
      const arr = txByHolding.get(tx.holdingId) ?? [];
      arr.push(tx);
      txByHolding.set(tx.holdingId, arr);
    }

    const asOfDateIso = new Date().toISOString().slice(0, 10);
    const goInputs: PortfolioHoldingInput[] = raw.map((h: any) => ({
      id: h.id,
      name: String(h.name || ''),
      assetClass: String(h.assetClass || 'MONEY_MARKET'),
      currencyCode: String(h.currencyCode || 'IDR'),
      fxRateToIdr: Number(h.fxRateToIdr) || 1,
      costBasisRp: Math.round(Number(h.costBasisRp) || 0),
      currentValueRp: Math.round(Number(h.currentValueRp) || 0),
      targetWeightPct: Number(h.targetWeightPct) || 0,
      acquiredDateIso: h.acquiredDate ? new Date(h.acquiredDate).toISOString().slice(0, 10) : '',
      transactions: (txByHolding.get(h.id) ?? []).map((tx) => ({
        type: String(tx.type || 'BUY'),
        txDateIso: new Date(tx.txDate).toISOString().slice(0, 10),
        amountIdr: Math.round(Number(tx.amountIdr) || 0),
        feeIdr: Math.round(Number(tx.feeIdr) || 0),
      })),
    }));

    const analytics = this.goBridge
      ? await this.goBridge.analyzePortfolio({
          asOfDateIso,
          plannedTopUpRp: Math.max(0, Math.round(plannedTopUpRp || 0)),
          holdings: goInputs,
        })
      : analyzePortfolioTs({
          asOfDateIso,
          plannedTopUpRp: Math.max(0, Math.round(plannedTopUpRp || 0)),
          holdings: goInputs,
        });

    const metricById = new Map((analytics.holdings ?? []).map((m) => [m.holdingId, m]));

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

      const m = metricById.get(h.id);
      return {
        ...h,
        costBasisRp: cost,
        currentValueRp: current,
        unrealizedGainLossRp: gainLoss,
        unrealizedReturnPct: returnPct,
        annualizedReturnPct: m?.annualizedReturnPct ?? returnPct,
        actualWeightPct: m?.actualWeightPct ?? 0,
        targetWeightPct: Number(h.targetWeightPct) || 0,
        driftPct: m?.driftPct ?? 0,
        transactions: txByHolding.get(h.id) ?? [],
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
        overallAnnualizedReturnPct: analytics.overallAnnualizedReturnPct,
      },
      allocationByClass,
      topUpSuggestions: analytics.topUpSuggestions ?? [],
    };
  }
}
