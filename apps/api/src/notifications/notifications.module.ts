import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CreditModule } from '../credit/credit.module';
import { FinanceModule } from '../finance/finance.module';
import { NotificationsBus } from './notifications.bus';
import { NotificationsSelectors } from './notifications.selectors';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';

@Module({
  imports: [PrismaModule, CreditModule, forwardRef(() => FinanceModule)],
  controllers: [NotificationsController],
  providers: [NotificationsBus, NotificationsSelectors, NotificationsService],
  exports: [NotificationsBus, NotificationsSelectors, NotificationsService],
})
export class NotificationsModule {}
