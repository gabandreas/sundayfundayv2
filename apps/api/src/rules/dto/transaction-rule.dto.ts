import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  FixedEssentialCategory,
  RuleMatchField,
  RuleTargetType,
} from '@prisma/client';

export class CreateTransactionRuleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  pattern!: string;

  @IsOptional()
  @IsEnum(RuleMatchField)
  matchField?: RuleMatchField;

  @IsOptional()
  @IsEnum(RuleTargetType)
  targetType?: RuleTargetType;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  targetCategory!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  targetBucketKey?: string;

  @IsOptional()
  @IsEnum(FixedEssentialCategory)
  fixedEssentialCategory?: FixedEssentialCategory;

  @IsOptional()
  @IsBoolean()
  markRecurring?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTransactionRuleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  pattern?: string;

  @IsOptional()
  @IsEnum(RuleMatchField)
  matchField?: RuleMatchField;

  @IsOptional()
  @IsEnum(RuleTargetType)
  targetType?: RuleTargetType;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  targetCategory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  targetBucketKey?: string | null;

  @IsOptional()
  fixedEssentialCategory?: FixedEssentialCategory | null;

  @IsOptional()
  @IsBoolean()
  markRecurring?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class TestTransactionRuleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  merchant?: string;
}
