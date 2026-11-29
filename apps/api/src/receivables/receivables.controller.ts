import {
  Body,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { GoBridgeService } from '../calculator/go-bridge.service';
import { simplifyGroupDebtsTs } from '../calculator/erp-engines';
import { ReceivablesSelectors } from './receivables.selectors';
import { ReceivablesService } from './receivables.service';
import {
  CreateReceivableDto,
  RecordReceivablePaymentDto,
  SimplifyGroupDto,
  UpdateReceivableStatusDto,
} from './dto/receivable.dto';

@Controller('api/receivables')
export class ReceivablesController {
  constructor(
    private readonly selectors: ReceivablesSelectors,
    private readonly service: ReceivablesService,
    @Optional() private readonly goBridge?: GoBridgeService,
  ) {}

  @Post('simplify-group')
  async simplifyGroup(@Body() dto: SimplifyGroupDto, @Req() req?: any) {
    getUserIdOrThrow(req);
    if (this.goBridge) {
      return this.goBridge.simplifyGroupDebts({ expenses: dto.expenses });
    }
    return simplifyGroupDebtsTs({ expenses: dto.expenses });
  }

  @Get()
  list(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.selectors.listForUser(userId);
  }

  @Post()
  create(@Body() dto: CreateReceivableDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.create(dto, userId);
  }

  @Post(':id/payments')
  recordPayment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RecordReceivablePaymentDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.recordPayment(id, dto, userId);
  }

  @Patch(':id')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateReceivableStatusDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.markStatus(id, dto.status ?? 'OPEN', userId, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.remove(id, userId);
  }
}
