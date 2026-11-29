import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SnapshotsModule } from '../snapshots/snapshots.module';
import { FinanceModule } from '../finance/finance.module';
import { CreditModule } from '../credit/credit.module';
import { SavingsModule } from '../savings/savings.module';
import { WishlistModule } from '../wishlist/wishlist.module';
import { RulesModule } from '../rules/rules.module';
import { AuthModule } from '../auth/auth.module';
import { MarqueeController } from './marquee.controller';
import { MarqueeService } from './marquee.service';
import { MarqueeToolsService } from './marquee-tools.service';
import { MarqueeLlmService } from './marquee-llm.service';
import { MarqueeContextHydrator } from './marquee-context.service';

@Module({
  imports: [
    PrismaModule,
    SnapshotsModule,
    FinanceModule,
    CreditModule,
    SavingsModule,
    WishlistModule,
    RulesModule,
    AuthModule,
  ],
  controllers: [MarqueeController],
  providers: [
    MarqueeService,
    MarqueeToolsService,
    MarqueeLlmService,
    MarqueeContextHydrator,
  ],
  exports: [MarqueeService, MarqueeToolsService, MarqueeContextHydrator],
})
export class MarqueeModule {}
