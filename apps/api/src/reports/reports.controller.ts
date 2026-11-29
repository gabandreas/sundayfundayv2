import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Query,
  Req,
  BadRequestException,
} from '@nestjs/common';
import { ReportsSelectors } from './reports.selectors';
import { ReportsService } from './reports.service';
import { ReportScope } from '../calculator/reports';
import { getUserIdOrThrow } from '../auth/auth.utils';
import { getPayrollPeriodForDate } from '../calculator/pacing';
import { SaveTaxProfileDto, TaxEstimateRequestDto } from './dto/tax-profile.dto';

@Controller('api/reports')
export class ReportsController {
  constructor(
    private readonly reportsSelectors: ReportsSelectors,
    private readonly reportsService: ReportsService,
  ) {}

  @Get()
  async getExecutiveReport(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Query('scope') scopeParam?: string,
    @Req() req?: any,
  ) {
    const defaultPeriod = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : defaultPeriod.month;
    const year = yearStr ? parseInt(yearStr, 10) : defaultPeriod.year;

    if (
      Number.isNaN(month) ||
      Number.isNaN(year) ||
      month < 1 ||
      month > 12 ||
      year < 2000 ||
      year > 2100
    ) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }

    const scope: ReportScope = scopeParam === 'locked' ? 'locked' : 'all';
    const userId = getUserIdOrThrow(req);
    return this.reportsSelectors.getExecutiveReport(month, year, scope, userId);
  }

  @Get('forecast')
  async getLiquidityForecast(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Query('horizon') horizonStr?: string,
    @Req() req?: any,
  ) {
    const defaultPeriod = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : defaultPeriod.month;
    const year = yearStr ? parseInt(yearStr, 10) : defaultPeriod.year;
    const horizon = horizonStr ? parseInt(horizonStr, 10) : 3;

    if (
      Number.isNaN(month) ||
      Number.isNaN(year) ||
      month < 1 ||
      month > 12 ||
      year < 2000 ||
      year > 2100
    ) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }

    const userId = getUserIdOrThrow(req);
    return this.reportsSelectors.getLiquidityForecast(
      month,
      year,
      Number.isNaN(horizon) ? 3 : Math.min(Math.max(1, horizon), 12),
      userId,
    );
  }

  @Get('executive-horizon')
  async getExecutiveHorizon(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Query('scope') scopeParam?: string,
    @Req() req?: any,
  ) {
    const defaultPeriod = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : defaultPeriod.month;
    const year = yearStr ? parseInt(yearStr, 10) : defaultPeriod.year;

    if (
      Number.isNaN(month) ||
      Number.isNaN(year) ||
      month < 1 ||
      month > 12 ||
      year < 2000 ||
      year > 2100
    ) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }

    const scope: ReportScope = scopeParam === 'locked' ? 'locked' : 'all';
    const userId = getUserIdOrThrow(req);
    return this.reportsSelectors.getExecutiveHorizon(month, year, scope, userId);
  }

  @Get('insights-detail')
  async getInsightsDetail(
    @Query('month') monthStr?: string,
    @Query('year') yearStr?: string,
    @Req() req?: any,
  ) {
    const defaultPeriod = getPayrollPeriodForDate();
    const month = monthStr ? parseInt(monthStr, 10) : defaultPeriod.month;
    const year = yearStr ? parseInt(yearStr, 10) : defaultPeriod.year;
    if (
      Number.isNaN(month) ||
      Number.isNaN(year) ||
      month < 1 ||
      month > 12 ||
      year < 2000 ||
      year > 2100
    ) {
      throw new BadRequestException('Valid month (1-12) and year are required');
    }
    const userId = getUserIdOrThrow(req);
    return this.reportsSelectors.getInsightsDetail(month, year, userId);
  }

  @Get('annual-summary')
  async getAnnualSummary(
    @Query('year') yearStr?: string,
    @Req() req?: any,
  ) {
    const defaultPeriod = getPayrollPeriodForDate();
    const year = yearStr ? parseInt(yearStr, 10) : defaultPeriod.year;
    if (Number.isNaN(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('Valid year is required');
    }
    const userId = getUserIdOrThrow(req);
    return this.reportsSelectors.getAnnualSummary(year, userId);
  }

  @Post('tax-estimate')
  async estimateAnnualTax(@Body() dto: TaxEstimateRequestDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.reportsSelectors.estimateAnnualTaxForUser(dto.year, dto, userId);
  }

  @Put('tax-profile')
  async saveTaxProfile(@Body() dto: SaveTaxProfileDto, @Req() req?: any) {
    const userId = getUserIdOrThrow(req);
    return this.reportsService.saveTaxProfile(dto, userId);
  }
}
