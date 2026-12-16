import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminDashboardOverview } from '../../../core/models/admin.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { NotificationService } from '../../../core/services/notification.service';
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
import { PkrCurrencyPipe } from '../../../shared/pipes/pkr-currency.pipe';
import {
  formatDisplayDate,
  formatMonthLabel,
  getCurrentPeriodPkt,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

/**
 * System Admin Dashboard (`/admin/dashboard`).
 * University-wide occupancy, 5-status attendance oversight, system alerts,
 * mess billing overview, hostel performance, recent audit activity, and announcements.
 * Never fabricates operational figures in Development Preview.
 */
@Component({
  selector: 'app-admin-dashboard',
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
    PkrCurrencyPipe,
  ],
  template: `
    <app-page-header
      title="Dashboard"
      [subtitle]="'University-wide · ' + todaySubtitle"
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live university-wide occupancy, attendance, billing, and audit metrics are not loaded in Development Preview mode."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="4" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load admin dashboard"
            [message]="error()!"
            (retry)="loadDashboard()"
          />
        </section>
      } @else {
        <!-- Primary 5 University-Wide KPI Cards -->
        <div class="hms-grid">
          <a class="card stat no-underline" routerLink="/admin/students">
            <span class="k">Students in hostels</span>
            <span class="v">{{ kpis() ? (kpis()!.totalStudents | number) : '—' }}</span>
            <span class="help">
              {{ kpis() ? kpis()!.pendingAllocations + ' awaiting a bed' : 'University-wide residents' }}
            </span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/hostels">
            <span class="k">Hostels</span>
            <span class="v">{{ kpis() ? kpis()!.activeHostels : '—' }}</span>
            <span class="help">{{ kpis() ? kpis()!.totalHostels + ' total' : 'Active hostels' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/allocations">
            <span class="k">Occupied beds</span>
            <span class="v">{{ kpis() ? (kpis()!.occupiedBeds | number) : '—' }}</span>
            <span class="help">
              {{ kpis() ? 'of ' + (kpis()!.totalBeds | number) : 'Allocated capacity' }}
            </span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/allocations">
            <span class="k">Available beds</span>
            <span class="v">{{ kpis() ? (kpis()!.availableBeds | number) : '—' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/reports">
            <span class="k">Occupancy</span>
            <span class="v">{{ kpis() ? kpis()!.occupancyPercent + '%' : '—' }}</span>
          </a>
        </div>

        <!-- Attendance Oversight + System Alerts -->
        <div class="two-col">
          <app-attendance-card
            headingId="adm-att-h"
            [sessionState]="attendanceSessionState()"
            [windowStartLabel]="attendanceWindowStart()"
            [windowEndLabel]="attendanceWindowEnd()"
            [reviewCount]="attendanceReviewCount()"
            [context]="overview()?.attendanceContextLabel || 'All hostels (read-only monitoring)'"
            [stats]="attendanceStats()"
            [minorMetrics]="attendanceMinorMetrics()"
          >
            @if (!attendanceStats()) {
              <p class="muted">
                University-wide nightly attendance summary across all hostels loads from the backend.
              </p>
            }

            <ng-container footer>
              <span class="help">Read-only monitoring</span>
              <a class="btn btn-secondary btn-sm" routerLink="/admin/attendance">
                Attendance monitoring
              </a>
            </ng-container>
          </app-attendance-card>

          <section class="card overflow-hidden" aria-labelledby="adm-alerts-h">
            <div class="card-pad" style="padding-bottom: 8px">
              <h2 id="adm-alerts-h">System alerts</h2>
            </div>

            @if (alerts().length > 0) {
              <div>
                @for (item of alerts(); track item.id) {
                  <a
                    class="queue-item no-underline text-inherit"
                    [routerLink]="item.route"
                  >
                    <span class="flex-1 min-w-0 flex flex-col items-start gap-1">
                      <span [class]="'badge badge-sm t-' + item.tone">
                        <app-icon
                          [name]="
                            item.tone === 'danger'
                              ? 'alert'
                              : item.tone === 'warning'
                                ? 'clock'
                                : 'info'
                          "
                          size="sm"
                        />
                        {{ item.category }}
                      </span>
                      <span class="text-[13px] leading-[18px]">{{ item.message }}</span>
                    </span>
                    <app-icon name="chevr" />
                  </a>
                }
              </div>
            } @else {
              <div class="card-pad" style="padding-top: 0">
                <app-empty-state
                  icon="check"
                  title="No active system alerts"
                  description="Staffing gaps, delayed clearances, and attendance anomalies appear here once loaded."
                />
              </div>
            }
          </section>
        </div>

        <!-- Secondary Operational KPIs -->
        <div class="hms-grid">
          <a class="card stat no-underline" routerLink="/admin/leave">
            <span class="k">Pending operational requests</span>
            <span class="v">{{ kpis() ? kpis()!.pendingOperationalRequests : '—' }}</span>
            <span class="help">Across all hostels</span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/leave">
            <span class="k">Overdue returns</span>
            <span class="v">{{ kpis() ? kpis()!.overdueReturns : '—' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/allocations">
            <span class="k">Pending allocations</span>
            <span class="v">{{ kpis() ? kpis()!.pendingAllocations : '—' }}</span>
          </a>

          <a class="card stat no-underline" routerLink="/admin/mess">
            <span class="k">Payments awaiting Accounts</span>
            <span class="v">{{ kpis() ? kpis()!.paymentsAwaitingAccounts : '—' }}</span>
            <span class="help">{{ selectedPeriodLabel() }}</span>
          </a>
        </div>

        <!-- Mess Billing Overview -->
        <section class="card card-pad stack" aria-labelledby="adm-mess-h">
          <div class="card-head">
            <h2 id="adm-mess-h">Mess &amp; Billing overview</h2>
            <label class="tbl-filter">
              <span class="sr-only">Billing period</span>
              <select
                id="adm-billing-period"
                name="billingPeriod"
                class="control"
                aria-label="Billing period"
                [value]="selectedPeriod()"
                (change)="onPeriodChange($event)"
              >
                @for (p of availablePeriods(); track p) {
                  <option [value]="p">{{ formatMonth(p) }}</option>
                }
              </select>
            </label>
          </div>

          <div class="hms-grid">
            <div class="card stat" style="box-shadow: none">
              <span class="k">Billed</span>
              <span class="v" style="font-size: 22px">
                {{ billing() ? (billing()!.billedTotalPkr | pkr) : '—' }}
              </span>
            </div>
            <div class="card stat" style="box-shadow: none">
              <span class="k">Collected (verified)</span>
              <span class="v" style="font-size: 22px">
                {{ billing() ? (billing()!.collectedVerifiedPkr | pkr) : '—' }}
              </span>
            </div>
            <div class="card stat" style="box-shadow: none">
              <span class="k">Outstanding</span>
              <span class="v" style="font-size: 22px">
                {{ billing() ? (billing()!.outstandingTotalPkr | pkr) : '—' }}
              </span>
            </div>
            <div class="card stat" style="box-shadow: none">
              <span class="k">Collection rate</span>
              <span class="v" style="font-size: 22px">
                {{ billing() ? billing()!.collectionRatePercent + '%' : '—' }}
              </span>
            </div>
          </div>
        </section>

        <!-- Hostel Performance Table -->
        <section class="card overflow-hidden" aria-labelledby="adm-perf-h">
          <div class="card-pad" style="padding-bottom: 8px">
            <h2 id="adm-perf-h">Hostel performance</h2>
          </div>

          @if (hostelPerformance().length > 0) {
            <div
              class="table-wrap"
              style="border: 0; border-top: 1px solid var(--c-divider); border-radius: 0"
            >
              <table class="hms-table table-cards" aria-label="Hostel performance">
                <thead>
                  <tr>
                    <th scope="col">Hostel</th>
                    <th scope="col">Manager</th>
                    <th scope="col" class="num">Occupancy</th>
                    <th scope="col" class="num">Attendance</th>
                    <th scope="col" class="num">Open requests</th>
                    <th scope="col" class="num">Overdue returns</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of hostelPerformance(); track row.hostelId) {
                    <tr>
                      <th scope="row" class="cell-main" data-l="Hostel">
                        {{ row.hostelName }}
                        <span class="sub">
                          {{ row.gender }}@if (!row.active) { · inactive }
                        </span>
                      </th>
                      <td data-l="Manager">{{ row.managerName || 'Unassigned' }}</td>
                      <td class="num" data-l="Occupancy">{{ row.occupancyPercent }}%</td>
                      <td class="num" data-l="Attendance">{{ row.attendanceRatePercent }}%</td>
                      <td class="num" data-l="Open requests">{{ row.openRequests }}</td>
                      <td class="num" data-l="Overdue returns">{{ row.overdueReturns }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div style="border-top: 1px solid var(--c-divider)">
              <app-empty-state
                icon="building"
                title="No hostel performance data loaded"
                description="Per-hostel occupancy, attendance, and operational request summaries appear here."
              />
            </div>
          }
        </section>

        <!-- Recent Admin Activity & Announcements -->
        <div class="two-col">
          <section class="card overflow-hidden" aria-labelledby="adm-audit-h">
            <div class="card-pad" style="padding-bottom: 8px">
              <div class="card-head">
                <h2 id="adm-audit-h">Recent administrative activity</h2>
                <a class="btn btn-ghost btn-sm" routerLink="/admin/audit">Audit logs</a>
              </div>
            </div>

            @if (recentAudit().length > 0) {
              <div>
                @for (entry of recentAudit().slice(0, 6); track entry.id) {
                  <div class="queue-item">
                    <div class="flex-1 min-w-0">
                      <div class="font-medium text-[#142F50]">{{ entry.action }}</div>
                      <div class="help">
                        {{ entry.recordRef }} · {{ entry.actorName }} ·
                        {{ notifications.formatRelativeTime(entry.timestamp) }}
                      </div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="card-pad muted m-0">No administrative activity recorded yet.</p>
            }
          </section>

          <section class="card card-pad stack" aria-labelledby="adm-ann-h">
            <div class="card-head">
              <h2 id="adm-ann-h">Announcements</h2>
              <a class="btn btn-ghost btn-sm" routerLink="/admin/announcements">Manage</a>
            </div>

            @if (recentAnnouncements().length > 0) {
              <div>
                @for (ann of recentAnnouncements().slice(0, 4); track ann.id) {
                  <div class="list-row items-start">
                    <div class="min-w-0 flex-1">
                      <div class="font-semibold text-[#142F50]">{{ ann.title }}</div>
                      <div class="help">
                        {{ ann.scope === 'university' ? 'University-wide' : (ann.hostelName || 'Hostel') }}
                        · {{ formatDate(ann.publishAt) }}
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
export class AdminDashboardComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  protected readonly notifications = inject(NotificationService);

  protected readonly crumbs: readonly BreadcrumbItem[] = [{ label: 'Dashboard' }];
  protected readonly todaySubtitle = formatDisplayDate(getTodayPktIso(), { weekday: true });
  protected readonly selectedPeriod = signal(getCurrentPeriodPkt());

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<AdminDashboardOverview | null>(null);

  protected readonly kpis = computed(() => this.overview()?.kpis ?? null);
  protected readonly alerts = computed(() => this.overview()?.alerts ?? []);
  protected readonly billing = computed(() => this.overview()?.billingSummary ?? null);
  protected readonly hostelPerformance = computed(
    () => this.overview()?.hostelPerformance ?? [],
  );
  protected readonly recentAudit = computed(() => this.overview()?.recentAuditEntries ?? []);
  protected readonly recentAnnouncements = computed(
    () => this.overview()?.recentAnnouncements ?? [],
  );

  protected readonly availablePeriods = computed<readonly string[]>(() => {
    const list = this.overview()?.availableBillingPeriods ?? [];
    return list.length > 0 ? list : [this.selectedPeriod()];
  });

  protected readonly selectedPeriodLabel = computed(() =>
    formatMonthLabel(this.selectedPeriod()),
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

  ngOnInit(): void {
    void this.loadDashboard();
  }

  protected async loadDashboard(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.adminApi.getDashboardOverview(this.selectedPeriod());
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

  protected onPeriodChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value;
    if (!val) {
      return;
    }
    this.selectedPeriod.set(val);
    void this.loadDashboard();
  }

  protected formatMonth(period: string): string {
    return formatMonthLabel(period);
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
