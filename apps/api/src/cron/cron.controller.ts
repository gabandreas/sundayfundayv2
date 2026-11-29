import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { constantTimeSecretEquals } from '../common/ssrf-guard.util';
import { CronService } from './cron.service';
import { HousekeepingService } from './housekeeping.service';

@Controller('api/cron')
export class CronController {
  constructor(
    private readonly cronService: CronService,
    private readonly housekeepingService: HousekeepingService,
  ) {}

  private assertCronAuth(
    xCronSecret: string | undefined,
    authorization: string | undefined,
  ): void {
    const expected = process.env.CRON_SECRET?.trim();
    const bearer =
      authorization && authorization.startsWith('Bearer ')
        ? authorization.slice(7).trim()
        : undefined;
    const supplied = xCronSecret?.trim() || bearer;
    if (!constantTimeSecretEquals(supplied, expected)) {
      throw new UnauthorizedException('Valid cron secret is required');
    }
  }

  @Post('daily-digest')
  @HttpCode(HttpStatus.OK)
  async triggerDailyPost(
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body?: { dryRun?: boolean; includeDemo?: boolean; referenceDateIso?: string },
  ) {
    this.assertCronAuth(cronSecret, authorization);
    return this.cronService.runDailyDigest({
      dryRun: Boolean(body?.dryRun),
      includeDemo: Boolean(body?.includeDemo),
      referenceDateIso: body?.referenceDateIso,
    });
  }

  @Get('daily-digest')
  async triggerDailyGet(
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('dryRun') dryRun?: string,
  ) {
    this.assertCronAuth(cronSecret, authorization);
    return this.cronService.runDailyDigest({
      dryRun: dryRun === 'true',
    });
  }

  @Post('weekly-digest')
  @HttpCode(HttpStatus.OK)
  async triggerWeeklyPost(
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body?: { dryRun?: boolean; includeDemo?: boolean; referenceDateIso?: string },
  ) {
    this.assertCronAuth(cronSecret, authorization);
    return this.cronService.runWeeklyDigest({
      dryRun: Boolean(body?.dryRun),
      includeDemo: Boolean(body?.includeDemo),
      referenceDateIso: body?.referenceDateIso,
    });
  }

  @Get('weekly-digest')
  async triggerWeeklyGet(
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('dryRun') dryRun?: string,
  ) {
    this.assertCronAuth(cronSecret, authorization);
    return this.cronService.runWeeklyDigest({
      dryRun: dryRun === 'true',
    });
  }

  @Post('housekeeping')
  @HttpCode(HttpStatus.OK)
  async triggerHousekeepingPost(
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body?: { dryRun?: boolean },
  ) {
    this.assertCronAuth(cronSecret, authorization);
    return this.housekeepingService.runHygieneSweep({
      dryRun: Boolean(body?.dryRun),
    });
  }

  @Get('housekeeping')
  async triggerHousekeepingGet(
    @Headers('x-cron-secret') cronSecret: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('dryRun') dryRun?: string,
  ) {
    this.assertCronAuth(cronSecret, authorization);
    return this.housekeepingService.runHygieneSweep({
      dryRun: dryRun === 'true',
    });
  }
}
