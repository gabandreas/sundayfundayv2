import { Injectable } from '@nestjs/common';
import { AuditCategory, AuditSeverity } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { SaveTaxProfileDto } from './dto/tax-profile.dto';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async saveTaxProfile(dto: SaveTaxProfileDto, userId: number = 1) {
    const config =
      (await this.prisma.globalConfig.findUnique({ where: { userId } })) ||
      (await this.prisma.globalConfig.findFirst({ where: { userId } }));

    const nextProfile = {
      ptkpCode: dto.ptkpCode || 'TK/0',
      workMode: dto.workMode || 'EMPLOYEE',
      hasNpwp: dto.hasNpwp ?? true,
      annualEmployeeWithheldRp: Math.max(0, Math.round(dto.annualEmployeeWithheldRp ?? 0)),
      annualEmployeePensionRp: Math.max(0, Math.round(dto.annualEmployeePensionRp ?? 0)),
      annualFreelanceGrossRp: Math.max(0, Math.round(dto.annualFreelanceGrossRp ?? 0)),
      freelanceUseNorma: dto.freelanceUseNorma ?? false,
      freelanceNormaPct: dto.freelanceNormaPct ?? 50,
      freelanceWithheldRp: Math.max(0, Math.round(dto.freelanceWithheldRp ?? 0)),
    };

    if (config) {
      const existingJson = ((config.formulaParamsJson as Record<string, any>) ?? {});
      await this.prisma.globalConfig.update({
        where: { id: config.id },
        data: {
          formulaParamsJson: {
            ...existingJson,
            taxProfile: nextProfile,
          } as any,
        },
      });
    }

    await this.auditLogService.record({
      category: AuditCategory.SETTINGS,
      action: 'UPDATE_TAX_PROFILE',
      severity: AuditSeverity.INFO,
      summary: `Updated annual tax profile (${nextProfile.ptkpCode}, ${nextProfile.workMode})`,
    });

    return { saved: true, taxProfile: nextProfile };
  }
}
