import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NotificationItem } from '../../../core/models/notification.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { BreadcrumbItem, PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

@Component({
  selector: 'app-admin-notifications',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    SegmentedControlComponent,
    EmptyStateComponent,
    LoadingSkeletonComponent,
    StatusBadgeComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="Notifications"
      subtitle="System alerts, administrative escalations, and operational notices."
      [crumbs]="breadcrumbs"
    >
      <button
        actions
        type="button"
        class="btn btn-secondary btn-sm"
        [disabled]="notifications.unreadCount() === 0 || isPreviewMode()"
        (click)="markAllRead()"
      >
        Mark all as read
      </button>
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="refresh()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend notification endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <div class="mb-4 flex items-center justify-between gap-3 flex-wrap">
      <app-segmented-control
        [options]="filterOptions()"
        [value]="filter()"
        ariaLabel="Filter notifications"
        (valueChange)="filter.set($event)"
      />
    </div>

    <div class="card card-pad">
      @if (notifications.loading()) {
        <app-loading-skeleton variant="list" />
      } @else if (notifications.error()) {
        <app-alert-box tone="danger" [message]="notifications.error()!" />
      } @else if (filteredItems().length === 0) {
        <app-empty-state
          icon="bell"
          [title]="filter() === 'unread' ? 'No unread notifications' : 'No notifications yet'"
          [description]="
            isPreviewMode()
              ? 'Connect to the HMS backend to view live administrative notifications.'
              : 'System alerts and escalations will appear here.'
          "
        />
      } @else {
        <div class="divide-y divide-border">
          @for (item of filteredItems(); track item.id) {
            <div
              class="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              [class.opacity-75]="item.read"
            >
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-medium text-sm text-ink">{{ item.title }}</span>
                  @if (!item.read) {
                    <app-status-badge label="Unread" tone="info" [small]="true" />
                  }
                </div>
                <p class="text-sm text-muted">{{ item.body }}</p>
                <div class="text-xs text-muted">{{ formatDateTime(item.createdAt) }}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                @if (item.link) {
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    (click)="openItem(item)"
                  >
                    Open
                  </button>
                }
                @if (!item.read) {
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    (click)="markRead(item)"
                  >
                    Mark read
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class AdminNotificationsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  protected readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  protected readonly breadcrumbs: readonly BreadcrumbItem[] = [
    { label: 'Admin', route: '/admin/dashboard' },
    { label: 'Notifications' },
  ];
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly filter = signal<string>('all');

  protected readonly filterOptions = computed<readonly SegmentedOption[]>(() => [
    { value: 'all', label: `All (${this.notifications.items().length})` },
    { value: 'unread', label: `Unread (${this.notifications.unreadCount()})` },
  ]);

  protected readonly filteredItems = computed(() => {
    const items = this.notifications.items();
    return this.filter() === 'unread' ? items.filter((i) => !i.read) : items;
  });

  ngOnInit(): void {
    if (!this.isPreviewMode()) {
      void this.notifications.load();
    }
  }

  protected refresh(): void {
    if (!this.isPreviewMode()) {
      void this.notifications.load();
    }
  }

  protected markRead(item: NotificationItem): void {
    void this.notifications.markAsRead(item.id);
  }

  protected markAllRead(): void {
    void this.notifications.markAllAsRead();
  }

  protected openItem(item: NotificationItem): void {
    if (!item.read) {
      void this.notifications.markAsRead(item.id);
    }
    if (item.link) {
      void this.router.navigateByUrl(item.link);
    }
  }

  protected formatDateTime(value?: string | null): string {
    return formatDisplayDateTime(value);
  }
}
