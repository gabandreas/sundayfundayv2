import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ReceivablesController } from './receivables.controller';
import { ReceivablesSelectors } from './receivables.selectors';
import { ReceivablesService } from './receivables.service';

@Module({
  imports: [AuditModule],
  controllers: [ReceivablesController],
  providers: [ReceivablesSelectors, ReceivablesService],
  exports: [ReceivablesSelectors, ReceivablesService],
})
export class ReceivablesModule {}
