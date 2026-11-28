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
}
