import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  AdminAttendanceMonitoringOverview,
  AdminAttendanceStudentRow,
} from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { StudentAttendanceStatus } from '../../../core/models/student.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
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

/**
 * System Admin Attendance Monitoring module (`/admin/attendance`).
 * Strictly read-only university-wide oversight using the 5 finalized attendance statuses
 * with separate exception/review flag indicators.
 */
@Component({
  selector: 'app-admin-attendance',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
  ],
  template: `
    <app-page-header
      title="Attendance Monitoring"
      subtitle="Read-only university-wide attendance oversight across all hostels."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-secondary btn-sm" (click)="copyCsv()">
          <app-icon name="copy" size="sm" />
          Copy export (CSV)
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live university-wide attendance summaries and student records are not loaded in Development Preview mode."
        />
      }

      <div class="flex flex-wrap items-end gap-3">
        <div class="field">
          <label class="label" for="adm-att-date">Night</label>
          <input
            id="adm-att-date"
            type="date"
            class="control w-auto"
            [value]="selectedDate()"
            [max]="todayIso"
            (change)="onDateChange($event)"
          />
        </div>
        <span class="help pb-2">
          {{ selectedDateDisplay() }} · Read-only monitoring (manual verification is performed by
          Hostel Managers)
        </span>
      </div>

      <!-- Hostel Summary Table -->
      <section class="card overflow-hidden" aria-label="Attendance summary by hostel">
        @if (byHostel().length > 0) {
          <div class="table-wrap" style="border: 0">
            <table class="hms-table table-cards">
              <thead>
                <tr>
                  <th scope="col">Hostel</th>
                  <th scope="col" class="num">Expected</th>
                  <th scope="col" class="num">GPS</th>
                  <th scope="col" class="num">Manual</th>
                  <th scope="col" class="num">On Leave</th>
                  <th scope="col" class="num">Absent</th>
                  <th scope="col" class="num">Not Marked</th>
                  <th scope="col" class="num">Flagged</th>
                  <th scope="col" class="num">Rate</th>
                </tr>
              </thead>
              <tbody>
                @for (row of byHostel(); track row.hostelId) {
                  <tr>
                    <th scope="row" class="cell-main" data-l="Hostel">{{ row.hostelName }}</th>
                    <td class="num" data-l="Expected">{{ row.expected }}</td>
                    <td class="num" data-l="GPS">{{ row.gpsVerified }}</td>
                    <td class="num" data-l="Manual">{{ row.manuallyVerified }}</td>
                    <td class="num" data-l="On Leave">{{ row.onLeave }}</td>
                    <td class="num" data-l="Absent">{{ row.absent }}</td>
                    <td class="num" data-l="Not Marked">{{ row.notMarked }}</td>
                    <td class="num" data-l="Flagged">{{ row.flaggedForReviewCount }}</td>
                    <td class="num" data-l="Rate">{{ row.attendanceRatePercent }}%</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <app-empty-state
            icon="calcheck"
            title="No hostel attendance summary loaded"
            description="Per-hostel attendance totals appear here once loaded from the backend."
          />
        }
      </section>

      <!-- Student Records Table (5 finalized statuses + separate Review flag filter) -->
      <section class="stack" style="gap: 8px" aria-label="Student attendance records">
        <h2>Student attendance records</h2>
        <app-data-table
          [rows]="records()"
          [columns]="columns"
          [filters]="filters()"
          [loading]="loading()"
          [error]="error()"
          [pageSize]="12"
          searchPlaceholder="Search student by name or CMS ID"
          ariaLabel="University attendance records"
          noun="records"
          emptyIcon="calcheck"
          emptyTitle="No attendance records loaded"
          emptyDescription="Individual attendance records across all hostels appear here."
          (retry)="loadAttendance()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('student') {
                <span class="font-medium text-[#142F50]">{{ row.fullName }}</span>
                <span class="sub mono">CMS {{ row.cmsId }} · {{ row.hostelName }}</span>
              }
              @case ('status') {
                <app-status-badge [label]="row.status" [small]="true" />
              }
              @case ('review') {
                @if (row.needsReview || row.exceptionReason) {
                  <app-status-badge label="Needs Review" tone="warning" icon="alert" [small]="true" />
                } @else {
                  <span class="help">—</span>
                }
              }
              @case ('method') {
                <span>{{ row.method || '—' }}</span>
              }
              @case ('details') {
                <span>{{ detailsFor(row) }}</span>
              }
            }
          </ng-template>
        </app-data-table>
      </section>
    </div>
  `,
})
export class AdminAttendanceComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/attendance');
  protected readonly todayIso = getTodayPktIso();

  protected readonly selectedDate = signal(this.todayIso);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<AdminAttendanceMonitoringOverview | null>(null);

  protected readonly selectedDateDisplay = computed(() =>
    formatDisplayDate(this.selectedDate(), { weekday: true }),
  );
  protected readonly byHostel = computed(() => this.overview()?.byHostel ?? []);
  protected readonly records = computed(() => this.overview()?.records ?? []);

  protected readonly columns: readonly TableColumn<AdminAttendanceStudentRow>[] = [
    { key: 'student', label: 'Student', main: true, sortable: true, value: (r) => `${r.fullName} ${r.cmsId}` },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
    {
      key: 'review',
      label: 'Review flag',
      value: (r) => (r.needsReview || r.exceptionReason ? 'Needs Review' : 'None'),
    },
    { key: 'method', label: 'Method', value: (r) => r.method || '' },
    { key: 'details', label: 'Details', value: (r) => this.detailsFor(r) },
  ];

  protected readonly filters = computed<readonly TableFilter<AdminAttendanceStudentRow>[]>(() => [
    {
      key: 'hostel',
      label: 'Hostel',
      options: this.byHostel().map((h) => ({ value: h.hostelId, label: h.hostelName })),
      predicate: (row, val) => row.hostelId === val,
    },
    {
      key: 'status',
      label: 'Status',
      options: FINALIZED_ATTENDANCE_STATUSES.map((s) => ({ value: s, label: s })),
      predicate: (row, val) => row.status === val,
    },
    {
      key: 'review',
      label: 'Review flag',
      options: [
        { value: 'flagged', label: 'Needs Review / Flagged' },
        { value: 'clear', label: 'No review flag' },
      ],
      predicate: (row, val) =>
        val === 'flagged'
          ? row.needsReview || Boolean(row.exceptionReason)
          : !row.needsReview && !row.exceptionReason,
    },
    {
      key: 'method',
      label: 'Method',
      options: [
        { value: 'GPS', label: 'GPS' },
        { value: 'Manual', label: 'Manual' },
      ],
      predicate: (row, val) => row.method === val,
    },
  ]);

  ngOnInit(): void {
    void this.loadAttendance();
  }

  protected async loadAttendance(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.adminApi.getAttendanceMonitoring(this.selectedDate());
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

  protected detailsFor(row: AdminAttendanceStudentRow): string {
    if (row.method === 'GPS' && row.verifiedAt) {
      return `${formatDisplayTimePkt(row.verifiedAt)}${row.accuracyMeters != null ? `, ${row.accuracyMeters} m` : ''}`;
    }
    return row.manualReason || row.exceptionMessage || '—';
  }

  protected async copyCsv(): Promise<void> {
    const list = this.records();
    if (list.length === 0) {
      this.toast.show('No attendance records loaded to export.', this.previewUnavailable() ? 'warning' : 'info');
      return;
    }
    const csv = [
      'CMS,Name,Hostel,Night,Status,NeedsReview,Method',
      ...list.map((r) =>
        [r.cmsId, r.fullName, r.hostelName, this.selectedDate(), r.status, r.needsReview, r.method || ''].join(','),
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      this.toast.show('Attendance export (CSV) copied to clipboard.', 'success');
    } catch {
      this.toast.show('Clipboard copy is unavailable in this browser context.', 'info');
    }
  }
}
