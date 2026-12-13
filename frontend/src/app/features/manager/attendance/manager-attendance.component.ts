import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ManagerAttendanceRow,
  ManagerNightAttendanceOverview,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  AttendanceExceptionReason,
  StudentAttendanceStatus,
} from '../../../core/models/student.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { AttendanceSessionState } from '../../../shared/components/attendance-card/attendance-card.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { StatusTone } from '../../../shared/components/status-badge/status-map';
import {
  formatDisplayDate,
  formatDisplayTimePkt,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

const FINALIZED_ATTENDANCE_STATUSES: readonly StudentAttendanceStatus[] = [
  'Present',
  'Manually Verified',
  'On Leave',
  'Absent',
  'Not Marked',
];

const EXCEPTION_LABELS: Readonly<Record<AttendanceExceptionReason, string>> = {
  GPS_ACCURACY_TOO_LOW: 'GPS accuracy above 50 m',
  OUTSIDE_HOSTEL_BOUNDARY: 'Outside hostel boundary',
  GPS_TIMEOUT: 'GPS location timeout',
  PERMISSION_DENIED: 'Location permission denied',
  MAX_ATTEMPTS_EXCEEDED: '3 GPS attempts exhausted',
  OTHER: 'Location verification exception',
};

/**
 * Manager Attendance Management module (`/manager/attendance`).
 *
 * Finalized policy compliance:
 * - Strictly 5 finalized attendance statuses (`Present`, `Manually Verified`, `On Leave`,
 *   `Absent`, `Not Marked`); `Exception` and `Not Expected` are NOT attendance statuses.
 * - `Needs Review` and `exceptionReason` are tracked and filtered as separate indicators.
 * - Manual verification requires a mandatory reason + in-person confirmation checkbox,
 *   does NOT require GPS verification, and records an audit trail on the backend.
 */
@Component({
  selector: 'app-manager-attendance',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    SegmentedControlComponent,
    StatusBadgeComponent,
    DataTableComponent,
    ModalDialogComponent,
    FormFieldComponent,
  ],
  template: `
    <app-page-header
      title="Attendance Management"
      subtitle="Review nightly attendance, flagged verification exceptions, and perform audited manual verification."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    >
      <ng-container actions>
        <button type="button" class="btn btn-secondary btn-sm" (click)="copyNightCsv()">
          <app-icon name="copy" size="sm" />
          Copy night report (CSV)
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live nightly attendance records and manual verification submissions are not available in Development Preview mode."
        />
      }

      <!-- Date & Queue View Controls -->
      <div class="flex flex-wrap items-end gap-3">
        <div class="field">
          <label class="label" for="mgr-att-date">Night</label>
          <input
            id="mgr-att-date"
            type="date"
            class="control w-auto"
            [value]="selectedDate()"
            [max]="todayIso"
            (change)="onDateChange($event)"
          />
        </div>

        <app-segmented-control
          ariaLabel="Attendance view"
          [options]="viewOptions()"
          [value]="viewMode()"
          (valueChange)="onViewModeChange($event)"
        />
      </div>

      <!-- Session Status & Separate Needs Review Indicator -->
      <div class="session-row">
        <div class="att-badges">
          <app-status-badge
            [label]="sessionBadgeLabel()"
            [tone]="sessionBadgeTone()"
            [icon]="sessionBadgeIcon()"
            tooltip="Attendance session status (PKT)"
          />
          @if (needsReviewCount() > 0) {
            <app-status-badge
              [label]="'Needs Review · ' + needsReviewCount()"
              tone="warning"
              icon="alert"
              tooltip="Separate review indicator for flagged verification issues"
            />
          }
        </div>
        <span class="help">
          {{ selectedDateDisplay() }} · session {{ sessionWindowLabel() }}
        </span>
      </div>

      <!-- 5 Finalized Status Summary Cards + Separate Review Indicator Count -->
      <div class="hms-grid" style="grid-template-columns: repeat(auto-fit, minmax(145px, 1fr))">
        @for (card of summaryCards(); track card.label) {
          <div class="card stat">
            <span class="k">{{ card.label }}</span>
            <span class="v">{{ card.value }}</span>
            @if (card.caption) {
              <span class="help">{{ card.caption }}</span>
            }
          </div>
        }
      </div>

      <!-- Attendance Table -->
      <app-data-table
        [rows]="visibleRows()"
        [columns]="columns"
        [filters]="filters"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search student by name or CMS ID"
        ariaLabel="Hostel attendance records"
        noun="students"
        emptyIcon="calcheck"
        [emptyTitle]="viewMode() === 'review' ? 'No flagged records for this night' : 'No attendance records loaded'"
        emptyDescription="Nightly attendance records for your assigned hostel appear here once loaded from the backend."
        (retry)="loadAttendance()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('student') {
              <span class="font-medium text-[#142F50]">{{ row.fullName }}</span>
              <span class="sub mono">
                CMS {{ row.cmsId }} · {{ row.roomNumber ? 'Room ' + row.roomNumber : 'Room pending' }}
              </span>
            }
            @case ('status') {
              <app-status-badge [label]="row.status" [small]="true" />
            }
            @case ('review') {
              <div class="flex flex-wrap items-center gap-1">
                @if (row.needsReview) {
                  <app-status-badge
                    label="Needs Review"
                    tone="warning"
                    icon="alert"
                    [small]="true"
                  />
                }
                @if (row.exceptionReason) {
                  <span class="help">{{ formatExceptionReason(row.exceptionReason) }}</span>
                } @else if (!row.needsReview) {
                  <span class="help">—</span>
                }
              </div>
            }
            @case ('details') {
              <span>{{ verificationDetails(row) }}</span>
            }
            @case ('action') {
              @if (canManuallyVerify(row)) {
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  (click)="openManualVerify(row)"
                >
                  Verify manually
                </button>
              } @else {
                <span class="help">—</span>
              }
            }
          }
        </ng-template>
      </app-data-table>
    </div>

    <!-- Manual Attendance Verification Modal (No GPS required; Mandatory Reason + In-Person Confirmation) -->
    <app-modal-dialog
      [visible]="verifyTarget() !== null"
      [title]="verifyTarget() ? 'Manually verify ' + verifyTarget()!.fullName : 'Manual verification'"
      subtitle="GPS verification is not required for manual verification."
      [wide]="true"
      (closed)="closeManualVerify()"
    >
      @if (verifyTarget(); as row) {
        <div class="stack" style="gap: 6px">
          <p class="m-0 text-[14px]">
            {{ selectedDateDisplay() }} · CMS <span class="mono">{{ row.cmsId }}</span> · current
            status: <strong>{{ row.status }}</strong>
          </p>
          @if (row.exceptionReason) {
            <p class="help m-0">
              Exception flag: {{ formatExceptionReason(row.exceptionReason) }}@if (row.exceptionMessage) {
                — {{ row.exceptionMessage }}
              }
            </p>
          }
          @if (row.attempts.length > 0) {
            <p class="help m-0">
              Logged GPS attempts:
              @for (att of row.attempts; track att.attemptNumber; let last = $last) {
                {{ att.resultLabel }}@if (att.accuracyMeters != null) { ({{ att.accuracyMeters }} m) }@if (!last) {; }
              }
            </p>
          }
        </div>

        <form
          id="manualVerifyForm"
          class="stack"
          style="gap: 14px"
          [formGroup]="verifyForm"
          (ngSubmit)="submitManualVerify()"
        >
          @if (verifyError()) {
            <app-alert-box
              [tone]="verifyIsPreview() ? 'warning' : 'danger'"
              [title]="verifyIsPreview() ? 'Action unavailable in Development Preview' : 'Verification failed'"
              [message]="verifyError()!"
            />
          }

          <app-form-field
            label="Reason for manual verification"
            forId="mv-reason"
            [required]="true"
            [fullWidth]="true"
            [error]="verifyFieldError('reason')"
          >
            <textarea
              id="mv-reason"
              class="control"
              rows="3"
              maxlength="400"
              formControlName="reason"
              placeholder="e.g. Verified in person at the hostel office at 11:05 PM after GPS signal failed indoors"
              [class.is-invalid]="!!verifyFieldError('reason')"
            ></textarea>
          </app-form-field>

          <div>
            <label class="flex items-start gap-2.5 text-[14px] text-[#142F50] cursor-pointer">
              <input
                id="mv-confirm"
                type="checkbox"
                formControlName="confirmedInPerson"
                class="mt-1"
              />
              <span>
                I confirmed the student’s presence in person.
                <span class="text-[#C62828]" aria-hidden="true">*</span>
              </span>
            </label>
            @if (verifyFieldError('confirmedInPerson'); as err) {
              <div class="field-error mt-1" role="alert">
                <app-icon name="alert" size="sm" />
                <span>{{ err }}</span>
              </div>
            }
          </div>

          <p class="help m-0">
            <app-icon name="info" size="sm" />
            Submitting creates an immutable audit trail entry with your staff identity, timestamp,
            and verification reason.
          </p>
        </form>
      }

      <ng-container footer>
        <button
          type="button"
          class="btn btn-secondary"
          [disabled]="submittingVerify()"
          (click)="closeManualVerify()"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="manualVerifyForm"
          class="btn btn-primary"
          [disabled]="submittingVerify()"
        >
          @if (submittingVerify()) {
            <span class="spinner" aria-hidden="true"></span>
            Verifying…
          } @else {
            Verify attendance
          }
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class ManagerAttendanceComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/attendance');
  protected readonly todayIso = getTodayPktIso();

  protected readonly selectedDate = signal(this.todayIso);
  protected readonly viewMode = signal<'review' | 'all'>('review');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<ManagerNightAttendanceOverview | null>(null);

  protected readonly verifyTarget = signal<ManagerAttendanceRow | null>(null);
  protected readonly submittingVerify = signal(false);
  protected readonly verifyError = signal<string | null>(null);
  protected readonly verifyIsPreview = signal(false);

  protected readonly verifyForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.maxLength(400)]],
    confirmedInPerson: [false, Validators.requiredTrue],
  });

  protected readonly selectedDateDisplay = computed(() =>
    formatDisplayDate(this.selectedDate(), { weekday: true }),
  );

  protected readonly sessionState = computed<AttendanceSessionState>(
    () => this.overview()?.snapshot.session.state ?? 'upcoming',
  );
  protected readonly windowStart = computed(
    () => this.overview()?.snapshot.session.windowStartLabel ?? '10:30 PM',
  );
  protected readonly windowEnd = computed(
    () => this.overview()?.snapshot.session.windowEndLabel ?? '11:30 PM',
  );
  protected readonly sessionWindowLabel = computed(
    () => `${this.windowStart()} to ${this.windowEnd()} PKT`,
  );
  protected readonly needsReviewCount = computed(
    () => this.overview()?.snapshot.needsReviewCount ?? 0,
  );

  protected readonly sessionBadgeLabel = computed(() => {
    switch (this.sessionState()) {
      case 'inprogress':
        return `In Progress · Closes at ${this.windowEnd()}`;
      case 'completed':
        return `Completed · Closed at ${this.windowEnd()}`;
      default:
        return `Upcoming · Opens at ${this.windowStart()}`;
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

  protected readonly allRows = computed(() => this.overview()?.rows ?? []);

  protected readonly reviewRows = computed(() =>
    this.allRows().filter(
      (r) =>
        r.needsReview ||
        Boolean(r.exceptionReason) ||
        r.status === 'Absent' ||
        (this.sessionState() === 'completed' && r.status === 'Not Marked'),
    ),
  );

  protected readonly visibleRows = computed(() =>
    this.viewMode() === 'review' ? this.reviewRows() : this.allRows(),
  );

  protected readonly viewOptions = computed<readonly SegmentedOption[]>(() => [
    { value: 'review', label: 'Needs review / Flagged', count: this.reviewRows().length },
    { value: 'all', label: 'All records', count: this.allRows().length },
  ]);

  protected readonly summaryCards = computed(() => {
    const snap = this.overview()?.snapshot;
    const fmt = (n: number | undefined): string => (snap ? String(n ?? 0) : '—');
    return [
      { label: 'Present (GPS)', value: fmt(snap?.gpsVerified), caption: '' },
      { label: 'Manually verified', value: fmt(snap?.manuallyVerified), caption: '' },
      { label: 'On leave', value: fmt(snap?.onLeave), caption: '' },
      { label: 'Absent', value: fmt(snap?.absent), caption: 'Authoritative only' },
      { label: 'Not marked', value: fmt(snap?.notMarked), caption: '' },
      {
        label: 'Flagged for review',
        value: fmt(snap?.needsReviewCount),
        caption: 'Review indicator',
      },
    ];
  });

  protected readonly columns: readonly TableColumn<ManagerAttendanceRow>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.fullName} ${r.cmsId}`,
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
    {
      key: 'review',
      label: 'Review / Exception flag',
      value: (r) =>
        `${r.needsReview ? 'Needs Review' : ''} ${r.exceptionReason ? EXCEPTION_LABELS[r.exceptionReason] : ''}`,
    },
    {
      key: 'details',
      label: 'Verification details',
      value: (r) => this.verificationDetails(r),
    },
    { key: 'action', label: 'Action', value: () => '' },
  ];

  protected readonly filters: readonly TableFilter<ManagerAttendanceRow>[] = [
    {
      key: 'status',
      label: 'Status',
      options: FINALIZED_ATTENDANCE_STATUSES.map((s) => ({ value: s, label: s })),
      predicate: (row, selected) => row.status === selected,
    },
    {
      key: 'review',
      label: 'Review flag',
      options: [
        { value: 'flagged', label: 'Needs Review / Flagged' },
        { value: 'clear', label: 'No review flag' },
      ],
      predicate: (row, selected) =>
        selected === 'flagged'
          ? row.needsReview || Boolean(row.exceptionReason)
          : !row.needsReview && !row.exceptionReason,
    },
  ];

  ngOnInit(): void {
    void this.loadAttendance();
  }

  protected async loadAttendance(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getNightAttendance(this.selectedDate());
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

  protected onDateChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (!val) {
      return;
    }
    this.selectedDate.set(val > this.todayIso ? this.todayIso : val);
    void this.loadAttendance();
  }

  protected onViewModeChange(value: string): void {
    this.viewMode.set(value === 'all' ? 'all' : 'review');
  }

  protected canManuallyVerify(row: ManagerAttendanceRow): boolean {
    if (this.sessionState() === 'upcoming') {
      return false;
    }
    return row.status === 'Not Marked' || row.status === 'Absent' || row.needsReview;
  }

  protected openManualVerify(row: ManagerAttendanceRow): void {
    this.verifyTarget.set(row);
    this.verifyError.set(null);
    this.verifyIsPreview.set(false);
    this.verifyForm.reset({ reason: '', confirmedInPerson: false });
  }

  protected closeManualVerify(): void {
    if (this.submittingVerify()) {
      return;
    }
    this.verifyTarget.set(null);
  }

  protected verifyFieldError(name: 'reason' | 'confirmedInPerson'): string {
    const ctrl = this.verifyForm.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return name === 'confirmedInPerson'
        ? 'Confirm that you verified the student’s presence in person.'
        : 'A reason is required for manual attendance verification.';
    }
    if (ctrl.hasError('maxlength')) {
      return 'Exceeds maximum allowed length.';
    }
    return '';
  }

  protected async submitManualVerify(): Promise<void> {
    const target = this.verifyTarget();
    if (!target) {
      return;
    }
    this.verifyError.set(null);
    this.verifyIsPreview.set(false);
    this.verifyForm.markAllAsTouched();

    const reason = this.verifyForm.controls.reason.value.trim();
    if (!reason) {
      this.verifyForm.controls.reason.setErrors({ required: true });
      return;
    }
    if (this.verifyForm.invalid) {
      return;
    }

    this.submittingVerify.set(true);
    const res = await this.managerApi.manualVerifyAttendance({
      studentId: target.studentId,
      date: this.selectedDate(),
      reason,
      confirmedInPerson: true,
    });
    this.submittingVerify.set(false);

    if (res.isPreviewUnavailable) {
      this.verifyIsPreview.set(true);
      this.verifyError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.verifyError.set(res.error);
      return;
    }

    if (res.data) {
      const updated = res.data;
      this.overview.update((cur) =>
        cur
          ? {
              ...cur,
              rows: cur.rows.map((r) => (r.studentId === updated.studentId ? updated : r)),
            }
          : cur,
      );
    }

    this.verifyTarget.set(null);
    this.toast.show(
      `${target.fullName} marked Manually Verified. Audit record created.`,
      'success',
      'Attendance verified',
    );
  }

  protected async copyNightCsv(): Promise<void> {
    const snap = this.overview()?.snapshot;
    if (!snap) {
      this.toast.show(
        'No attendance data loaded to export.',
        this.previewUnavailable() ? 'warning' : 'info',
      );
      return;
    }
    const csv = [
      'Night,Expected,Present (GPS),Manually Verified,On Leave,Absent,Not Marked,Flagged for Review',
      [
        this.selectedDate(),
        snap.expected,
        snap.gpsVerified,
        snap.manuallyVerified,
        snap.onLeave,
        snap.absent,
        snap.notMarked,
        snap.needsReviewCount,
      ].join(','),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(csv);
      this.toast.show('Attendance summary (CSV) copied to clipboard.', 'success');
    } catch {
      this.toast.show('Clipboard copy is unavailable in this browser context.', 'info');
    }
  }

  protected formatExceptionReason(reason: AttendanceExceptionReason): string {
    return EXCEPTION_LABELS[reason];
  }

  protected verificationDetails(row: ManagerAttendanceRow): string {
    if (row.method === 'GPS' && row.verifiedAt) {
      const acc = row.accuracyMeters != null ? ` · ${row.accuracyMeters} m` : '';
      return `${formatDisplayTimePkt(row.verifiedAt)}${acc}`;
    }
    if (row.method === 'Manual') {
      return `Manual: ${row.manualReason || 'Verified by staff'}`;
    }
    if (row.attempts.length > 0) {
      return row.attempts.map((a) => a.resultLabel).join(', ');
    }
    return row.exceptionMessage || '—';
  }
}
