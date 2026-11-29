import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { RulesSelectors } from './rules.selectors';
import { RulesService } from './rules.service';
import {
  CreateTransactionRuleDto,
  TestTransactionRuleDto,
  UpdateTransactionRuleDto,
} from './dto/transaction-rule.dto';

@Controller('api/rules')
export class RulesController {
  constructor(
    private readonly selectors: RulesSelectors,
    private readonly service: RulesService,
  ) {}

  @Get()
  async listRules(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.selectors.listForUser(userId);
  }

  @Post()
  async createRule(@Body() dto: CreateTransactionRuleDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.create(userId, dto);
  }

  @Patch(':id')
  async updateRule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTransactionRuleDto,
    @Req() req?: any,
  ) {
    const userId = getUserIdOrThrow(req);
    return this.service.update(userId, id, dto);
  }

  @Delete(':id')
  async deleteRule(@Param('id', ParseIntPipe) id: number, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.remove(userId, id);
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  async testRule(@Body() dto: TestTransactionRuleDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.selectors.matchSingleForUser(userId, dto.label, dto.merchant);
  }

  @Post('seed-defaults')
  @HttpCode(HttpStatus.OK)
  async seedDefaults(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.seedDefaults(userId);
  }
}
