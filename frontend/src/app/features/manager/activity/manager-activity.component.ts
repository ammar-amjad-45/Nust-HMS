import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ManagerActivityEntry } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { NotificationItem } from '../../../core/models/notification.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { TabOption, TabsComponent } from '../../../shared/components/tabs/tabs.component';
import { formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

const PER_PAGE = 8;

/**
 * Manager Notifications & Activity module (`/manager/activity`).
 * Tabbed Notifications + assigned-hostel Activity feed (defensively excluding confidential items).
 */
@Component({
  selector: 'app-manager-activity',
  imports: [
    RouterLink,
    PageHeaderComponent,
    TabsComponent,
    SegmentedControlComponent,
    PaginationComponent,
    AlertBoxComponent,
    AppIconComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
  ],
  template: `
    <app-page-header
      title="Notifications / Activity"
      subtitle="In-app notifications and operational activity for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live notifications and hostel activity records are not loaded in Development Preview mode."
        />
      }

      <app-tabs
        [tabs]="tabs()"
        [activeKey]="activeTab()"
        (activeKeyChange)="onTabChange($event)"
      />

      @if (activeTab() === 'notifications') {
        <section class="card overflow-hidden" role="tabpanel" aria-label="Notifications">
          <div
            class="card-head"
            style="padding: 16px 20px; border-bottom: 1px solid var(--c-divider); align-items: center"
          >
            <app-segmented-control
              ariaLabel="Filter notifications"
              [options]="filterOptions()"
              [value]="notifFilter()"
              (valueChange)="onFilterChange($event)"
            />

            <button
              type="button"
              class="btn btn-secondary btn-sm"
              [disabled]="notifications.unreadCount() === 0 || notifications.mutating()"
              (click)="onMarkAllRead()"
            >
              <app-icon name="check" size="sm" />
              Mark all as read
            </button>
          </div>

          @if (notifications.loading()) {
            <div class="card-pad">
              <app-loading-skeleton variant="list" [count]="4" />
            </div>
          } @else if (notifications.error() && !previewUnavailable()) {
            <app-error-state
              title="Unable to load notifications"
              [message]="notifications.error()!"
              (retry)="loadNotifications()"
            />
          } @else if (pagedNotifications().length === 0) {
            @if (notifFilter() === 'unread') {
              <app-empty-state
                icon="check"
                title="No unread notifications"
                description="You have read everything."
              >
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  (click)="onFilterChange('all')"
                >
                  Show all notifications
                </button>
              </app-empty-state>
            } @else {
              <app-empty-state
                icon="bell"
                title="No notifications yet"
                description="Operational alerts and student request updates appear here."
              />
            }
          } @else {
            <div>
              @for (item of pagedNotifications(); track item.id) {
                <div
                  class="notif"
                  [class.read]="item.read"
                  [class.unread]="!item.read"
                  style="padding: 14px 20px"
                >
                  <span class="dot" aria-hidden="true"></span>
                  <div class="flex-1 min-w-0">
                    <div class="notif-title">{{ item.title }}</div>
                    @if (item.body) {
                      <div class="muted text-[13px] leading-5">{{ item.body }}</div>
                    }
                    <div class="help mt-1" [attr.title]="formatDateTime(item.createdAt)">
                      {{ notifications.formatRelativeTime(item.createdAt) }}
                    </div>
                  </div>
                  <div class="flex flex-wrap items-start justify-end gap-1">
                    @if (!item.read) {
                      <button
                        type="button"
                        class="link-btn"
                        [disabled]="notifications.mutating()"
                        (click)="onMarkRead(item)"
                      >
                        Mark as read
                      </button>
                    }
                    @if (item.link) {
                      <a
                        class="btn btn-ghost btn-sm"
                        [routerLink]="item.link"
                        (click)="onMarkRead(item)"
                      >
                        Open
                        <app-icon name="chevr" size="sm" />
                      </a>
                    }
                  </div>
                </div>
              }
            </div>

            <app-pagination
              [page]="safePage()"
              [pageSize]="perPage"
              [total]="filteredNotifications().length"
              noun="notifications"
              (pageChange)="currentPage.set($event)"
            />
          }
        </section>
      }

      @if (activeTab() === 'activity') {
        <section class="card overflow-hidden" role="tabpanel" aria-label="Hostel activity">
          @if (activityLoading()) {
            <div class="card-pad">
              <app-loading-skeleton variant="list" [count]="5" />
            </div>
          } @else if (activityError()) {
            <app-error-state
              title="Unable to load hostel activity"
              [message]="activityError()!"
              (retry)="loadActivity()"
            />
          } @else if (activity().length === 0) {
            <app-empty-state
              icon="activity"
              title="No activity yet"
              description="Operational decisions, room allocations, and manual attendance verifications for your assigned hostel appear here."
            />
          } @else {
            <div>
              @for (entry of activity(); track entry.id) {
                <div class="queue-item">
                  <span class="hub-icon">
                    <app-icon name="activity" />
                  </span>
                  <div class="flex-1 min-w-0">
                    <div class="font-medium text-[#142F50]">{{ entry.action }}</div>
                    <div class="help">
                      {{ entry.recordRef }}@if (entry.nextStep) { · {{ entry.nextStep }} }
                    </div>
                    <div class="help">
                      {{ entry.actorName }} · {{ entry.actorRole }} ·
                      {{ formatDateTime(entry.timestamp) }}
                    </div>
                  </div>
                  @if (entry.resultLabel) {
                    <app-status-badge [label]="entry.resultLabel" [small]="true" />
                  }
                </div>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class ManagerActivityComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  protected readonly notifications = inject(NotificationService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/activity');
  protected readonly perPage = PER_PAGE;

  protected readonly activeTab = signal<'notifications' | 'activity'>('notifications');
  protected readonly notifFilter = signal<'all' | 'unread'>('all');
  protected readonly currentPage = signal(1);
  protected readonly previewUnavailable = signal(false);

  protected readonly activityLoading = signal(false);
  protected readonly activityError = signal<string | null>(null);
  protected readonly activity = signal<readonly ManagerActivityEntry[]>([]);

  protected readonly tabs = computed<readonly TabOption[]>(() => [
    {
      key: 'notifications',
      label: 'Notifications',
      count: this.notifications.unreadCount() || undefined,
    },
    { key: 'activity', label: 'Activity' },
  ]);

  protected readonly filterOptions = computed<readonly SegmentedOption[]>(() => [
    { value: 'all', label: 'All', count: this.notifications.items().length },
    { value: 'unread', label: 'Unread', count: this.notifications.unreadCount() },
  ]);

  protected readonly filteredNotifications = computed<readonly NotificationItem[]>(() => {
    const all = this.notifications.items();
    return this.notifFilter() === 'unread' ? all.filter((n) => !n.read) : all;
  });

  protected readonly safePage = computed(() => {
    const totalPages = Math.max(1, Math.ceil(this.filteredNotifications().length / PER_PAGE));
    return Math.min(this.currentPage(), totalPages);
  });

  protected readonly pagedNotifications = computed<readonly NotificationItem[]>(() => {
    const start = (this.safePage() - 1) * PER_PAGE;
    return this.filteredNotifications().slice(start, start + PER_PAGE);
  });

  ngOnInit(): void {
    if (this.managerApi.isPreviewModeOnly()) {
      this.previewUnavailable.set(true);
      return;
    }
    void this.loadNotifications();
    void this.loadActivity();
  }

  protected async loadNotifications(): Promise<void> {
    if (this.managerApi.isPreviewModeOnly()) {
      this.previewUnavailable.set(true);
      return;
    }
    await this.notifications.load();
  }

  protected async loadActivity(): Promise<void> {
    this.activityLoading.set(true);
    this.activityError.set(null);

    const res = await this.managerApi.getHostelActivity();
    this.activityLoading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.activity.set([]);
      return;
    }
    if (!res.ok) {
      this.activityError.set(res.error);
      return;
    }
    this.activity.set(res.data ?? []);
  }

  protected onTabChange(key: string): void {
    this.activeTab.set(key === 'activity' ? 'activity' : 'notifications');
  }

  protected onFilterChange(value: string): void {
    this.notifFilter.set(value === 'unread' ? 'unread' : 'all');
    this.currentPage.set(1);
  }

  protected async onMarkRead(item: NotificationItem): Promise<void> {
    if (item.read) {
      return;
    }
    const ok = await this.notifications.markAsRead(item.id);
    if (!ok) {
      this.toast.show('Unable to update notification status.', 'danger');
    }
  }

  protected async onMarkAllRead(): Promise<void> {
    const ok = await this.notifications.markAllAsRead();
    if (ok) {
      this.toast.show('All notifications marked as read.', 'success');
    } else {
      this.toast.show('Unable to mark notifications as read.', 'danger');
    }
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
