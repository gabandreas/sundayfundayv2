import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateTelegramConfigDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  botToken?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  allowedChatId?: string | null;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyOnCron?: boolean;

  @IsOptional()
  @IsBoolean()
  rotateWebhookSecret?: boolean;
}

export class TestTelegramPingDto {
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  message?: string;
}

export class RegisterTelegramWebhookDto {
  @IsString()
  @MaxLength(240)
  publicApiBaseUrl!: string;
}
