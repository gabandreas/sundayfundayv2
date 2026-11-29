import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditCategory, AuditSeverity } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  CreatePortfolioHoldingDto,
  CreatePortfolioTransactionDto,
  UpdatePortfolioHoldingDto,
} from './dto/portfolio.dto';

@Injectable()
export class PortfolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async create(dto: CreatePortfolioHoldingDto, userId: number) {
    const costBasis = Math.round(dto.costBasisRp);
    const currentVal = Math.round(dto.currentValueRp);
    if (costBasis < 0 || currentVal < 0) {
      throw new BadRequestException('Holding amounts cannot be negative');
    }

    const created = await this.prisma.portfolioHolding.create({
      data: {
        userId,
        name: dto.name.trim(),
        assetClass: dto.assetClass?.trim() || 'MONEY_MARKET',
        institution: dto.institution?.trim() || '',
        units: dto.units ?? 1,
        costBasisRp: costBasis,
        currentValueRp: currentVal,
        annualYieldPct: dto.annualYieldPct ?? 0,
        currencyCode: dto.currencyCode || 'IDR',
        fxRateToIdr: dto.fxRateToIdr ?? 1,
        targetWeightPct: dto.targetWeightPct ?? 0,
        riskBucket: dto.riskBucket || 'LIQUID',
        acquiredDate: dto.acquiredDate ? new Date(dto.acquiredDate) : null,
        notes: dto.notes?.trim() || null,
        isActive: true,
      },
    });

    await this.auditLogService.record({
      category: AuditCategory.SAVINGS,
      action: 'CREATE_PORTFOLIO_HOLDING',
      severity: AuditSeverity.INFO,
      summary: `Added asset holding "${created.name}" (${created.assetClass}, Rp ${currentVal.toLocaleString('en-US')})`,
    });

    return created;
  }

  async update(id: number, dto: UpdatePortfolioHoldingDto, userId: number) {
    const existing = await this.prisma.portfolioHolding.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Holding #${id} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot modify holding belonging to another workspace');
    }
    if (
      (dto.costBasisRp !== undefined && Math.round(dto.costBasisRp) < 0) ||
      (dto.currentValueRp !== undefined && Math.round(dto.currentValueRp) < 0)
    ) {
      throw new BadRequestException('Holding amounts cannot be negative');
    }

    const updated = await this.prisma.portfolioHolding.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.assetClass !== undefined ? { assetClass: dto.assetClass.trim() } : {}),
        ...(dto.institution !== undefined ? { institution: dto.institution.trim() } : {}),
        ...(dto.units !== undefined ? { units: dto.units } : {}),
        ...(dto.costBasisRp !== undefined ? { costBasisRp: Math.round(dto.costBasisRp) } : {}),
        ...(dto.currentValueRp !== undefined ? { currentValueRp: Math.round(dto.currentValueRp) } : {}),
        ...(dto.annualYieldPct !== undefined ? { annualYieldPct: dto.annualYieldPct } : {}),
        ...(dto.currencyCode !== undefined ? { currencyCode: dto.currencyCode } : {}),
        ...(dto.fxRateToIdr !== undefined ? { fxRateToIdr: dto.fxRateToIdr } : {}),
        ...(dto.targetWeightPct !== undefined ? { targetWeightPct: dto.targetWeightPct } : {}),
        ...(dto.riskBucket !== undefined ? { riskBucket: dto.riskBucket } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });

    await this.auditLogService.record({
      category: AuditCategory.SAVINGS,
      action: 'UPDATE_PORTFOLIO_HOLDING',
      severity: AuditSeverity.INFO,
      summary: `Updated asset valuation for "${updated.name}" -> Rp ${Math.round(updated.currentValueRp).toLocaleString('en-US')}`,
    });

    return updated;
  }

  async remove(id: number, userId: number) {
    const existing = await this.prisma.portfolioHolding.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Holding #${id} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot delete holding belonging to another workspace');
    }
    await this.prisma.portfolioHolding.delete({ where: { id } });
    return { deletedId: id };
  }

  async recordTransaction(holdingId: number, dto: CreatePortfolioTransactionDto, userId: number) {
    const existing = await this.prisma.portfolioHolding.findUnique({ where: { id: holdingId } });
    if (!existing) throw new NotFoundException(`Holding #${holdingId} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot record activity on another workspace holding');
    }
    const txDate = new Date(dto.txDate);
    if (Number.isNaN(txDate.getTime())) {
      throw new BadRequestException('Invalid txDate');
    }
    const fx = dto.fxRateToIdr ?? existing.fxRateToIdr ?? 1;
    const amountIdr = Math.round(dto.amountOriginal * fx);
    const feeIdr = Math.round(dto.feeIdr ?? 0);
    const unitsDelta = Number(dto.unitsDelta ?? 0);

    const executeTx = async (db: any) => {
      const row = await db.portfolioTransaction.create({
        data: {
          userId,
          holdingId,
          type: dto.type,
          txDate,
          unitsDelta,
          amountOriginal: dto.amountOriginal,
          fxRateToIdr: fx,
          amountIdr,
          feeIdr,
          note: dto.note?.trim() || null,
        },
      });

      let nextCost = Math.round(Number(existing.costBasisRp) || 0);
      let nextVal = Math.round(Number(existing.currentValueRp) || 0);
      let nextUnits = Number(existing.units) || 0;

      if (dto.type === 'BUY') {
        nextCost += amountIdr + feeIdr;
        nextVal += amountIdr;
        nextUnits = Math.max(0, nextUnits + Math.abs(unitsDelta));
      } else if (dto.type === 'SELL') {
        nextCost = Math.max(0, nextCost - amountIdr);
        nextVal = Math.max(0, nextVal - amountIdr);
        nextUnits = Math.max(0, nextUnits - Math.abs(unitsDelta));
      }

      await db.portfolioHolding.update({
        where: { id: holdingId },
        data: {
          costBasisRp: nextCost,
          currentValueRp: nextVal,
          units: nextUnits,
        },
      });
      return row;
    };

    const created =
      typeof (this.prisma as any).$transaction === 'function'
        ? await (this.prisma as any).$transaction((tx: any) => executeTx(tx))
        : await executeTx(this.prisma);

    await this.auditLogService.record({
      category: AuditCategory.SAVINGS,
      action: 'PORTFOLIO_TX_' + dto.type,
      severity: AuditSeverity.INFO,
      summary: `${dto.type} ${existing.name}: Rp ${amountIdr.toLocaleString('en-US')}`,
    });

    return created;
  }

  async removeTransaction(txId: number, userId: number) {
    const existing = await (this.prisma as any).portfolioTransaction.findUnique({
      where: { id: txId },
    });
    if (!existing) throw new NotFoundException(`Portfolio transaction #${txId} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot remove transaction belonging to another workspace');
    }
    await (this.prisma as any).portfolioTransaction.delete({ where: { id: txId } });
    return { deletedId: txId };
  }
}
