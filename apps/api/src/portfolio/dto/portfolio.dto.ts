import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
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
  units?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  costBasisRp!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  currentValueRp!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  annualYieldPct?: number;

  @IsOptional()
  @IsDateString()
  acquiredDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;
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
  units?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  costBasisRp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  currentValueRp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  annualYieldPct?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;
}
