import {
  IsString,
  IsNotEmpty,
  IsNumber,
  Min,
  IsInt,
  Max,
  IsEnum,
  IsDateString,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { TransactionType, FixedEssentialCategory } from '@prisma/client';

export class CreateTransactionDto {
  @IsInt()
  @Min(1)
  @Max(12)
  month: number;

  @IsInt()
  @Min(2000)
  year: number;

  @IsEnum(TransactionType)
  type: TransactionType;

  @IsString()
  @IsNotEmpty()
  label: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsDateString()
  @IsNotEmpty()
  date: string;

  @IsOptional()
  @IsEnum(FixedEssentialCategory)
  fixedEssentialCategory?: FixedEssentialCategory;

  @IsOptional()
  @IsString()
  bucketKey?: string;

  @IsOptional()
  @IsBoolean()
  isOperationalRefund?: boolean;

  @IsOptional()
  @IsEnum(['CASH', 'PAYLATER', 'CC'])
  paymentMethod?: 'CASH' | 'PAYLATER' | 'CC';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(24)
  paylaterTenor?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(20)
  interestRateMonthlyPct?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(15)
  handlingFeePct?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000000)
  conversionAdminFeeRp?: number;

  @IsOptional()
  @IsBoolean()
  holdPastCutoff?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  billingStartMonth?: number;

  @IsOptional()
  @IsInt()
  @Min(2000)
  @Max(2100)
  billingStartYear?: number;
}
