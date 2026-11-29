import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePortfolioHoldingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  assetClass?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  institution?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  units?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  costBasisRp!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  currentValueRp!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  annualYieldPct?: number;

  @IsOptional()
  @IsDateString()
  acquiredDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;

  @IsOptional()
  @IsIn(['IDR', 'USD', 'SGD', 'EUR', 'XAU'])
  currencyCode?: 'IDR' | 'USD' | 'SGD' | 'EUR' | 'XAU';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(10_000_000)
  fxRateToIdr?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  targetWeightPct?: number;

  @IsOptional()
  @IsIn(['LIQUID', 'INCOME', 'GROWTH', 'HEDGE'])
  riskBucket?: 'LIQUID' | 'INCOME' | 'GROWTH' | 'HEDGE';
}

export class UpdatePortfolioHoldingDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  assetClass?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  institution?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  units?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  costBasisRp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  currentValueRp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  annualYieldPct?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;

  @IsOptional()
  @IsIn(['IDR', 'USD', 'SGD', 'EUR', 'XAU'])
  currencyCode?: 'IDR' | 'USD' | 'SGD' | 'EUR' | 'XAU';

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(10_000_000)
  fxRateToIdr?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  targetWeightPct?: number;

  @IsOptional()
  @IsIn(['LIQUID', 'INCOME', 'GROWTH', 'HEDGE'])
  riskBucket?: 'LIQUID' | 'INCOME' | 'GROWTH' | 'HEDGE';
}

export class CreatePortfolioTransactionDto {
  @IsIn(['BUY', 'SELL', 'DIVIDEND', 'COUPON'])
  type!: 'BUY' | 'SELL' | 'DIVIDEND' | 'COUPON';

  @IsDateString()
  txDate!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-1_000_000_000)
  @Max(1_000_000_000)
  unitsDelta?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0.0001)
  @Max(10_000_000_000)
  amountOriginal!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(10_000_000)
  fxRateToIdr?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100_000_000)
  feeIdr?: number;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  note?: string;
}
