import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, finalize, firstValueFrom, of, tap } from 'rxjs';
import { IconName } from '../../shared/components/app-icon/icon-paths';
import { ApiErrorResponse } from '../models/api.models';
import { NotificationItem } from '../models/notification.models';
import { ApiClientService } from './api-client.service';

const NOTIFICATION_ICON_RULES: readonly [RegExp, IconName, string][] = [
  [/alerts|announcement/, 'megaphone', 'Announcement'],
  [/mess|bill/, 'receipt', 'Mess & Billing'],
  [/room|allocation/, 'bed', 'Room allocation'],
  [/attendance/, 'calcheck', 'Attendance'],
  [/leave/, 'door', 'Leave'],
  [/complaint/, 'message', 'Complaint'],
  [/maintenance/, 'wrench', 'Maintenance'],
  [/visitor/, 'visitor', 'Visitor'],
  [/vehicle/, 'car', 'Vehicle'],
  [/freeze/, 'snow', 'Semester Freeze'],
  [/clearance/, 'clipcheck', 'Clearance'],
  [/profile|students/, 'idcard', 'Student record'],
];

interface Contract07NotificationDto {
  readonly id: string;
  readonly type?: string;
  readonly title: string;
  readonly body: string;
  readonly isRead?: boolean;
  readonly read?: boolean;
  readonly link?: string | null;
  readonly createdAt: string;
}

interface Contract07NotificationsMeData {
  readonly unreadCount: number;
  readonly notifications: readonly Contract07NotificationDto[];
}

/**
 * API-ready notification state service aligned to Contract 07 (`/api/v1/notifications/*`):
 * - `GET /api/v1/notifications/me` (`{ unreadCount, notifications }` + pagination `meta`)
 * - `GET /api/v1/notifications/me/unread-count` (`{ unreadCount }`)
 * - `PATCH /api/v1/notifications/:id/read`
 * - `PATCH /api/v1/notifications/read-all`
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(ApiClientService);

  private readonly itemsSignal = signal<readonly NotificationItem[]>([]);
  private readonly loadingSignal = signal(false);
  private readonly errorSignal = signal<string | null>(null);
  private readonly mutatingSignal = signal(false);

  readonly items = this.itemsSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly error = this.errorSignal.asReadonly();
  readonly mutating = this.mutatingSignal.asReadonly();

  readonly unreadItems = computed(() => this.itemsSignal().filter((n) => !n.read));
  readonly readItems = computed(() => this.itemsSignal().filter((n) => n.read));
  readonly unreadCount = computed(() => this.unreadItems().length);

  async load(unreadOnly?: boolean): Promise<void> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    await firstValueFrom(
      this.api
        .get<Contract07NotificationsMeData | readonly Contract07NotificationDto[]>(
          'notifications/me',
          unreadOnly !== undefined ? { unreadOnly } : undefined,
        )
        .pipe(
          tap((res) => {
            const payload = res.data;
            const rawList: readonly Contract07NotificationDto[] = Array.isArray(payload)
              ? payload
              : payload && 'notifications' in payload
                ? payload.notifications
                : [];
            const mapped: NotificationItem[] = rawList.map((n: Contract07NotificationDto) => ({
              id: n.id,
              title: n.title,
              body: n.body,
              createdAt: n.createdAt,
              read: n.isRead ?? n.read ?? false,
              category: n.type,
              link: n.link ?? undefined,
            }));
            mapped.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
            this.itemsSignal.set(mapped);
          }),
          catchError((err: ApiErrorResponse) => {
            this.errorSignal.set(
              err?.message || 'Unable to load notifications from the server.',
            );
            return of(null);
          }),
          finalize(() => this.loadingSignal.set(false)),
        ),
    );
  }

  async fetchUnreadCount(): Promise<number> {
    let count = this.unreadCount();
    await firstValueFrom(
      this.api.get<{ unreadCount: number }>('notifications/me/unread-count').pipe(
        tap((res) => {
          if (typeof res.data?.unreadCount === 'number') {
            count = res.data.unreadCount;
          }
        }),
        catchError(() => of(null)),
      ),
    );
    return count;
  }

  async markAsRead(id: string): Promise<boolean> {
    const target = this.itemsSignal().find((n) => n.id === id);
    if (!target || target.read) {
      return true;
    }

    this.mutatingSignal.set(true);
    let ok = false;

    await firstValueFrom(
      this.api.patch<null, Record<string, never>>(`notifications/${encodeURIComponent(id)}/read`, {}).pipe(
        tap(() => {
          ok = true;
          this.itemsSignal.update((list) =>
            list.map((item) => (item.id === id ? { ...item, read: true } : item)),
          );
        }),
        catchError(() => {
          ok = false;
          return of(null);
        }),
        finalize(() => this.mutatingSignal.set(false)),
      ),
    );

    return ok;
  }

  async markAllAsRead(): Promise<boolean> {
    if (this.unreadCount() === 0) {
      return true;
    }

    this.mutatingSignal.set(true);
    let ok = false;

    await firstValueFrom(
      this.api
        .patch<{ updatedCount: number } | null, Record<string, never>>('notifications/read-all', {})
        .pipe(
        tap(() => {
          ok = true;
          this.itemsSignal.update((list) => list.map((item) => ({ ...item, read: true })));
        }),
        catchError(() => {
          ok = false;
          return of(null);
        }),
        finalize(() => this.mutatingSignal.set(false)),
      ),
    );

    return ok;
  }

  reset(): void {
    this.itemsSignal.set([]);
    this.errorSignal.set(null);
    this.loadingSignal.set(false);
  }

  classifyIcon(item: NotificationItem): { icon: IconName; label: string } {
    const haystack = `${item.link ?? ''} ${item.category ?? ''} ${item.title.toLowerCase()}`;
    const match = NOTIFICATION_ICON_RULES.find(([pattern]) => pattern.test(haystack));
    return match ? { icon: match[1], label: match[2] } : { icon: 'bell', label: 'Update' };
  }

  formatRelativeTime(isoDate: string): string {
    const parsed = Date.parse(isoDate);
    if (Number.isNaN(parsed)) {
      return isoDate;
    }
    const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000));
    if (diffSec < 60) {
      return 'Just now';
    }
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) {
      return `${diffMin}m ago`;
    }
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) {
      return `${diffHours}h ago`;
    }
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) {
      return `${diffDays}d ago`;
    }
    return new Date(parsed).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
