import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export type NotificationActionType =
  | 'MARK_PAID'
  | 'DEFER_NEXT_CYCLE'
  | 'SNOOZE_24H'
  | 'DISMISS';

export class ExecuteNotificationActionDto {
  @IsIn(['MARK_PAID', 'DEFER_NEXT_CYCLE', 'SNOOZE_24H', 'DISMISS'])
  action!: NotificationActionType;
}

export class SyncNotificationsDto {
  @IsOptional()
  referenceDateIso?: string;

  @IsOptional()
  includeWeeklyDigest?: boolean;
}

export class SnoozeNotificationDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  hours?: number;
}
