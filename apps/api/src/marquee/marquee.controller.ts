import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Optional,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { RateLimiterService } from '../auth/rate-limiter.service';
import { MarqueeService } from './marquee.service';
import type { MarqueeChatRequestDto } from './marquee.service';
import type { MarqueeAiProvider } from './marquee-llm.service';

@Controller('api/marquee')
export class MarqueeController {
  constructor(
    private readonly marqueeService: MarqueeService,
    @Optional() private readonly rateLimiter?: RateLimiterService,
  ) {}

  private enforceChatRateLimit(userId: number) {
    if (process.env.NODE_ENV === 'test' || !this.rateLimiter) return;
    this.rateLimiter.checkEndpointQuota(
      `marquee:chat:user:${userId}`,
      60,
      15 * 60 * 1000,
      'Too many Marquee assistant requests in a short window. Please wait a minute and try again.',
    );
  }

  @Post('chat')
  async chat(@Body() dto: MarqueeChatRequestDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    this.enforceChatRateLimit(userId);
    if (!dto?.message && !dto?.pendingAction) {
      throw new BadRequestException('Message or pendingAction is required.');
    }
    return this.marqueeService.chat(userId, dto);
  }

  @Post('chat/stream')
  async chatStream(
    @Body() dto: MarqueeChatRequestDto,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const userId = getUserIdOrThrow(req);
    this.enforceChatRateLimit(userId);
    if (!dto?.message && !dto?.pendingAction) {
      throw new BadRequestException('Message or pendingAction is required.');
    }

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    try {
      const result = await this.marqueeService.chatWithProgress(
        userId,
        dto,
        (event) => {
          res.write(`${JSON.stringify(event)}\n`);
        },
      );
      res.write(`${JSON.stringify({ type: 'final', data: result })}\n`);
    } catch (err: any) {
      res.write(
        `${JSON.stringify({
          type: 'error',
          message: err?.message || 'Marquee request failed.',
        })}\n`,
      );
    } finally {
      res.end();
    }
  }

  @Get('context')
  async getContext(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Query('locale') locale?: 'en' | 'id' | 'zh',
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    const month = monthStr ? parseInt(monthStr, 10) : undefined;
    const year = yearStr ? parseInt(yearStr, 10) : undefined;
    return this.marqueeService.getHydratedUiContext(userId, {
      month: month && !Number.isNaN(month) ? month : undefined,
      year: year && !Number.isNaN(year) ? year : undefined,
      locale: locale === 'id' || locale === 'zh' ? locale : 'en',
    });
  }

  @Get('config')
  async getConfig(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.marqueeService.getConfig(userId);
  }

  @Put('config')
  async updateConfig(
    @Body()
    dto: {
      provider?: MarqueeAiProvider;
      geminiApiKey?: string | null;
      groqApiKey?: string | null;
      deepseekApiKey?: string | null;
      deepseekModel?: 'deepseek-chat' | 'deepseek-flash' | 'deepseek-reasoner';
      opencodeApiKey?: string | null;
      opencodeBaseUrl?: string | null;
      opencodeModel?: string | null;
      webhookEnabled?: boolean;
    },
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.marqueeService.updateConfig(userId, dto ?? {});
  }

  @Post('webhook-token/rotate')
  async rotateWebhookToken(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.marqueeService.rotateWebhookToken(userId);
  }

  /**
   * Public quick-capture webhook authenticated strictly by X-Marquee-Token header.
   * Ignores JWT / x-user-id so headless shortcuts safely map strictly to the token owner.
   */
  @Post('webhook')
  async handleWebhook(
    @Headers('x-marquee-token') tokenHeader: string | undefined,
    @Body()
    dto: {
      message?: string;
      text?: string;
      autoConfirm?: boolean;
      month?: number;
      year?: number;
    },
  ) {
    const userId = await this.marqueeService.resolveUserIdFromWebhookToken(tokenHeader);
    const rawMsg = String(dto?.message ?? dto?.text ?? '').trim();
    if (!rawMsg) {
      throw new BadRequestException('message or text is required.');
    }
    return this.marqueeService.chat(userId, {
      message: rawMsg,
      confirm: Boolean(dto?.autoConfirm),
      month: dto?.month,
      year: dto?.year,
    });
  }

  @Get('memory')
  async getMemory(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return { rules: await this.marqueeService.getMemoryRules(userId) };
  }

  @Delete('memory/:id')
  async deleteMemory(@Param('id') id: string, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.marqueeService.deleteMemoryRule(userId, id);
  }

  /**
   * Model Context Protocol (MCP) JSON-RPC 2.0 Streamable HTTP endpoint.
   * Authenticates strictly via X-Marquee-Token or verified JWT session (never x-user-id spoofing).
   */
  @Post('mcp')
  async handleMcp(
    @Headers('x-marquee-token') tokenHeader: string | undefined,
    @Req() req: any,
    @Body()
    rpcBody: {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, any>;
    },
  ) {
    let userId: number;
    if (tokenHeader && tokenHeader.trim()) {
      userId = await this.marqueeService.resolveUserIdFromWebhookToken(tokenHeader);
    } else if (req?.isAuthenticated && (req?.user?.id || req?.userId)) {
      userId = Number(req?.user?.id ?? req?.userId);
    } else {
      throw new UnauthorizedException('Valid X-Marquee-Token or authenticated session is required for MCP access.');
    }
    return this.marqueeService.handleMcpRpc(userId, rpcBody ?? {});
  }
}
