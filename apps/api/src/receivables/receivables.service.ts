import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AuditCategory,
  AuditSeverity,
  TransactionSourceType,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { SnapshotsService } from '../snapshots/snapshots.service';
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
    @Optional() private readonly snapshotsService?: SnapshotsService,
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
        ...(dto.sourceTransactionId !== undefined ? { sourceTransactionId: dto.sourceTransactionId } : {}),
        ...(dto.splitGroupId ? { splitGroupId: dto.splitGroupId.trim() } : {}),
        ...(dto.autoRefundOnSettle !== undefined ? { autoRefundOnSettle: dto.autoRefundOnSettle } : {}),
        ...(dto.refundTargetPool ? { refundTargetPool: dto.refundTargetPool } : {}),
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

      let refundPoolApplied: string | null = null;
      let recomputeSnapshotId: number | null = null;
      if (existing.autoRefundOnSettle && !dto.skipAutoRefund) {
        const targetPool = existing.refundTargetPool || 'DAILY_OPERATIONAL';
        if (targetPool === 'SAVINGS' && typeof db.savingsManualTransaction?.create === 'function') {
          await db.savingsManualTransaction.create({
            data: {
              userId,
              type: 'DEPOSIT',
              amount: payAmount,
              date: paidDate,
              label: `Split settlement (${existing.counterparty}): ${existing.title}`,
              instrumentType: 'LIQUID_CASH',
            },
          });
          refundPoolApplied = 'SAVINGS';
        } else if (
          typeof db.monthlySnapshot?.findFirst === 'function' &&
          typeof db.transaction?.create === 'function'
        ) {
          const openSnap = await db.monthlySnapshot.findFirst({
            where: { userId, status: 'DRAFT' },
            orderBy: [{ year: 'desc' }, { month: 'desc' }],
          });
          if (openSnap) {
            await db.transaction.create({
              data: {
                snapshotId: openSnap.id,
                type: TransactionType.INCOME,
                sourceType: TransactionSourceType.OPERATIONAL_REFUND,
                sourceId: id,
                label: `Split refund (${existing.counterparty}): ${existing.title}`,
                amount: payAmount,
                date: paidDate,
              },
            });
            recomputeSnapshotId = openSnap.id;
            refundPoolApplied = 'DAILY_OPERATIONAL';
          }
        }
      }

      return {
        updated,
        counterparty: existing.counterparty,
        nextStatus,
        refundPoolApplied,
        recomputeSnapshotId,
      };
    };

    const { updated, counterparty, nextStatus, refundPoolApplied, recomputeSnapshotId } =
      typeof (this.prisma as any).$transaction === 'function'
        ? await (this.prisma as any).$transaction((tx: any) => executeRecord(tx))
        : await executeRecord(this.prisma);

    if (recomputeSnapshotId && this.snapshotsService) {
      await this.snapshotsService
        .recalculateSnapshot(recomputeSnapshotId)
        .catch(() => {});
    }

    await this.auditLogService.record({
      category: AuditCategory.TRANSACTIONS,
      action: 'RECORD_RECEIVABLE_PAYMENT',
      severity: AuditSeverity.INFO,
      summary: `Received Rp ${payAmount.toLocaleString('en-US')} from ${counterparty} (${nextStatus})${refundPoolApplied ? ` -> credited ${refundPoolApplied}` : ''}`,
    });

    return {
      ...updated,
      autoRefundApplied: Boolean(refundPoolApplied),
      refundPoolApplied,
    };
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
