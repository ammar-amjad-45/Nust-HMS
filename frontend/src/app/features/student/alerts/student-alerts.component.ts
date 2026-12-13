import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { NotificationItem } from '../../../core/models/notification.models';
import { StudentAnnouncement } from '../../../core/models/student.models';
import { NotificationService } from '../../../core/services/notification.service';
import { StudentPortalService } from '../../../core/services/student-portal.service';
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
import { formatDisplayDate, formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

const NOTIFICATIONS_PER_PAGE = 8;

/**
 * Student Announcements & Notifications module (`/student/alerts`).
 * Reproduces `prototype-reference/js/pages/notifications.js` and `announcementsHtml`
 * with tabbed Notifications (All/Unread filter, pagination, read actions) and Announcements.
 */
@Component({
  selector: 'app-student-alerts',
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
      title="Announcements & Notifications"
      subtitle="Hostel and university-wide announcements alongside your in-app notifications."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live notifications and announcements are not loaded in Development Preview mode."
        />
      }

      <app-tabs
        [tabs]="tabs()"
        [activeKey]="activeTab()"
        (activeKeyChange)="onTabChange($event)"
      />

      <!-- Notifications Tab -->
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
                description="Updates about requests, approvals, and announcements appear here."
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
                    <div class="notif-title">
                      @if (!item.read) {
                        <span class="sr-only">Unread: </span>
                      }
                      {{ item.title }}
                    </div>
                    @if (item.body) {
                      <div class="muted text-[13px] leading-5">{{ item.body }}</div>
                    }
                    <div
                      class="help mt-1"
                      [attr.title]="formatDateTime(item.createdAt)"
                    >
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

      <!-- Announcements Tab -->
      @if (activeTab() === 'announcements') {
        <section class="stack" style="gap: 12px" role="tabpanel" aria-label="Announcements">
          @if (annLoading()) {
            <div class="card card-pad">
              <app-loading-skeleton variant="card" [count]="3" />
            </div>
          } @else if (annError()) {
            <section class="card">
              <app-error-state
                title="Unable to load announcements"
                [message]="annError()!"
                (retry)="loadAnnouncements()"
              />
            </section>
          } @else if (announcements().length === 0) {
            <section class="card">
              <app-empty-state
                icon="megaphone"
                title="No announcements"
                description="University-wide and hostel-specific announcements will appear here once published."
              />
            </section>
          } @else {
            @for (ann of announcements(); track ann.id) {
              <article class="card card-pad stack" style="gap: 6px">
                <div class="flex flex-wrap items-center gap-2">
                  @if (ann.important) {
                    <app-status-badge label="Important" tone="warning" [small]="true" />
                  }
                  <app-status-badge
                    [label]="ann.scope === 'university' ? 'University-wide' : (ann.hostelName || 'Assigned hostel')"
                    tone="info"
                    [small]="true"
                  />
                  @if (!ann.read) {
                    <span class="badge badge-sm t-neutral">New</span>
                  }
                </div>

                <h3 class="m-0">{{ ann.title }}</h3>
                <p class="text-[14px] m-0">{{ ann.body }}</p>
                <div class="help">
                  {{ ann.authorName }} · {{ formatDate(ann.publishedAt) }}@if (ann.expiresAt) {
                    · until {{ formatDate(ann.expiresAt) }}
                  }
                </div>

                @if (!ann.read) {
                  <div>
                    <button
                      type="button"
                      class="link-btn"
                      (click)="onMarkAnnouncementRead(ann)"
                    >
                      Mark as read
                    </button>
                  </div>
                }
              </article>
            }
          }
        </section>
      }
    </div>
  `,
})
export class StudentAlertsComponent implements OnInit {
  protected readonly notifications = inject(NotificationService);
  private readonly studentApi = inject(StudentPortalService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/alerts');
  protected readonly perPage = NOTIFICATIONS_PER_PAGE;

  protected readonly activeTab = signal<'notifications' | 'announcements'>('notifications');
  protected readonly notifFilter = signal<'all' | 'unread'>('all');
  protected readonly currentPage = signal(1);

  protected readonly previewUnavailable = signal(false);
  protected readonly annLoading = signal(false);
  protected readonly annError = signal<string | null>(null);
  protected readonly announcements = signal<readonly StudentAnnouncement[]>([]);

  protected readonly tabs = computed<readonly TabOption[]>(() => [
    {
      key: 'notifications',
      label: 'Notifications',
      count: this.notifications.unreadCount() || undefined,
    },
    {
      key: 'announcements',
      label: 'Announcements',
      count: this.announcements().filter((a) => !a.read).length || undefined,
    },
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
    const totalPages = Math.max(
      1,
      Math.ceil(this.filteredNotifications().length / NOTIFICATIONS_PER_PAGE),
    );
    return Math.min(this.currentPage(), totalPages);
  });

  protected readonly pagedNotifications = computed<readonly NotificationItem[]>(() => {
    const start = (this.safePage() - 1) * NOTIFICATIONS_PER_PAGE;
    return this.filteredNotifications().slice(start, start + NOTIFICATIONS_PER_PAGE);
  });

  ngOnInit(): void {
    if (this.studentApi.isPreviewModeOnly()) {
      this.previewUnavailable.set(true);
      return;
    }
    void this.loadNotifications();
    void this.loadAnnouncements();
  }

  protected async loadNotifications(): Promise<void> {
    if (this.studentApi.isPreviewModeOnly()) {
      this.previewUnavailable.set(true);
      return;
    }
    await this.notifications.load();
  }

  protected async loadAnnouncements(): Promise<void> {
    this.annLoading.set(true);
    this.annError.set(null);

    const res = await this.studentApi.getAnnouncements();
    this.annLoading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.announcements.set([]);
      return;
    }

    if (!res.ok) {
      this.annError.set(res.error);
      return;
    }

    this.announcements.set(res.data ?? []);
  }

  protected onTabChange(tabId: string): void {
    this.activeTab.set(tabId === 'announcements' ? 'announcements' : 'notifications');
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

  protected async onMarkAnnouncementRead(ann: StudentAnnouncement): Promise<void> {
    const res = await this.studentApi.markAnnouncementRead(ann.id);
    if (res.isPreviewUnavailable) {
      this.toast.show(res.error || 'Unavailable in Development Preview mode.', 'warning');
      return;
    }
    if (!res.ok) {
      this.toast.show(res.error || 'Unable to update announcement status.', 'danger');
      return;
    }
    this.announcements.update((list) =>
      list.map((item) => (item.id === ann.id ? { ...item, read: true } : item)),
    );
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
