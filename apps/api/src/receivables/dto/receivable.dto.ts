import {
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
