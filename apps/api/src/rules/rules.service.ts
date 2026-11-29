import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FixedEssentialCategory,
  RuleMatchField,
  RuleTargetType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RulesSelectors } from './rules.selectors';
import {
  CreateTransactionRuleDto,
  UpdateTransactionRuleDto,
} from './dto/transaction-rule.dto';

function sanitizeRulePattern(raw: string): string {
  const cleaned = String(raw || '')
    .split('|')
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .join('|');
  if (!cleaned) {
    throw new BadRequestException('Rule pattern must contain at least one keyword.');
  }
  return cleaned;
}

@Injectable()
export class RulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly selectors: RulesSelectors,
  ) {}

  async create(userId: number, dto: CreateTransactionRuleDto) {
    const pattern = sanitizeRulePattern(dto.pattern);
    return this.prisma.transactionRule.create({
      data: {
        userId,
        name: dto.name.trim(),
        pattern,
        matchField: dto.matchField ?? RuleMatchField.ANY,
        targetType: dto.targetType ?? RuleTargetType.EXPENSE,
        targetCategory: dto.targetCategory.trim(),
        targetBucketKey: dto.targetBucketKey?.trim() || null,
        fixedEssentialCategory: dto.fixedEssentialCategory ?? null,
        markRecurring: Boolean(dto.markRecurring),
        priority: dto.priority ?? 100,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async update(userId: number, id: number, dto: UpdateTransactionRuleDto) {
    const existing = await this.prisma.transactionRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`TransactionRule #${id} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot modify rule belonging to another user');
    }

    const pattern =
      dto.pattern !== undefined ? sanitizeRulePattern(dto.pattern) : undefined;

    return this.prisma.transactionRule.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(pattern !== undefined ? { pattern } : {}),
        ...(dto.matchField !== undefined ? { matchField: dto.matchField } : {}),
        ...(dto.targetType !== undefined ? { targetType: dto.targetType } : {}),
        ...(dto.targetCategory !== undefined
          ? { targetCategory: dto.targetCategory.trim() }
          : {}),
        ...(dto.targetBucketKey !== undefined
          ? { targetBucketKey: dto.targetBucketKey?.trim() || null }
          : {}),
        ...(dto.fixedEssentialCategory !== undefined
          ? { fixedEssentialCategory: dto.fixedEssentialCategory }
          : {}),
        ...(dto.markRecurring !== undefined
          ? { markRecurring: dto.markRecurring }
          : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async remove(userId: number, id: number) {
    const existing = await this.prisma.transactionRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`TransactionRule #${id} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot delete rule belonging to another user');
    }
    await this.prisma.transactionRule.delete({ where: { id } });
    return { deleted: true, id };
  }

  async recordHit(userId: number, ruleId: number): Promise<void> {
    const existing = await this.prisma.transactionRule.findUnique({
      where: { id: ruleId },
    });
    if (!existing || existing.userId !== userId) return;
    await this.prisma.transactionRule.update({
      where: { id: ruleId },
      data: { hitCount: { increment: 1 } },
    });
  }

  async seedDefaults(userId: number) {
    const count = await this.prisma.transactionRule.count({ where: { userId } });
    if (count > 0) {
      const rules = await this.selectors.listForUser(userId);
      return { seededCount: 0, rules };
    }

    const starterRules = [
      {
        userId,
        name: 'Daily Commute & Transit',
        pattern: 'krl|commuter|mrt|transjakarta|grab|gojek|!grabfood|!gofood',
        matchField: RuleMatchField.ANY,
        targetType: RuleTargetType.ROUTINE_BILL,
        targetCategory: 'Transport & Commute',
        targetBucketKey: 'transport',
        fixedEssentialCategory: FixedEssentialCategory.TRANSPORT,
        markRecurring: false,
        priority: 10,
        isActive: true,
      },
      {
        userId,
        name: 'Food Delivery & Convenience',
        pattern: 'grabfood|gofood|shopeefood|indomaret|alfamart|kopi|kenangan|starbucks',
        matchField: RuleMatchField.ANY,
        targetType: RuleTargetType.EXPENSE,
        targetCategory: 'Daily Food & Coffee',
        targetBucketKey: 'daily_operational',
        fixedEssentialCategory: null,
        markRecurring: false,
        priority: 20,
        isActive: true,
      },
      {
        userId,
        name: 'Internet & Mobile Data',
        pattern: 'indihome|biznet|myrepublic|telkomsel|by.u|xl|indosat',
        matchField: RuleMatchField.ANY,
        targetType: RuleTargetType.ROUTINE_BILL,
        targetCategory: 'Internet & Data',
        targetBucketKey: 'internet',
        fixedEssentialCategory: FixedEssentialCategory.INTERNET,
        markRecurring: true,
        priority: 30,
        isActive: true,
      },
      {
        userId,
        name: 'Digital & AI Subscriptions',
        pattern: 'netflix|spotify|claude|gemini|openai|chatgpt|apple|google one',
        matchField: RuleMatchField.ANY,
        targetType: RuleTargetType.CREDIT_CARD,
        targetCategory: 'AI & Digital Subscriptions',
        targetBucketKey: null,
        fixedEssentialCategory: null,
        markRecurring: true,
        priority: 40,
        isActive: true,
      },
    ];

    await this.prisma.transactionRule.createMany({ data: starterRules });
    const rules = await this.selectors.listForUser(userId);
    return { seededCount: starterRules.length, rules };
  }
}
