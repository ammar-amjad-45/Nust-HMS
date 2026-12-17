import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  AttendanceAttemptRecord,
  AttendanceExceptionReason,
  AttendanceMapFix,
  StudentAttendanceCalendarDay,
  StudentAttendanceOverview,
  StudentAttendanceStatus,
  StudentHostelGeofence,
  StudentMonthlyAttendanceSummary,
  StudentNightAttendance,
} from '../../../core/models/student.models';
import {
  GPS_ACCURACY_THRESHOLD_METERS,
  GPS_MAX_ATTEMPTS_PER_SUBMISSION,
  GeolocationService,
} from '../../../core/services/geolocation.service';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { AttendanceSessionState } from '../../../shared/components/attendance-card/attendance-card.component';
import { AttendanceLocationMapComponent } from '../../../shared/components/attendance-location-map/attendance-location-map.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { StatusTone } from '../../../shared/components/status-badge/status-map';
import { InitialsPipe } from '../../../shared/pipes/initials.pipe';
import {
  daysInMonthPeriod,
  firstDayOfWeekInPeriod,
  formatDisplayDate,
  formatDisplayTimePkt,
  formatMonthLabel,
  getCurrentPeriodPkt,
  getTodayPktIso,
  shiftMonthPeriod,
} from '../../../shared/utilities/date-format.util';

interface CalendarCell {
  readonly empty: boolean;
  readonly dayNumber?: number;
  readonly isoDate?: string;
  readonly isToday?: boolean;
  readonly record?: StudentAttendanceCalendarDay | null;
}

const EXCEPTION_REASON_LABELS: Readonly<Record<AttendanceExceptionReason, string>> = {
  GPS_ACCURACY_TOO_LOW: 'GPS accuracy above 50 m threshold',
  OUTSIDE_HOSTEL_BOUNDARY: 'Outside hostel boundary',
  GPS_TIMEOUT: 'GPS location timeout',
  PERMISSION_DENIED: 'Location permission denied',
  MAX_ATTEMPTS_EXCEEDED: '3 GPS submission attempts exhausted',
  OTHER: 'Location verification exception',
};

/**
 * Five finalized attendance status colors.
 * `Exception` is NOT an attendance status; GPS failures and other attendance problems are
 * represented through separate exception reason flags and the `Needs Review` indicator.
 * `Not Expected` is omitted as it is not a finalized attendance status.
 */
export const ATTENDANCE_STATUS_DOT_COLOR: Readonly<Record<StudentAttendanceStatus, string>> = {
  Present: 'var(--ok-fg)',
  'Manually Verified': '#3BA272',
  'On Leave': 'var(--info-fg)',
  Absent: 'var(--err-fg)',
  'Not Marked': '#98A2B3',
};

/**
 * Student Attendance module (`/student/attendance`).
 *
 * Finalized policy rules implemented:
 * - Attendance window: 10:30 PM to 11:30 PM PKT.
 * - GPS requested ONLY on demand when the student presses "Mark Attendance" (no background tracking).
 * - Up to 3 GPS attempts per attendance submission; 50 m accuracy threshold.
 * - GPS failure never automatically marks a student Present or Absent.
 * - Attendance status and review/exception indicators remain strictly separate:
 *   `Needs Review` is an indicator (never a session or attendance status), and GPS failures/mismatches
 *   carry identifiable `exceptionReason` flags while the attendance status stays one of the 5 finalized values.
 * - Five finalized attendance statuses only: Present, Manually Verified, On Leave,
 *   Absent (backend-authoritative only), Not Marked. `Exception` and `Not Expected` are NOT statuses.
 * - Zero prototype GPS simulators or fabricated attendance records.
 */
