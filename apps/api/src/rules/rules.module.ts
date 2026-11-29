import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RulesSelectors } from './rules.selectors';
import { RulesService } from './rules.service';
import { RulesController } from './rules.controller';

@Module({
  imports: [PrismaModule],
  controllers: [RulesController],
  providers: [RulesSelectors, RulesService],
  exports: [RulesSelectors, RulesService],
})
export class RulesModule {}
