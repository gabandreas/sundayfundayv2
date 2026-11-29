import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { TelegramService } from './telegram.service';
import {
  RegisterTelegramWebhookDto,
  TestTelegramPingDto,
  UpdateTelegramConfigDto,
} from './dto/telegram-config.dto';

@Controller('api/telegram')
export class TelegramController {
  constructor(private readonly telegramService: TelegramService) {}

  @Get('config')
  async getConfig(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.telegramService.getConfig(userId);
  }

  @Patch('config')
  async updateConfig(@Body() dto: UpdateTelegramConfigDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.telegramService.updateConfig(userId, dto);
  }

  @Post('test-ping')
  @HttpCode(HttpStatus.OK)
  async testPing(@Body() dto: TestTelegramPingDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.telegramService.sendTestPing(userId, dto);
  }

  @Post('detect-chat')
  @HttpCode(HttpStatus.OK)
  async detectChat(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.telegramService.detectChatId(userId);
  }

  @Post('register-webhook')
  @HttpCode(HttpStatus.OK)
  async registerWebhook(@Body() dto: RegisterTelegramWebhookDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.telegramService.registerWebhook(userId, dto.publicApiBaseUrl);
  }

  @Get('webhook-info')
  async getWebhookInfo(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.telegramService.getWebhookInfo(userId);
  }

  @Post('webhook/:userId')
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Param('userId', ParseIntPipe) userId: number,
    @Headers('x-telegram-bot-api-secret-token') secretToken: string | undefined,
    @Body() update: Record<string, any>,
  ) {
    return this.telegramService.handleWebhookUpdate(userId, secretToken, update);
  }
}
