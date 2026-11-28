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
  CreateReceivableDto,
  RecordReceivablePaymentDto,
  UpdateReceivableStatusDto,
} from './dto/receivable.dto';

@Injectable()
export class ReceivablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async create(dto: CreateReceivableDto, userId: number) {
    const principal = Math.round(dto.principalRp);
    if (principal < 100) {
      throw new BadRequestException('Principal amount must be at least Rp 100');
    }
    const issued = new Date(dto.issuedDate);
    if (Number.isNaN(issued.getTime())) {
      throw new BadRequestException('Invalid issuedDate');
    }
    const expectedDue = dto.expectedDueDate ? new Date(dto.expectedDueDate) : null;

    const created = await this.prisma.receivable.create({
      data: {
        userId,
        counterparty: dto.counterparty.trim(),
        title: dto.title.trim(),
        category: dto.category?.trim() || 'PEER_LOAN',
        principalRp: principal,
        paidAmountRp: 0,
        fundingSource: dto.fundingSource?.trim() || 'OPERATIONAL_CASH',
        issuedDate: issued,
        expectedDueDate: expectedDue,
        status: 'OPEN',
        notes: dto.notes?.trim() || null,
      },
    });

    await this.auditLogService.record({
      category: AuditCategory.TRANSACTIONS,
      action: 'CREATE_RECEIVABLE',
      severity: AuditSeverity.INFO,
      summary: `Logged receivable "${created.title}" from ${created.counterparty} (Rp ${principal.toLocaleString('en-US')})`,
    });

    return created;
  }

  async recordPayment(id: number, dto: RecordReceivablePaymentDto, userId: number) {
    const payAmount = Math.round(dto.amountRp);
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      throw new BadRequestException('Repayment amount must be a positive number');
    }

    const paidDate = dto.paidDate ? new Date(dto.paidDate) : new Date();
    if (Number.isNaN(paidDate.getTime())) {
      throw new BadRequestException('Invalid paidDate');
    }

    const executeRecord = async (db: any) => {
      if (typeof db?.$executeRaw === 'function') {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`receivable:${id}`}))`;
      }
      const existing = await db.receivable.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException(`Receivable #${id} not found`);
      if (existing.userId !== userId) {
        throw new ForbiddenException('Cannot record payment on another workspace receivable');
      }
      if (existing.status === 'WRITTEN_OFF' || existing.status === 'SETTLED') {
        throw new BadRequestException(`Receivable #${id} is already ${existing.status}`);
      }

      const remaining = Math.round(existing.principalRp) - Math.round(existing.paidAmountRp);
      if (payAmount > remaining) {
        throw new BadRequestException(
          `Repayment Rp ${payAmount.toLocaleString('en-US')} exceeds remaining receivable Rp ${remaining.toLocaleString('en-US')}`,
        );
      }

      await db.receivablePayment.create({
        data: {
          userId,
          receivableId: id,
          amountRp: payAmount,
          paidDate,
          note: dto.note?.trim() || null,
        },
      });

      const nextPaid = Math.round(existing.paidAmountRp) + payAmount;
      const nextStatus = nextPaid >= Math.round(existing.principalRp) ? 'SETTLED' : 'PARTIAL';

      const updated = await db.receivable.update({
        where: { id },
        data: {
          paidAmountRp: nextPaid,
          status: nextStatus,
        },
      });

      return { updated, counterparty: existing.counterparty, nextStatus };
    };

    const { updated, counterparty, nextStatus } =
      typeof (this.prisma as any).$transaction === 'function'
        ? await (this.prisma as any).$transaction((tx: any) => executeRecord(tx))
        : await executeRecord(this.prisma);

    await this.auditLogService.record({
      category: AuditCategory.TRANSACTIONS,
      action: 'RECORD_RECEIVABLE_PAYMENT',
      severity: AuditSeverity.INFO,
      summary: `Received Rp ${payAmount.toLocaleString('en-US')} from ${counterparty} (${nextStatus})`,
    });

    return updated;
  }

  async markStatus(id: number, status: 'OPEN' | 'PARTIAL' | 'SETTLED' | 'WRITTEN_OFF', userId: number, dto?: UpdateReceivableStatusDto) {
    const existing = await this.prisma.receivable.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Receivable #${id} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot modify another workspace receivable');
    }

    const nextPaid =
      status === 'SETTLED'
        ? Math.round(existing.principalRp)
        : Math.round(existing.paidAmountRp);

    const updated = await this.prisma.receivable.update({
      where: { id },
      data: {
        status,
        paidAmountRp: nextPaid,
        ...(dto?.expectedDueDate ? { expectedDueDate: new Date(dto.expectedDueDate) } : {}),
        ...(dto?.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });

    await this.auditLogService.record({
      category: AuditCategory.TRANSACTIONS,
      action: 'UPDATE_RECEIVABLE_STATUS',
      severity: AuditSeverity.INFO,
      summary: `Updated receivable "${existing.title}" status -> ${status}`,
    });

    return updated;
  }

  async remove(id: number, userId: number) {
    const existing = await this.prisma.receivable.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Receivable #${id} not found`);
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot delete another workspace receivable');
    }
    await this.prisma.receivable.delete({ where: { id } });
    return { deletedId: id };
  }
}
