import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { CreditModule } from '../credit/credit.module';
import { ReportsController } from './reports.controller';
import { ReportsSelectors } from './reports.selectors';
import { ReportsService } from './reports.service';

@Module({
  imports: [PrismaModule, AuditModule, CreditModule],
  controllers: [ReportsController],
  providers: [ReportsSelectors, ReportsService],
  exports: [ReportsSelectors, ReportsService],
})
export class ReportsModule {}
