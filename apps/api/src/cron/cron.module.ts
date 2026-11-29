import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { EmailModule } from '../email/email.module';
import { TelegramModule } from '../telegram/telegram.module';
import { CronService } from './cron.service';
import { CronController } from './cron.controller';
import { HousekeepingService } from './housekeeping.service';

@Module({
  imports: [PrismaModule, NotificationsModule, EmailModule, forwardRef(() => TelegramModule)],
  controllers: [CronController],
  providers: [CronService, HousekeepingService],
  exports: [CronService, HousekeepingService],
})
export class CronModule {}