@Component({
  selector: 'app-student-attendance',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    StatusBadgeComponent,
    DataTableComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
    InitialsPipe,
    AttendanceLocationMapComponent,
  ],
  template: `
    <app-page-header
      title="Attendance"
      subtitle="Mark your nightly attendance from inside your hostel."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live attendance status, monthly records, and GPS submission are unavailable in Development Preview mode. No real location is requested and no fabricated attendance records are shown."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="3" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load attendance"
            [message]="error()!"
            (retry)="loadAll()"
          />
        </section>
      } @else {
        <div class="two-col">
          <!-- Main column -->
          <div class="stack" style="gap: 20px">
            <!-- Tonight's Attendance Submission Card -->
            <section class="card card-pad stack" aria-labelledby="att-tonight-h">
              <div class="card-head">
                <div>
                  <h2 id="att-tonight-h">Tonight · {{ todayDisplay }}</h2>
                  <p class="help">
                    Session {{ sessionWindowLabel() }} · accuracy needed
                    {{ accuracyThresholdMeters() }} m or better · up to
                    {{ maxAttemptsPerSubmission() }} GPS attempts per submission
                  </p>
                </div>

                <!-- Session status badge & separate Needs Review indicator -->
                <div class="flex flex-wrap items-center gap-1.5">
                  <app-status-badge
                    [label]="sessionBadgeLabel()"
                    [tone]="sessionBadgeTone()"
                    [icon]="sessionBadgeIcon()"
                    tooltip="Attendance session status (PKT)"
                  />
                  @if (tonightRecord()?.needsReview) {
                    <app-status-badge
                      label="Needs Review"
                      tone="warning"
                      icon="alert"
                      tooltip="Review indicator: separate from attendance session status"
                    />
                  }
                </div>
              </div>

              @if (tonightRecord(); as rec) {
                <div class="att-own">
                  <span class="help">Your attendance status</span>
                  <app-status-badge [label]="rec.status" />
                  @if (rec.exceptionReason) {
                    <span class="badge badge-sm t-warning">
                      <app-icon name="alert" size="sm" />
                      {{ formatExceptionReason(rec.exceptionReason) }}
                    </span>
                  }
                </div>
              }

              @if (tonightBanner(); as banner) {
                <app-alert-box
                  [tone]="banner.tone"
                  [title]="banner.title"
                  [message]="banner.message"
                />
              }

              @if (gpsFeedback(); as fb) {
                <app-alert-box
                  [tone]="fb.tone"
                  [title]="fb.title"
                  [message]="fb.message"
                />
              }

              <!-- On-demand GPS submission bar -->
              <div class="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  class="btn btn-primary btn-lg"
                  [disabled]="markButtonDisabled()"
                  (click)="onMarkAttendance()"
                >
                  @if (geolocation.locating() || submittingGps()) {
                    <span class="spinner" aria-hidden="true"></span>
                    Checking location…
                  } @else {
                    <app-icon name="pin" />
                    Mark Attendance
                  }
                </button>
                <span class="help">
                  Attempts used for this submission: {{ attemptsUsed() }} of
                  {{ maxAttemptsPerSubmission() }}
                </span>
              </div>

              <p class="help">
                <app-icon name="info" size="sm" />
                Location is requested only when you press Mark Attendance. There is no background
                location tracking.
              </p>

              @if (combinedAttempts().length > 0) {
                <div class="stack" style="gap: 4px">
                  <h3>Submission attempts</h3>
                  <div>
                    @for (att of combinedAttempts(); track att.attemptNumber + '-' + att.timestamp) {
                      <div class="list-row" style="padding: 6px 0">
                        <span class="help mono">{{ att.attemptNumber }}</span>
                        <div class="flex-1 min-w-0">
                          <div class="font-medium text-[#142F50]">{{ att.resultLabel }}</div>
                          <div class="help">
                            {{ formatTime(att.timestamp) }}@if (att.accuracyMeters != null) {
                              · accuracy {{ att.accuracyMeters }} m
                            }@if (att.exceptionReason) {
                              · {{ formatExceptionReason(att.exceptionReason) }}
                            }@if (!att.countedTowardsLimit) {
                              · not counted towards submission limit
                            }
                          </div>
                        </div>
                        <app-status-badge
                          [label]="att.verified ? 'Verified' : 'Failed'"
                          [small]="true"
                        />
                      </div>
                    }
                  </div>
                </div>
              }
            </section>

            <!-- Monthly Attendance Calendar -->
            <section class="card card-pad stack" aria-labelledby="att-cal-h">
              <div class="card-head">
                <div>
                  <h2 id="att-cal-h">{{ currentMonthLabel() }}</h2>
                  @if (calendarLoading()) {
                    <span class="help">Loading month records…</span>
                  } @else if ((monthlySummary()?.derivedUnrecordedPastDays ?? 0) > 0) {
                    <span class="help">
                      Includes {{ monthlySummary()!.derivedUnrecordedPastDays }} backend-derived
                      unrecorded past day(s) in total absences.
                    </span>
                  }
                </div>
                <div class="flex gap-1">
                  <button
                    type="button"
                    class="btn btn-secondary btn-icon btn-sm"
                    aria-label="Previous month"
                    (click)="changeMonth(-1)"
                  >
                    <app-icon name="chevl" />
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-icon btn-sm"
                    aria-label="Next month"
                    [disabled]="isCurrentMonth()"
                    (click)="changeMonth(1)"
                  >
                    <app-icon name="chevr" />
                  </button>
                </div>
              </div>

              <div
                class="cal"
                role="grid"
                [attr.aria-label]="'Attendance calendar for ' + currentMonthLabel()"
              >
                @for (dow of weekdays; track dow) {
                  <div class="dow">{{ dow }}</div>
                }
                @for (cell of calendarCells(); track $index) {
                  @if (cell.empty) {
                    <div></div>
                  } @else {
                    <div
                      class="day"
                      [class.today]="cell.isToday"
                      [attr.title]="calendarCellTitle(cell)"
                    >
                      <span>{{ cell.dayNumber }}</span>
                      @if (cell.record; as dayRec) {
                        <span class="inline-flex items-center gap-1">
                          <span
                            class="mk"
                            [style.background]="dotColorFor(dayRec.status)"
                          ></span>
                          @if (dayRec.exceptionReason || dayRec.needsReview) {
                            <span
                              class="mk"
                              style="background: transparent; border: 2px solid var(--warn-fg)"
                              aria-hidden="true"
                            ></span>
                          }
                        </span>
                      } @else {
                        <span class="mk"></span>
                      }
                      <span class="sr-only">{{ calendarCellTitle(cell) }}</span>
                    </div>
                  }
                }
              </div>

              <!-- Legend strictly covering the 5 finalized attendance statuses + separate review/exception indicator -->
              <div class="legend" aria-label="Attendance status legend">
                <span><i [style.background]="dotColors['Present']"></i>Present</span>
                <span>
                  <i [style.background]="dotColors['Manually Verified']"></i>Manually Verified
                </span>
                <span><i [style.background]="dotColors['On Leave']"></i>On Leave</span>
                <span>
                  <i [style.background]="dotColors['Absent']"></i>Absent (authoritative)
                </span>
                <span><i [style.background]="dotColors['Not Marked']"></i>Not Marked</span>
                <span>
                  <i style="background: transparent; border: 2px solid var(--warn-fg)"></i>
                  Flagged for review (indicator)
                </span>
              </div>

              <!-- Monthly Summary Metrics -->
              <div
                class="hms-grid"
                style="grid-template-columns: repeat(auto-fit, minmax(120px, 1fr))"
              >
                @for (stat of monthlyStats(); track stat.label) {
                  <div class="card stat" style="box-shadow: none; padding: 12px">
                    <span class="k">{{ stat.label }}</span>
                    <span class="v" style="font-size: 22px; line-height: 28px">
                      {{ stat.value }}
                    </span>
                  </div>
                }
              </div>
            </section>

            <!-- Recent Attendance Records Table -->
            <section class="stack" style="gap: 8px" aria-labelledby="att-recent-h">
              <h2 id="att-recent-h">Recent records</h2>
              <app-data-table
                [rows]="recentRecords()"
                [columns]="recentColumns"
                [searchable]="false"
                [compact]="true"
                ariaLabel="Recent attendance records"
                noun="records"
                emptyIcon="calcheck"
                emptyTitle="No recent attendance records"
                emptyDescription="Recorded nightly attendance entries will appear here once loaded from the backend."
              >
                <ng-template #cell let-row let-col="column">
                  @switch (col.key) {
                    @case ('night') {
                      <span>{{ formatDateWeekday(row.date) }}</span>
                    }
                    @case ('status') {
                      <app-status-badge [label]="row.status" [small]="true" />
                    }
                    @case ('review') {
                      @if (row.needsReview) {
                        <app-status-badge
                          label="Needs Review"
                          tone="warning"
                          icon="alert"
                          [small]="true"
                        />
                      } @else {
                        <span class="help">—</span>
                      }
                    }
                    @case ('method') {
                      <span>{{ row.method || '—' }}</span>
                    }
                    @case ('details') {
                      <span>{{ recordDetails(row) }}</span>
                    }
                  }
                </ng-template>
              </app-data-table>
            </section>
          </div>

          <!-- Aside Column -->
          <aside class="stack" style="gap: 20px">
            <app-attendance-location-map
              [previewMode]="previewUnavailable()"
              [accuracyThresholdMeters]="accuracyThresholdMeters()"
              [geofence]="hostelGeofence()"
              [externalFix]="lastGpsFix()"
              [externalPermissionBlocked]="externalPermissionBlocked()"
            />

            <section class="card card-pad stack" aria-labelledby="att-gps-help-h">
              <h2 id="att-gps-help-h">If GPS fails</h2>
              <ol
                class="m-0 pl-5 flex flex-col gap-1.5 text-[13px] leading-5"
              >
                <li>Turn on device location services and allow location access for NUST HMS.</li>
                <li>Move near a window or into a corridor and try again.</li>
                <li>Wait for accuracy of {{ accuracyThresholdMeters() }} m or better.</li>
                <li>
                  After {{ maxAttemptsPerSubmission() }} unsuccessful attempts for a submission, go
                  to the hostel office for manual verification.
                </li>
              </ol>
              <p class="help">
                A GPS failure never marks you Present or Absent automatically. Failed verification
                attempts are recorded with an exception reason and flagged for manual review while
                your attendance status remains Not Marked.
              </p>
            </section>

            <section class="card card-pad stack" aria-labelledby="att-mgr-h">
              <h2 id="att-mgr-h">Hostel Manager</h2>
              @if (overview()?.hostelManagerName; as mgrName) {
                <div class="flex items-center gap-2.5">
                  <span class="avatar">{{ mgrName | initials }}</span>
                  <div class="min-w-0">
                    <div class="font-semibold text-[#142F50]">{{ mgrName }}</div>
                    <div class="help">
                      {{ overview()?.hostelName || 'Assigned hostel' }} · hostel office
                    </div>
                  </div>
                </div>
                <p class="help">
                  Personal phone numbers are not shown. Visit the hostel office during the
                  attendance window if manual verification is required.
                </p>
              } @else {
                <p class="muted">
                  Your assigned Hostel Manager appears here after hostel assignment is loaded.
                </p>
              }
            </section>
          </aside>
        </div>
      }
    </div>
  `,
})
export class StudentAttendanceComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  protected readonly geolocation = inject(GeolocationService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/attendance');
  protected readonly weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
  protected readonly dotColors = ATTENDANCE_STATUS_DOT_COLOR;
  protected readonly todayIso = getTodayPktIso();
  protected readonly todayDisplay = formatDisplayDate(this.todayIso, { weekday: true });
  private readonly currentPeriodIso = getCurrentPeriodPkt();

  protected readonly loading = signal(false);
  protected readonly calendarLoading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly submittingGps = signal(false);

  protected readonly overview = signal<StudentAttendanceOverview | null>(null);
  protected readonly hostelGeofence = signal<StudentHostelGeofence | null>(null);
  protected readonly lastGpsFix = signal<AttendanceMapFix | null>(null);
  protected readonly externalPermissionBlocked = signal(false);
  protected readonly selectedPeriod = signal<string>(this.currentPeriodIso);
  protected readonly monthlySummary = signal<StudentMonthlyAttendanceSummary | null>(null);
  protected readonly localAttempts = signal<readonly AttendanceAttemptRecord[]>([]);
  protected readonly gpsFeedback = signal<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    message: string;
  } | null>(null);

  protected readonly recentColumns: readonly TableColumn<StudentNightAttendance>[] = [
    { key: 'night', label: 'Night', main: true, value: (r) => formatDisplayDate(r.date) },
    { key: 'status', label: 'Status', value: (r) => r.status },
    {
      key: 'review',
      label: 'Review flag',
      value: (r) => (r.needsReview ? 'Needs Review' : 'None'),
    },
    { key: 'method', label: 'Method', value: (r) => r.method || '' },
    { key: 'details', label: 'Details / Exception', value: (r) => this.recordDetails(r) },
  ];

  protected readonly tonightRecord = computed(() => this.overview()?.tonight ?? null);

  protected readonly sessionState = computed<AttendanceSessionState>(
    () => this.overview()?.session.state ?? 'upcoming',
  );

  protected readonly windowStartLabel = computed(
    () => this.overview()?.session.windowStartLabel ?? '10:30 PM',
  );

  protected readonly windowEndLabel = computed(
    () => this.overview()?.session.windowEndLabel ?? '11:30 PM',
  );

  protected readonly sessionWindowLabel = computed(
    () => `${this.windowStartLabel()} to ${this.windowEndLabel()} PKT`,
  );

  protected readonly accuracyThresholdMeters = computed(
    () => this.overview()?.session.accuracyThresholdMeters ?? GPS_ACCURACY_THRESHOLD_METERS,
  );

  protected readonly maxAttemptsPerSubmission = computed(
    () =>
      this.tonightRecord()?.maxAttemptsPerSubmission ??
      this.overview()?.session.maxAttemptsPerSubmission ??
      GPS_MAX_ATTEMPTS_PER_SUBMISSION,
  );

  protected readonly attemptsUsed = computed(() =>
    Math.max(
      this.tonightRecord()?.attemptsUsed ?? 0,
      this.geolocation.submissionAttemptsUsed(),
    ),
  );

  protected readonly combinedAttempts = computed<readonly AttendanceAttemptRecord[]>(() => {
    const serverAttempts = this.tonightRecord()?.attempts ?? [];
    if (serverAttempts.length > 0) {
      return serverAttempts;
    }
    return this.localAttempts();
  });

  protected readonly sessionBadgeLabel = computed(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return `In Progress · Closes at ${this.windowEndLabel()}`;
      case 'completed':
        return `Completed · Closed at ${this.windowEndLabel()}`;
      default:
        return `Upcoming · Opens at ${this.windowStartLabel()}`;
    }
  });

  protected readonly sessionBadgeTone = computed<StatusTone>(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return 'success';
      case 'completed':
        return 'neutral';
      default:
        return 'warning';
    }
  });

  protected readonly sessionBadgeIcon = computed(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return 'activity' as const;
      case 'completed':
        return 'check' as const;
      default:
        return 'clock' as const;
    }
  });

  protected readonly tonightBanner = computed<{
    tone: 'success' | 'warning' | 'danger' | 'info';
    title: string;
    message: string;
  } | null>(() => {
    const ov = this.overview();
    if (!ov) {
      return null;
    }
    if (!ov.hostelAssigned) {
      return {
        tone: 'info',
        title: 'Not assigned to a hostel',
        message: 'Attendance starts once System Admin assigns you to a hostel.',
      };
    }
    const rec = ov.tonight;
    if (rec?.status === 'Present') {
      const timeStr = rec.verifiedAt ? formatDisplayTimePkt(rec.verifiedAt) : 'tonight';
      const acc = rec.accuracyMeters != null ? ` with ${rec.accuracyMeters} m accuracy` : '';
      return {
        tone: 'success',
        title: 'Attendance verified',
        message: `Verified by GPS at ${timeStr}${acc}.`,
      };
    }
    if (rec?.status === 'Manually Verified') {
      return {
        tone: 'success',
        title: 'Manually Verified',
        message: `Verified by ${rec.verifiedBy || 'hostel staff'}.${rec.manualReason ? ` Reason: ${rec.manualReason}` : ''}`,
      };
    }
    if (rec?.status === 'On Leave') {
      return {
        tone: 'info',
        title: 'On approved leave',
        message: 'Your record is marked On Leave for tonight.',
      };
    }
    if (rec?.status === 'Absent') {
      return {
        tone: 'danger',
        title: 'Marked Absent',
        message:
          'An authoritative Absent record has been logged for tonight. Contact your Hostel Manager if you believe this is an error.',
      };
    }
    if (rec && (rec.exceptionReason || rec.attemptsUsed >= rec.maxAttemptsPerSubmission)) {
      return {
        tone: 'warning',
        title: 'Location verification flagged for review',
        message:
          rec.exceptionMessage ||
          `GPS verification could not be completed (${rec.attemptsUsed} of ${rec.maxAttemptsPerSubmission} attempts used). Your attendance status remains Not Marked (not Absent); visit ${ov.hostelManagerName || 'your Hostel Manager'} for manual verification.`,
      };
    }
    if (ov.session.state === 'upcoming') {
      return {
        tone: 'warning',
        title: 'You cannot mark attendance yet',
        message: `Tonight’s attendance window runs from ${this.sessionWindowLabel()}.`,
      };
    }
    if (ov.session.state === 'completed') {
      return {
        tone: 'warning',
        title: 'Tonight’s session has closed',
        message:
          'If you could not mark attendance during the window, contact your Hostel Manager.',
      };
    }
    return null;
  });

  protected readonly markButtonDisabled = computed(() => {
    if (this.geolocation.locating() || this.submittingGps()) {
      return true;
    }
    // Allow clicking in Development Preview so user sees the explicit unavailable state notice
    if (this.previewUnavailable()) {
      return false;
    }
    const ov = this.overview();
    if (!ov || !ov.hostelAssigned || !ov.session.canSubmitNow) {
      return true;
    }
    const status = ov.tonight?.status;
    if (status && ['Present', 'Manually Verified', 'On Leave', 'Absent'].includes(status)) {
      return true;
    }
    return this.attemptsUsed() >= this.maxAttemptsPerSubmission();
  });

  protected readonly currentMonthLabel = computed(() => formatMonthLabel(this.selectedPeriod()));
  protected readonly isCurrentMonth = computed(
    () => this.selectedPeriod() >= this.currentPeriodIso,
  );

  protected readonly calendarCells = computed<readonly CalendarCell[]>(() => {
    const period = this.selectedPeriod();
    const firstDow = firstDayOfWeekInPeriod(period);
    const totalDays = daysInMonthPeriod(period);
    const byDate = new Map<string, StudentAttendanceCalendarDay>();
    for (const day of this.monthlySummary()?.days ?? []) {
      byDate.set(day.date, day);
    }

    const cells: CalendarCell[] = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push({ empty: true });
    }
    for (let d = 1; d <= totalDays; d++) {
      const isoDate = `${period}-${String(d).padStart(2, '0')}`;
      cells.push({
        empty: false,
        dayNumber: d,
        isoDate,
        isToday: isoDate === this.todayIso,
        record: byDate.get(isoDate) ?? null,
      });
    }
    return cells;
  });

  protected readonly monthlyStats = computed(() => {
    const summary = this.monthlySummary();
    const formatNum = (n: number | undefined): string => (summary ? String(n ?? 0) : '—');
    return [
      { label: 'Present', value: formatNum(summary?.presentCount) },
      { label: 'Manually verified', value: formatNum(summary?.manuallyVerifiedCount) },
      { label: 'On leave', value: formatNum(summary?.onLeaveCount) },
      { label: 'Absent', value: formatNum(summary?.absentCount) },
      { label: 'Not marked', value: formatNum(summary?.notMarkedCount) },
    ];
  });

  protected readonly recentRecords = computed(() => this.overview()?.recentRecords ?? []);

  ngOnInit(): void {
    void this.loadAll();
  }

  protected async loadAll(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    this.gpsFeedback.set(null);

    const [ovRes, calRes, geofenceRes] = await Promise.all([
      this.studentApi.getAttendanceOverview(),
      this.studentApi.getAttendanceCalendar(this.selectedPeriod()),
      this.studentApi.getAssignedHostelGeofence(),
    ]);

    this.loading.set(false);

    if (ovRes.isPreviewUnavailable || calRes.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.overview.set(null);
      this.hostelGeofence.set(null);
      this.monthlySummary.set(null);
      return;
    }

    if (!ovRes.ok) {
      this.error.set(ovRes.error);
      return;
    }

    this.overview.set(ovRes.data);
    this.hostelGeofence.set(geofenceRes.ok ? geofenceRes.data : null);
    this.geolocation.syncAttemptsUsed(ovRes.data?.tonight?.attemptsUsed ?? 0);
    this.monthlySummary.set(calRes.ok ? calRes.data : null);
  }

  protected async changeMonth(delta: number): Promise<void> {
    const next = shiftMonthPeriod(this.selectedPeriod(), delta);
    if (next > this.currentPeriodIso) {
      return;
    }
    this.selectedPeriod.set(next);

    if (this.previewUnavailable()) {
      this.monthlySummary.set(null);
      return;
    }

    this.calendarLoading.set(true);
    const res = await this.studentApi.getAttendanceCalendar(next);
    this.calendarLoading.set(false);
    this.monthlySummary.set(res.ok ? res.data : null);
  }

  protected async onMarkAttendance(): Promise<void> {
    this.gpsFeedback.set(null);
    this.externalPermissionBlocked.set(false);

    const capture = await this.geolocation.captureForAttendanceSubmission({
      accuracyThresholdMeters: this.accuracyThresholdMeters(),
      maxAttemptsPerSubmission: this.maxAttemptsPerSubmission(),
    });

    if (capture.failureCode === 'DEV_PREVIEW_BLOCKED') {
      this.gpsFeedback.set({
        tone: 'warning',
        title: 'Unavailable in Development Preview',
        message: capture.message,
      });
      return;
    }

    if (
      capture.latitude != null &&
      capture.longitude != null &&
      capture.accuracyMeters != null
    ) {
      this.lastGpsFix.set({
        latitude: capture.latitude,
        longitude: capture.longitude,
        accuracyMeters: capture.accuracyMeters,
        capturedAt: capture.capturedAt,
      });
    } else if (capture.failureCode === 'PERMISSION_DENIED') {
      this.externalPermissionBlocked.set(true);
    }

    if (!capture.ok || capture.latitude == null || capture.longitude == null || capture.accuracyMeters == null) {
      const attemptEntry: AttendanceAttemptRecord = {
        attemptNumber: Math.max(1, capture.attemptNumber),
        timestamp: capture.capturedAt,
        verified: false,
        resultLabel:
          capture.failureCode && capture.failureCode in EXCEPTION_REASON_LABELS
            ? EXCEPTION_REASON_LABELS[capture.failureCode as AttendanceExceptionReason]
            : 'Location capture failed',
        accuracyMeters: capture.accuracyMeters ?? null,
        exceptionReason:
          capture.failureCode && capture.failureCode in EXCEPTION_REASON_LABELS
            ? (capture.failureCode as AttendanceExceptionReason)
            : 'OTHER',
        countedTowardsLimit: capture.countedTowardsLimit,
      };
      this.localAttempts.update((list) => [...list, attemptEntry]);

      const exhausted = capture.attemptNumber >= capture.maxAttemptsPerSubmission;
      this.gpsFeedback.set({
        tone: exhausted ? 'danger' : 'warning',
        title: exhausted ? 'Manual verification required' : 'Location not verified',
        message: capture.message,
      });
      return;
    }

    this.submittingGps.set(true);
    const submitRes = await this.studentApi.submitAttendanceGps({
      latitude: capture.latitude,
      longitude: capture.longitude,
      accuracyMeters: capture.accuracyMeters,
      capturedAt: capture.capturedAt,
      attemptNumber: capture.attemptNumber,
    });
    this.submittingGps.set(false);

    if (submitRes.isPreviewUnavailable) {
      this.gpsFeedback.set({
        tone: 'warning',
        title: 'Unavailable in Development Preview',
        message: submitRes.error || 'Backend operations are unavailable in Development Preview mode.',
      });
      return;
    }

    if (!submitRes.ok) {
      this.gpsFeedback.set({
        tone: 'danger',
        title: 'Attendance submission failed',
        message: submitRes.error || 'Unable to verify attendance with the server.',
      });
      return;
    }

    if (submitRes.data) {
      const updatedTonight = submitRes.data;
      this.overview.update((cur) => (cur ? { ...cur, tonight: updatedTonight } : cur));
      this.geolocation.syncAttemptsUsed(updatedTonight.attemptsUsed);
      if (updatedTonight.status === 'Present') {
        this.toast.show('Nightly attendance verified.', 'success', 'Attendance recorded');
      }
    }
  }

  protected dotColorFor(status: StudentAttendanceStatus): string {
    return ATTENDANCE_STATUS_DOT_COLOR[status];
  }

  protected calendarCellTitle(cell: CalendarCell): string {
    if (!cell.isoDate) {
      return '';
    }
    if (!cell.record) {
      return `${formatDisplayDate(cell.isoDate)}: No record`;
    }
    const parts = [formatDisplayDate(cell.isoDate), cell.record.status];
    if (cell.record.exceptionReason) {
      parts.push(this.formatExceptionReason(cell.record.exceptionReason));
    }
    if (cell.record.needsReview) {
      parts.push('Needs Review');
    }
    return parts.join(' · ');
  }

  protected formatExceptionReason(reason: AttendanceExceptionReason): string {
    return EXCEPTION_REASON_LABELS[reason];
  }

  protected formatDateWeekday(iso: string): string {
    return formatDisplayDate(iso, { weekday: true });
  }

  protected formatTime(iso: string): string {
    return formatDisplayTimePkt(iso);
  }

  protected recordDetails(row: StudentNightAttendance): string {
    if (row.method === 'GPS' && row.verifiedAt) {
      const acc = row.accuracyMeters != null ? `, ${row.accuracyMeters} m` : '';
      return `${formatDisplayTimePkt(row.verifiedAt)}${acc}`;
    }
    if (row.exceptionReason) {
      return row.exceptionMessage || this.formatExceptionReason(row.exceptionReason);
    }
    return row.manualReason || '—';
  }
}
