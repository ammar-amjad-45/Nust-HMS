import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import {
  STUDENT_REQUEST_TYPE_LABEL,
  StudentDashboardOverview,
  StudentRequestRecord,
} from '../../../core/models/student.models';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { IconName } from '../../../shared/components/app-icon/icon-paths';
import { AttendanceCardComponent } from '../../../shared/components/attendance-card/attendance-card.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { BreadcrumbItem, PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { InitialsPipe } from '../../../shared/pipes/initials.pipe';
import { PkrCurrencyPipe } from '../../../shared/pipes/pkr-currency.pipe';
import {
  formatDisplayDate,
  formatDisplayTimePkt,
  formatMonthLabel,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

interface QuickActionItem {
  readonly route: string;
  readonly icon: IconName;
  readonly label: string;
}

const QUICK_ACTIONS: readonly QuickActionItem[] = [
  { route: '/student/leave', icon: 'door', label: 'Apply for leave' },
  { route: '/student/maintenance', icon: 'wrench', label: 'Report maintenance' },
  { route: '/student/visitors', icon: 'visitor', label: 'Request visitor' },
  { route: '/student/complaints', icon: 'message', label: 'Submit complaint' },
  { route: '/student/mess', icon: 'receipt', label: 'Mess & Billing' },
];

/**
 * Student Portal Dashboard matching the approved prototype (`js/student/pages.js`).
 * Displays identity/hostel summary, tonight's attendance card, Mess & Billing summary,
 * open requests, quick actions, important announcements, and recent activity.
 * Never fabricates operational figures or demonstration student records.
 */
@Component({
  selector: 'app-student-dashboard',
  imports: [
    RouterLink,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    AttendanceCardComponent,
    StatusBadgeComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
    InitialsPipe,
    PkrCurrencyPipe,
  ],
  template: `
    <app-page-header
      [title]="welcomeHeading()"
      [subtitle]="todaySubtitle"
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live student records, attendance status, and invoices are not loaded in Development Preview mode. Sign in once connected to the NUST HMS backend to view operational data."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="3" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load dashboard"
            [message]="error()!"
            (retry)="loadDashboard()"
          />
        </section>
      } @else {
        <!-- Identity & Hostel Summary -->
        <section
          class="card card-pad flex flex-wrap items-center gap-4"
          aria-label="Student identity"
        >
          <span class="avatar avatar-lg">{{ studentDisplayName() | initials }}</span>

          <div class="flex-1 min-w-[200px]">
            <div class="text-[18px] font-semibold text-[#142F50]">
              {{ studentDisplayName() }}
            </div>
            <div class="help">{{ academicSummary() }}</div>
          </div>

          <div class="min-w-[200px]">
            <div class="help">Hostel</div>
            <div class="font-semibold text-[#142F50]">{{ hostelDisplayName() }}</div>
            <div class="help">{{ allocationSummary() }}</div>
          </div>
        </section>

        <!-- Primary 3-card operational grid -->
        <div
          class="hms-grid"
          style="grid-template-columns: repeat(auto-fit, minmax(260px, 1fr))"
        >
          <!-- Tonight's attendance -->
          <app-attendance-card
            headingId="dash-att-h"
            [sessionState]="attendanceSessionState()"
            [windowStartLabel]="attendanceWindowStart()"
            [windowEndLabel]="attendanceWindowEnd()"
            [needsReview]="tonightNeedsReview()"
            reviewIndicatorLabel="Needs Review"
          >
            @if (overview()?.attendance; as att) {
              @if (!att.hostelAssigned) {
                <p class="muted">Attendance starts once you are assigned to a hostel.</p>
              } @else if (att.tonight; as rec) {
                <div class="att-own">
                  <span class="help">Your attendance</span>
                  <app-status-badge [label]="rec.status" />
                  @if (rec.exceptionReason) {
                    <span class="badge badge-sm t-warning">
                      <app-icon name="alert" size="sm" />
                      Exception flagged
                    </span>
                  }
                </div>
                <p class="help">{{ tonightStatusDetail() }}</p>
              } @else {
                <p class="help">
                  Attendance session information will appear here once tonight’s record is available.
                </p>
              }
            } @else {
              <p class="muted">
                No nightly attendance record is currently loaded. Open Attendance to view the
                10:30 PM to 11:30 PM PKT schedule and verification rules.
              </p>
            }

            <ng-container footer>
              <a
                class="btn btn-block"
                [class.btn-primary]="canMarkTonight()"
                [class.btn-secondary]="!canMarkTonight()"
                routerLink="/student/attendance"
              >
                <app-icon name="pin" />
                {{ canMarkTonight() ? 'Mark Attendance' : 'Open Attendance' }}
              </a>
            </ng-container>
          </app-attendance-card>

          <!-- Mess & Billing summary -->
          <section class="card card-pad stack" aria-labelledby="dash-mess-h">
            <div class="card-head">
              <h2 id="dash-mess-h">{{ messCardTitle() }}</h2>
              @if (overview()?.currentInvoice; as inv) {
                <app-status-badge [label]="inv.status" />
              } @else {
                <app-icon name="receipt" />
              }
            </div>

            @if (overview()?.currentInvoice; as inv) {
              <div class="text-[28px] leading-9 font-semibold text-[#142F50] tabular-nums">
                {{ inv.totalPayablePkr | pkr }}
              </div>
              <p class="help">
                Due {{ formatDate(inv.dueOn) }}@if (inv.approvedMessOffDays > 0) {
                  · {{ inv.approvedMessOffDays }} mess-off day{{ inv.approvedMessOffDays === 1 ? '' : 's' }} deducted
                }
              </p>
              <div class="mt-auto pt-2">
                <a class="btn btn-secondary btn-block" routerLink="/student/mess">
                  {{ inv.status === 'Unpaid' || inv.status === 'Overdue' ? 'View and pay' : 'View invoice' }}
                </a>
              </div>
            } @else {
              <p class="muted">
                No current mess invoice is available. Invoices are issued by the backend after room
                allocation.
              </p>
              <div class="mt-auto pt-2">
                <a class="btn btn-secondary btn-block" routerLink="/student/mess">
                  Open Mess &amp; Billing
                </a>
              </div>
            }
          </section>

          <!-- Open requests summary -->
          <section class="card card-pad stack" aria-labelledby="dash-req-h">
            <div class="card-head">
              <h2 id="dash-req-h">Open requests</h2>
              <span class="nav-count" style="margin: 0">{{ openRequests().length }}</span>
            </div>

            @if (openRequests().length > 0) {
              <div>
                @for (req of openRequests().slice(0, 4); track req.id) {
                  <div class="list-row" style="padding: 6px 0">
                    <div class="flex-1 min-w-0">
                      <div class="font-medium text-[#142F50] truncate">{{ requestTypeLabel(req) }}</div>
                      <div class="help truncate">{{ req.summary }}</div>
                    </div>
                    <app-status-badge [label]="req.status" [small]="true" />
                  </div>
                }
              </div>
            } @else {
              <p class="muted">No open requests.</p>
            }

            <div class="mt-auto pt-1">
              <a class="btn btn-ghost btn-sm" routerLink="/student/requests">View all requests</a>
            </div>
          </section>
        </div>

        <!-- Quick actions -->
        <section class="card card-pad stack" aria-labelledby="dash-qa-h">
          <h2 id="dash-qa-h">Quick actions</h2>
          <div class="flex flex-wrap gap-2">
            @for (action of quickActions; track action.route) {
              <a class="btn btn-secondary" [routerLink]="action.route">
                <app-icon [name]="action.icon" />
                {{ action.label }}
              </a>
            }
          </div>
        </section>

        <!-- Important announcements & Recent activity -->
        <div class="two-col">
          <section class="card card-pad stack" aria-labelledby="dash-ann-h">
            <div class="card-head">
              <h2 id="dash-ann-h">Important announcements</h2>
              <a class="btn btn-ghost btn-sm" routerLink="/student/alerts">All announcements</a>
            </div>

            @if (visibleImportantAnnouncements().length > 0) {
              <div>
                @for (ann of visibleImportantAnnouncements(); track ann.id) {
                  <div class="list-row items-start">
                    <span class="hub-icon">
                      <app-icon name="megaphone" />
                    </span>
                    <div class="flex-1 min-w-0">
                      <div class="font-semibold text-[#142F50]">{{ ann.title }}</div>
                      <div class="muted text-[13px]">{{ ann.body }}</div>
                      <div class="help">
                        {{ ann.scope === 'university' ? 'University-wide' : (ann.hostelName || 'Assigned hostel') }}
                        · {{ ann.authorName }} · {{ formatDate(ann.publishedAt) }}
                      </div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="muted">No important announcements.</p>
            }
          </section>

          <section class="card card-pad stack" aria-labelledby="dash-act-h">
            <div class="card-head">
              <h2 id="dash-act-h">Recent activity</h2>
              <a class="btn btn-ghost btn-sm" routerLink="/student/alerts">Notifications</a>
            </div>

            @if (recentActivity().length > 0) {
              <div>
                @for (item of recentActivity(); track item.id) {
                  <div class="list-row" style="padding: 8px 0">
                    <div class="flex-1 min-w-0">
                      <div class="text-[13px] font-medium text-[#142F50]">{{ item.title }}</div>
                      <div class="help">{{ notifications.formatRelativeTime(item.createdAt) }}</div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="muted">No activity yet.</p>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class StudentDashboardComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly auth = inject(AuthService);
  private readonly layout = inject(LayoutService);
  protected readonly notifications = inject(NotificationService);

  protected readonly crumbs: readonly BreadcrumbItem[] = [{ label: 'Dashboard' }];
  protected readonly quickActions = QUICK_ACTIONS;
  protected readonly todaySubtitle = formatDisplayDate(getTodayPktIso(), { weekday: true });

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<StudentDashboardOverview | null>(null);

  protected readonly welcomeHeading = computed(() => {
    const fullName = this.overview()?.profile?.fullName ?? this.auth.currentUser()?.fullName;
    if (!fullName) {
      return 'Student Dashboard';
    }
    const firstName = fullName.trim().split(/\s+/)[0];
    return `Welcome, ${firstName}`;
  });

  protected readonly studentDisplayName = computed(
    () => this.overview()?.profile?.fullName ?? this.auth.currentUser()?.fullName ?? 'Student',
  );

  protected readonly academicSummary = computed(() => {
    const p = this.overview()?.profile;
    if (!p) {
      return 'CMS ID and academic profile will load from the NUST HMS backend.';
    }
    const parts = [
      p.cmsId ? `CMS ${p.cmsId}` : null,
      p.program ?? null,
      p.semester != null ? `Semester ${p.semester}` : null,
      p.school ?? null,
    ].filter((x): x is string => Boolean(x));
    return parts.join(' · ') || 'Profile details pending';
  });

  protected readonly hostelDisplayName = computed(() => {
    const p = this.overview()?.profile;
    if (p?.assignedHostelName) {
      return p.assignedHostelName;
    }
    const authHostel = this.auth.currentUser()?.hostelName;
    if (authHostel) {
      return authHostel;
    }
    return this.previewUnavailable() ? 'Not loaded in preview' : 'Not assigned yet';
  });

  protected readonly allocationSummary = computed(() => {
    const p = this.overview()?.profile;
    if (!p) {
      return 'Hostel, floor, room, and bed allocation details appear once connected.';
    }
    if (p.residencyStatus === 'Cleared') {
      return 'Clearance completed; bed released';
    }
    if (p.floor && p.roomNumber && p.bedLabel) {
      return `Floor ${p.floor} · Room ${p.roomNumber} · Bed ${p.bedLabel}`;
    }
    if (p.assignedHostelId || p.assignedHostelName) {
      return 'Room allocation pending';
    }
    return 'System Admin assigns hostels';
  });

  protected readonly attendanceSessionState = computed(
    () => this.overview()?.attendance?.session.state ?? 'upcoming',
  );

  protected readonly attendanceWindowStart = computed(
    () => this.overview()?.attendance?.session.windowStartLabel ?? '10:30 PM',
  );

  protected readonly attendanceWindowEnd = computed(
    () => this.overview()?.attendance?.session.windowEndLabel ?? '11:30 PM',
  );

  protected readonly tonightNeedsReview = computed(
    () => this.overview()?.attendance?.tonight?.needsReview === true,
  );

  protected readonly canMarkTonight = computed(() => {
    const att = this.overview()?.attendance;
    if (!att || !att.hostelAssigned || !att.session.canSubmitNow) {
      return false;
    }
    const rec = att.tonight;
    if (rec && rec.attemptsUsed >= rec.maxAttemptsPerSubmission) {
      return false;
    }
    const st = rec?.status;
    return !st || st === 'Not Marked';
  });

  protected readonly tonightStatusDetail = computed(() => {
    const att = this.overview()?.attendance;
    const rec = att?.tonight;
    if (!att || !rec) {
      return '';
    }
    if (rec.status === 'Present') {
      const timeStr = rec.verifiedAt ? formatDisplayTimePkt(rec.verifiedAt) : 'tonight';
      const acc = rec.accuracyMeters != null ? `, ${rec.accuracyMeters} m accuracy` : '';
      return `Verified by GPS at ${timeStr}${acc}.`;
    }
    if (rec.status === 'Manually Verified') {
      return `Verified by ${rec.verifiedBy || 'hostel staff'}.`;
    }
    if (rec.status === 'On Leave') {
      return 'On approved leave for tonight.';
    }
    if (rec.status === 'Absent') {
      return 'Recorded as Absent by the hostel attendance system.';
    }
    if (rec.exceptionReason || rec.attemptsUsed >= rec.maxAttemptsPerSubmission) {
      return (
        rec.exceptionMessage ||
        `Location verification flagged for review after ${rec.attemptsUsed} of ${rec.maxAttemptsPerSubmission} attempts. Your status remains Not Marked; contact your Hostel Manager for manual verification.`
      );
    }
    if (att.session.state === 'upcoming') {
      return `Attendance opens at ${att.session.windowStartLabel} PKT.`;
    }
    if (att.session.state === 'inprogress') {
      return `Attendance is open. Mark before ${att.session.windowEndLabel} PKT.`;
    }
    return 'Tonight’s attendance window has closed.';
  });

  protected readonly messCardTitle = computed(() => {
    const inv = this.overview()?.currentInvoice;
    return inv ? `Mess & Billing · ${formatMonthLabel(inv.period)}` : 'Mess & Billing';
  });

  protected readonly openRequests = computed<readonly StudentRequestRecord[]>(
    () => this.overview()?.openRequests ?? [],
  );

  protected readonly visibleImportantAnnouncements = computed(() => {
    const list = this.overview()?.importantAnnouncements ?? [];
    const maxItems = this.layout.isNarrow() ? 2 : 3;
    return list.slice(0, maxItems);
  });

  protected readonly recentActivity = computed(() => this.notifications.items().slice(0, 5));

  ngOnInit(): void {
    void this.loadDashboard();
  }

  protected async loadDashboard(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.studentApi.getDashboardOverview();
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

  protected requestTypeLabel(req: StudentRequestRecord): string {
    return STUDENT_REQUEST_TYPE_LABEL[req.type];
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
