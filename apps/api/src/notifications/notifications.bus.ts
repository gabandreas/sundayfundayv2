import { Injectable } from '@nestjs/common';
import { Observable, Subject, filter, map } from 'rxjs';

export type NotificationStreamEventKind =
  | 'CREATED'
  | 'UPDATED'
  | 'ACTIONED'
  | 'BULK_READ'
  | 'SYNCED';

export interface NotificationStreamEvent {
  userId: number;
  kind: NotificationStreamEventKind;
  notificationId?: number;
  unreadCount?: number;
  title?: string;
  severity?: string;
  emittedAtIso: string;
}

@Injectable()
export class NotificationsBus {
  private readonly subject = new Subject<NotificationStreamEvent>();

  emit(event: Omit<NotificationStreamEvent, 'emittedAtIso'>): void {
    this.subject.next({
      ...event,
      emittedAtIso: new Date().toISOString(),
    });
  }

  streamForUser(userId: number): Observable<NotificationStreamEvent> {
    return this.subject.asObservable().pipe(
      filter((ev) => ev.userId === userId),
      map((ev) => ev),
    );
  }
}
