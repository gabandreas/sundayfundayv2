import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PortfolioController } from './portfolio.controller';
import { PortfolioSelectors } from './portfolio.selectors';
import { PortfolioService } from './portfolio.service';

@Module({
  imports: [AuditModule],
  controllers: [PortfolioController],
  providers: [PortfolioSelectors, PortfolioService],
  exports: [PortfolioSelectors, PortfolioService],
})
export class PortfolioModule {}
