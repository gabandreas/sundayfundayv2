import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { PortfolioSelectors } from './portfolio.selectors';
import { PortfolioService } from './portfolio.service';
import {
  CreatePortfolioHoldingDto,
  CreatePortfolioTransactionDto,
  UpdatePortfolioHoldingDto,
} from './dto/portfolio.dto';

@Controller('api/portfolio')
export class PortfolioController {
  constructor(
    private readonly selectors: PortfolioSelectors,
    private readonly service: PortfolioService,
  ) {}

  @Get()
  list(@Query('plannedTopUpRp') plannedTopUpStr?: string, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    const plannedTopUpRp = plannedTopUpStr ? Math.max(0, Number(plannedTopUpStr) || 0) : 0;
    return this.selectors.listForUser(userId, plannedTopUpRp);
  }

  @Post()
  create(@Body() dto: CreatePortfolioHoldingDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.create(dto, userId);
  }

  @Post(':id/transactions')
  recordTransaction(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreatePortfolioTransactionDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.recordTransaction(id, dto, userId);
  }

  @Delete('transactions/:txId')
  removeTransaction(@Param('txId', ParseIntPipe) txId: number, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.removeTransaction(txId, userId);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePortfolioHoldingDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.update(id, dto, userId);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.remove(id, userId);
  }
}
