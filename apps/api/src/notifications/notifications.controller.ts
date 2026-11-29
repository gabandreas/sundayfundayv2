import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { NotificationsBus } from './notifications.bus';
import { NotificationsSelectors } from './notifications.selectors';
import { NotificationsService } from './notifications.service';
import {
  ExecuteNotificationActionDto,
  SyncNotificationsDto,
} from './dto/notification-action.dto';

@Controller('api/notifications')
export class NotificationsController {
  constructor(
    private readonly selectors: NotificationsSelectors,
    private readonly service: NotificationsService,
    private readonly bus: NotificationsBus,
  ) {}

  @Get()
  async listNotifications(
    @Query('status') status?: string,
    @Query('limit') limitStr?: string,
    @Req() req?: Request,
  ) {
    const userId = getUserIdOrThrow(req);
    const limit = limitStr ? parseInt(limitStr, 10) : 40;
    return this.selectors.listForUser(userId, {
      status: status === 'UNREAD' ? 'UNREAD' : 'ALL',
      limit: Number.isNaN(limit) ? 40 : limit,
    });
  }

  @Get('stream')
  async streamNotifications(@Req() req: Request, @Res() res: Response) {
    const userId = getUserIdOrThrow(req);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const writeEvent = (eventName: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const initial = await this.selectors.listForUser(userId, { limit: 20 });
    writeEvent('connected', {
      userId,
      unreadCount: initial.unreadCount,
      urgentCount: initial.urgentCount,
      connectedAtIso: new Date().toISOString(),
    });

    const sub = this.bus.streamForUser(userId).subscribe((ev) => {
      writeEvent('notification', ev);
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25_000);
    heartbeat.unref?.();

    const cleanup = () => {
      clearInterval(heartbeat);
      sub.unsubscribe();
      if (!res.writableEnded) {
        res.end();
      }
    };

    req.on('close', cleanup);
    req.on('error', cleanup);
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  async syncNotifications(
    @Body() dto: SyncNotificationsDto,
    @Req() req?: Request,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.syncUserNotifications(userId, {
      referenceDateIso: dto?.referenceDateIso,
      includeWeeklyDigest: Boolean(dto?.includeWeeklyDigest),
    });
  }

  @Patch(':id/read')
  async markRead(
    @Param('id', ParseIntPipe) id: number,
    @Req() req?: Request,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.markRead(userId, id);
  }

  @Post('mark-all-read')
  @HttpCode(HttpStatus.OK)
  async markAllRead(@Req() req?: Request) {
    const userId = getUserIdOrThrow(req);
    return this.service.markAllRead(userId);
  }

  @Post(':id/action')
  @HttpCode(HttpStatus.OK)
  async executeAction(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ExecuteNotificationActionDto,
    @Req() req?: Request,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.executeAction(userId, id, dto);
  }
}
