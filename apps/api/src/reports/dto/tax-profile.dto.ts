import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SaveTaxProfileDto {
  @IsOptional()
  @IsIn(['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'])
  ptkpCode?: 'TK/0' | 'TK/1' | 'TK/2' | 'TK/3' | 'K/0' | 'K/1' | 'K/2' | 'K/3';

  @IsOptional()
  @IsIn(['EMPLOYEE', 'FREELANCE', 'BOTH'])
  workMode?: 'EMPLOYEE' | 'FREELANCE' | 'BOTH';

  @IsOptional()
  @IsBoolean()
  hasNpwp?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  annualEmployeeWithheldRp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  annualEmployeePensionRp?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50_000_000_000)
  annualFreelanceGrossRp?: number;

  @IsOptional()
  @IsBoolean()
  freelanceUseNorma?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  freelanceNormaPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10_000_000_000)
  freelanceWithheldRp?: number;
}

export class TaxEstimateRequestDto extends SaveTaxProfileDto {
  @Type(() => Number)
  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;
}
