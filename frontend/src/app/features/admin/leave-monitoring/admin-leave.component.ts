import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminLeaveMonitoringRow } from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

const LEAVE_STATES = [
  'Pending',
  'Approved',
  'On Leave',
  'Extension requested',
  'Overdue return',
  'Returned',
  'Cancellation requested',
  'Cancelled',
  'Rejected',
] as const;

/**
 * System Admin Leave & Out-pass Monitoring module (`/admin/leave`).
 * Strictly read-only monitoring without operational approval buttons;
 * displays backend-authoritative mess-off days.
 */
@Component({
  selector: 'app-admin-leave',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RequestDetailDialogComponent,
  ],
  template: `
    <app-page-header
      title="Leave & Out-pass Monitoring"
      subtitle="Read-only monitoring of leave requests, overdue returns, and backend-calculated mess-off days across all hostels."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live university-wide leave records are not loaded in Development Preview mode."
        />
      }

      <app-alert-box
        tone="info"
        title="Read-only monitoring"
        message="Hostel Managers and Caretakers retain operational responsibility for leave approvals, extensions, cancellations, and recording actual returns."
      />

      <app-data-table
        [rows]="rows()"
        [columns]="columns"
        [filters]="filters()"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by student, CMS ID, or request ID"
        ariaLabel="Leave monitoring"
        noun="requests"
        emptyIcon="door"
        emptyTitle="No leave requests loaded"
        emptyDescription="University-wide leave records and overdue returns appear here."
        (retry)="loadData()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('student') {
              <span class="font-medium text-[#142F50]">{{ row.student.fullName }}</span>
              <span class="sub mono">CMS {{ row.student.cmsId }} · {{ row.hostelName }}</span>
            }
            @case ('leave') {
              <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                {{ row.summary }}
              </button>
              <span class="sub mono">{{ row.id }}</span>
            }
            @case ('messOff') {
              <span>{{ row.authoritativeMessOffDays }}</span>
            }
            @case ('submitted') {
              <span>{{ formatDate(row.createdAt) }}</span>
            }
            @case ('status') {
              <app-status-badge [label]="row.status" [small]="true" />
            }
          }
        </ng-template>
      </app-data-table>
    </div>

    <!-- Read-only Detail Dialog (no operational approve/reject actions) -->
    <app-request-detail-dialog
      [request]="selectedRequest()"
      [studentSummary]="selectedRequest()?.student ?? null"
      (closed)="selectedRequest.set(null)"
    />
  `,
})
export class AdminLeaveComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/leave');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly rows = signal<readonly AdminLeaveMonitoringRow[]>([]);
  protected readonly selectedRequest = signal<AdminLeaveMonitoringRow | null>(null);

  protected readonly columns: readonly TableColumn<AdminLeaveMonitoringRow>[] = [
    { key: 'student', label: 'Student', main: true, value: (r) => `${r.student.fullName} ${r.student.cmsId}` },
    { key: 'leave', label: 'Leave', value: (r) => `${r.summary} ${r.id}` },
    {
      key: 'messOff',
      label: 'Mess-off days',
      numeric: true,
      sortable: true,
      sortValue: (r) => r.authoritativeMessOffDays,
      value: (r) => String(r.authoritativeMessOffDays),
    },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    { key: 'status', label: 'State', sortable: true, value: (r) => r.status },
  ];

  protected readonly filters = computed<readonly TableFilter<AdminLeaveMonitoringRow>[]>(() => {
    const hostelMap = new Map<string, string>();
    for (const r of this.rows()) {
      hostelMap.set(r.hostelId, r.hostelName);
    }
    return [
      {
        key: 'hostel',
        label: 'Hostel',
        options: Array.from(hostelMap.entries()).map(([value, label]) => ({ value, label })),
        predicate: (row, val) => row.hostelId === val,
      },
      {
        key: 'status',
        label: 'State',
        options: LEAVE_STATES.map((s) => ({ value: s, label: s })),
        predicate: (row, val) => row.status.toLowerCase() === val.toLowerCase(),
      },
      {
        key: 'flags',
        label: 'Flags',
        options: [
          { value: 'ext', label: 'Has extension' },
          { value: 'early', label: 'Early return' },
        ],
        predicate: (row, val) => (val === 'ext' ? row.hasExtension : row.hasEarlyReturn),
      },
    ];
  });

  ngOnInit(): void {
    void this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.adminApi.getLeaveMonitoring();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.rows.set([]);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.rows.set(res.data ?? []);
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
