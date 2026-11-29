import {
  ArrayMaxSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateReceivableDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  counterparty!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(140)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(100)
  @Max(10_000_000_000)
  principalRp!: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  fundingSource?: string;

  @IsDateString()
  issuedDate!: string;

  @IsOptional()
  @IsDateString()
  expectedDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  sourceTransactionId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  splitGroupId?: string;

  @IsOptional()
  @IsBoolean()
  autoRefundOnSettle?: boolean;

  @IsOptional()
  @IsIn(['DAILY_OPERATIONAL', 'SAVINGS'])
  refundTargetPool?: 'DAILY_OPERATIONAL' | 'SAVINGS';
}

export class RecordReceivablePaymentDto {
  @Type(() => Number)
  @IsNumber()
  @Min(100)
  @Max(10_000_000_000)
  amountRp!: number;

  @IsOptional()
  @IsDateString()
  paidDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  note?: string;

  @IsOptional()
  @IsBoolean()
  skipAutoRefund?: boolean;
}

export class GroupExpenseItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  paidBy!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(100)
  @Max(10_000_000_000)
  amountRp!: number;

  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  participants!: string[];
}

export class SimplifyGroupDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => GroupExpenseItemDto)
  expenses!: GroupExpenseItemDto[];
}

export class UpdateReceivableStatusDto {
  @IsOptional()
  @IsIn(['OPEN', 'PARTIAL', 'SETTLED', 'WRITTEN_OFF'])
  status?: 'OPEN' | 'PARTIAL' | 'SETTLED' | 'WRITTEN_OFF';

  @IsOptional()
  @IsDateString()
  expectedDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;
}
