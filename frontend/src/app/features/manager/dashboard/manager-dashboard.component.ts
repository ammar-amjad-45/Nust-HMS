import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ManagerDashboardOverview } from '../../../core/models/manager.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  AttendanceCardComponent,
  AttendanceMinorMetric,
  AttendanceStats,
} from '../../../shared/components/attendance-card/attendance-card.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { BreadcrumbItem, PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  formatDisplayDate,
  formatDisplayTimePkt,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

/**
 * Manager/Caretaker Dashboard (`/manager/dashboard`).
 *
 * Security & policy rules:
 * - Assigned-hostel scope chip is informational; backend enforces hostel-level authorization.
 * - Confidential complaints against the Hostel Manager never appear in counts, queues, or activity.
 * - Attendance summary uses the 5 finalized statuses plus separate Needs Review count.
 * - Never seeds fabricated operational totals in Development Preview.
 */
@Component({
  selector: 'app-manager-dashboard',
  imports: [
    DecimalPipe,
    RouterLink,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    AttendanceCardComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
  ],
  template: `
    <app-page-header
      title="Dashboard"
      [subtitle]="todaySubtitle"
      [crumbs]="crumbs"
      [scopeLabel]="scopeLabel()"
    >
      <ng-container actions>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          [disabled]="loading()"
          (click)="refreshDashboard()"
        >
          <app-icon name="refresh" size="sm" />
          Refresh
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live hostel occupancy, action queues, attendance totals, and activity records are not loaded in Development Preview mode. Sign in once connected to the NUST HMS backend to manage your assigned hostel."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="4" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load manager dashboard"
            [message]="error()!"
            (retry)="loadDashboard()"
          />
        </section>
      } @else {
        <!-- Primary 4 KPI cards -->
        <div class="hms-grid">
          <a class="card stat no-underline" routerLink="/manager/students">
            <span class="k">Students</span>
            <span class="v">{{ kpis() ? (kpis()!.totalStudents | number) : '—' }}</span>
            <span class="help">
              {{
                kpis()
                  ? kpis()!.pendingAllocations + ' awaiting a bed'
                  : 'Assigned hostel residents'
              }}
            </span>
          </a>

          <a class="card stat no-underline" routerLink="/manager/rooms">
            <span class="k">Occupancy</span>
            <span class="v">{{ kpis() ? kpis()!.occupancyPercent + '%' : '—' }}</span>
            <span class="help">
              {{
                kpis()
                  ? (kpis()!.occupiedBeds | number) + ' of ' + (kpis()!.totalBeds | number) + ' beds'
                  : 'Current bed utilization'
              }}
            </span>
          </a>

          <a class="card stat no-underline" routerLink="/manager/rooms">
            <span class="k">Available beds</span>
            <span class="v">{{ kpis() ? (kpis()!.availableBeds | number) : '—' }}</span>
            <span class="help">Ready for allocation</span>
          </a>

          <div class="card stat">
            <span class="k">Pending actions</span>
            <span class="v">{{ kpis() ? (kpis()!.pendingActionsTotal | number) : '—' }}</span>
            <span class="help">Approvals and operational tasks</span>
          </div>
        </div>

        <!-- Needs your action + Tonight's attendance -->
        <div class="two-col">
          <section class="card overflow-hidden" aria-labelledby="mgr-nya-h">
            <div class="card-pad" style="padding-bottom: 12px">
              <div class="card-head">
                <h2 id="mgr-nya-h">Needs your action</h2>
                <span class="nav-count" style="margin: 0">{{ actionQueue().length }}</span>
              </div>
            </div>

            @if (actionQueue().length > 0) {
              <div>
                @for (item of actionQueue(); track item.id) {
                  <a
                    class="queue-item no-underline text-inherit"
                    [routerLink]="item.route"
                  >
                    <span class="badge badge-sm" [class]="'badge badge-sm t-' + item.tone">
                      <app-icon
                        [name]="
                          item.tone === 'danger'
                            ? 'alert'
                            : item.tone === 'warning'
                              ? 'clock'
                              : 'arrowr'
                        "
                        size="sm"
                      />
                    </span>
                    <span class="flex-1 min-w-0">
                      <span class="block font-medium text-[#142F50]">{{ item.title }}</span>
                      @if (item.subtitle) {
                        <span class="help">{{ item.subtitle }}</span>
                      }
                    </span>
                    <app-icon name="chevr" />
                  </a>
                }
              </div>
            } @else {
              <div class="card-pad" style="padding-top: 0">
                <app-empty-state
                  icon="check"
                  title="No pending items loaded"
                  description="Overdue returns, flagged attendance reviews, pending bed allocations, and student requests requiring review appear here."
                />
              </div>
            }
          </section>

          <app-attendance-card
            headingId="mgr-att-h"
            [sessionState]="attendanceSessionState()"
            [windowStartLabel]="attendanceWindowStart()"
            [windowEndLabel]="attendanceWindowEnd()"
            [reviewCount]="attendanceReviewCount()"
            [stats]="attendanceStats()"
            [minorMetrics]="attendanceMinorMetrics()"
          >
            @if (!attendanceStats()) {
              <p class="muted">
                Hostel-wide nightly attendance totals and manual verification counts load from the
                backend during the 10:30 PM to 11:30 PM PKT session.
              </p>
            }

            <ng-container footer>
              <span class="help">{{ attendanceUpdatedCaption() }}</span>
              <a class="btn btn-secondary btn-sm" routerLink="/manager/attendance">
                Open attendance
              </a>
            </ng-container>
          </app-attendance-card>
        </div>

        <!-- Secondary 5 Operational KPI Cards -->
        <div class="hms-grid">
          <a class="card stat no-underline" routerLink="/manager/leave">
            <span class="k">Overdue returns</span>
            <span class="v">{{ kpis() ? kpis()!.overdueReturns : '—' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/manager/allocations">
            <span class="k">Pending allocations</span>
            <span class="v">{{ kpis() ? kpis()!.pendingAllocations : '—' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/manager/complaints">
            <span class="k">Open complaints</span>
            <span class="v">{{ kpis() ? kpis()!.openOrdinaryComplaints : '—' }}</span>
            <span class="help">Ordinary hostel complaints</span>
          </a>

          <a class="card stat no-underline" routerLink="/manager/maintenance">
            <span class="k">Maintenance open</span>
            <span class="v">{{ kpis() ? kpis()!.openMaintenance : '—' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/manager/visitors">
            <span class="k">Visitor requests</span>
            <span class="v">{{ kpis() ? kpis()!.pendingVisitors : '—' }}</span>
            <span class="help">Pending review</span>
          </a>
        </div>

        <!-- Recent activity & Announcements -->
        <div class="two-col">
          <section class="card overflow-hidden" aria-labelledby="mgr-act-h">
            <div class="card-pad" style="padding-bottom: 8px">
              <div class="card-head">
                <h2 id="mgr-act-h">Recent activity</h2>
                <a class="btn btn-ghost btn-sm" routerLink="/manager/activity">View all</a>
              </div>
            </div>

            @if (recentActivity().length > 0) {
              <div>
                @for (act of recentActivity().slice(0, 6); track act.id) {
                  <div class="queue-item">
                    <div class="flex-1 min-w-0">
                      <div class="font-medium text-[#142F50]">{{ act.action }}</div>
                      <div class="help">
                        {{ act.recordRef }} · {{ act.actorName }} ·
                        {{ notifications.formatRelativeTime(act.timestamp) }}
                      </div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="card-pad muted m-0">No hostel activity recorded yet.</p>
            }
          </section>

          <section class="card card-pad stack" aria-labelledby="mgr-ann-h">
            <div class="card-head">
              <h2 id="mgr-ann-h">Announcements</h2>
              <a class="btn btn-ghost btn-sm" routerLink="/manager/announcements">Manage</a>
            </div>

            @if (recentAnnouncements().length > 0) {
              <div>
                @for (ann of recentAnnouncements().slice(0, 3); track ann.id) {
                  <div class="list-row items-start">
                    <div class="min-w-0 flex-1">
                      <div class="font-semibold text-[#142F50]">{{ ann.title }}</div>
                      <div class="help">
                        {{ ann.scope === 'university' ? 'University-wide' : 'This hostel' }} ·
                        {{ formatDate(ann.publishAt) }}
                      </div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="muted m-0">No active announcements.</p>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class ManagerDashboardComponent implements OnInit {
  private readonly managerApi = inject(ManagerPortalService);
  protected readonly notifications = inject(NotificationService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs: readonly BreadcrumbItem[] = [{ label: 'Dashboard' }];
  protected readonly todaySubtitle = formatDisplayDate(getTodayPktIso(), { weekday: true });

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<ManagerDashboardOverview | null>(null);

  protected readonly scopeLabel = computed(
    () => this.overview()?.kpis.hostelName || this.managerApi.hostelScopeLabel(),
  );

  protected readonly kpis = computed(() => this.overview()?.kpis ?? null);
  protected readonly actionQueue = computed(() => this.overview()?.actionQueue ?? []);
  protected readonly recentActivity = computed(() => this.overview()?.recentActivity ?? []);
  protected readonly recentAnnouncements = computed(
    () => this.overview()?.recentAnnouncements ?? [],
  );

  protected readonly attendanceSessionState = computed(
    () => this.overview()?.attendance.session.state ?? 'upcoming',
  );
  protected readonly attendanceWindowStart = computed(
    () => this.overview()?.attendance.session.windowStartLabel ?? '10:30 PM',
  );
  protected readonly attendanceWindowEnd = computed(
    () => this.overview()?.attendance.session.windowEndLabel ?? '11:30 PM',
  );
  protected readonly attendanceReviewCount = computed(
    () => this.overview()?.attendance.needsReviewCount ?? 0,
  );

  protected readonly attendanceStats = computed<AttendanceStats | null>(() => {
    const att = this.overview()?.attendance;
    if (!att) {
      return null;
    }
    return {
      present: att.presentTotal,
      expected: att.expected,
      gps: att.gpsVerified,
      manual: att.manuallyVerified,
    };
  });

  protected readonly attendanceMinorMetrics = computed<readonly AttendanceMinorMetric[]>(() => {
    const att = this.overview()?.attendance;
    if (!att) {
      return [];
    }
    return [
      { label: 'Flagged for review', value: att.flaggedExceptionsCount },
      { label: 'Not marked', value: att.notMarked },
      { label: 'On leave', value: att.onLeave },
    ];
  });

  protected readonly attendanceUpdatedCaption = computed(() => {
    const ts = this.overview()?.attendance.lastUpdatedAt;
    return ts ? `Updated ${formatDisplayTimePkt(ts)}` : 'Live updates active when connected';
  });

  ngOnInit(): void {
    void this.loadDashboard();
  }

  protected async loadDashboard(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getDashboardOverview();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.overview.set(null);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.overview.set(res.data);
  }

  protected async refreshDashboard(): Promise<void> {
    if (this.managerApi.isPreviewModeOnly()) {
      this.toast.show(
        'Dashboard refresh is unavailable in Development Preview mode.',
        'warning',
      );
      return;
    }
    await this.loadDashboard();
    if (!this.error()) {
      this.toast.show('Dashboard refreshed.', 'success');
    }
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
