import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { PortfolioSelectors } from './portfolio.selectors';
import { PortfolioService } from './portfolio.service';
import {
  CreatePortfolioHoldingDto,
  UpdatePortfolioHoldingDto,
} from './dto/portfolio.dto';

@Controller('api/portfolio')
export class PortfolioController {
  constructor(
    private readonly selectors: PortfolioSelectors,
    private readonly service: PortfolioService,
  ) {}

  @Get()
  list(@Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.selectors.listForUser(userId);
  }

  @Post()
  create(@Body() dto: CreatePortfolioHoldingDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.service.create(dto, userId);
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
