import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GoBridgeService } from '../calculator/go-bridge.service';
import {
  RuleEvalItem,
  RuleEvalMatch,
  TransactionRuleInput,
} from '../calculator/erp-engines';

@Injectable()
export class RulesSelectors {
  constructor(
    private readonly prisma: PrismaService,
    private readonly goBridge: GoBridgeService,
  ) {}

  async listForUser(userId: number) {
    return this.prisma.transactionRule.findMany({
      where: { userId },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }],
    });
  }

  async matchItemsForUser(
    userId: number,
    items: RuleEvalItem[],
  ): Promise<RuleEvalMatch[]> {
    if (!items.length) return [];
    const activeRules = await this.prisma.transactionRule.findMany({
      where: { userId, isActive: true },
      orderBy: [{ priority: 'asc' }, { id: 'asc' }],
    });
    if (!activeRules.length) {
      return items.map((it) => ({
        refId: it.refId,
        matched: false,
        markRecurring: false,
      }));
    }

    const mappedRules: TransactionRuleInput[] = activeRules.map((r) => ({
      id: r.id,
      name: r.name,
      pattern: r.pattern,
      matchField: r.matchField,
      targetType: r.targetType,
      targetCategory: r.targetCategory,
      targetBucketKey: r.targetBucketKey ?? '',
      fixedEssentialCategory: r.fixedEssentialCategory ?? '',
      markRecurring: r.markRecurring,
      priority: r.priority,
      isActive: r.isActive,
    }));

    const res = await this.goBridge.matchTransactionRules({
      rules: mappedRules,
      items,
    });
    return res.matches;
  }

  async matchSingleForUser(
    userId: number,
    label: string,
    merchant?: string,
  ): Promise<RuleEvalMatch> {
    const matches = await this.matchItemsForUser(userId, [
      { refId: 'single', label, merchant: merchant ?? '' },
    ]);
    return (
      matches[0] ?? {
        refId: 'single',
        matched: false,
        markRecurring: false,
      }
    );
  }
}
