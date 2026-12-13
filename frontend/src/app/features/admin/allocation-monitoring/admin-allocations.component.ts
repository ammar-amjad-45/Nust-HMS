import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  AdminAllocationMonitoringOverview,
  AdminStudentRecord,
} from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { formatDisplayDate, formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

type HistoryRow = AdminAllocationMonitoringOverview['transferAndHistory'][number];

/**
 * System Admin Room & Allocation Monitoring module (`/admin/allocations`).
 * Strictly read-only: Managers allocate rooms/beds within their assigned hostels.
 */
@Component({
  selector: 'app-admin-allocations',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    SegmentedControlComponent,
    DataTableComponent,
  ],
  template: `
    <app-page-header
      title="Room & Allocation Monitoring"
      subtitle="Read-only monitoring of current allocations, pending beds, and transfer history across all hostels."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live room allocation and transfer history records are not loaded in Development Preview mode."
        />
      }

      <app-segmented-control
        ariaLabel="Allocation view"
        [options]="viewOptions()"
        [value]="view()"
        (valueChange)="view.set($event)"
      />

      @if (view() === 'hist') {
        <app-data-table
          [rows]="historyRows()"
          [columns]="historyColumns"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search history by student, action, or bed"
          ariaLabel="Allocation history"
          noun="events"
          emptyIcon="history"
          emptyTitle="No allocation events loaded"
          emptyDescription="Room allocations, transfers, and bed releases across hostels appear here."
          (retry)="loadData()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('student') {
                <span class="font-medium text-[#142F50]">{{ row.studentName }}</span>
                <span class="sub mono">CMS {{ row.cmsId }} · {{ row.hostelName || '—' }}</span>
              }
              @case ('action') {
                <span>{{ row.action }}</span>
                <span class="sub">
                  {{ formatBedTransfer(row) }}
                </span>
              }
              @case ('by') {
                <span>{{ row.actor }}</span>
                @if (row.role) {
                  <span class="sub">{{ row.role }}</span>
                }
              }
              @case ('when') {
                <span>{{ formatDateTime(row.timestamp) }}</span>
              }
            }
          </ng-template>
        </app-data-table>
      } @else {
        <app-data-table
          [rows]="view() === 'cur' ? currentRows() : pendingRows()"
          [columns]="studentColumns()"
          [loading]="loading()"
          [error]="error()"
          [pageSize]="12"
          searchPlaceholder="Search student, CMS ID, or bed"
          ariaLabel="Student allocations"
          noun="students"
          emptyIcon="bed"
          [emptyTitle]="view() === 'cur' ? 'No current allocations loaded' : 'No pending allocations loaded'"
          emptyDescription="Hostel Managers allocate specific rooms and beds to students assigned by System Admin."
          (retry)="loadData()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('student') {
                <span class="font-medium text-[#142F50]">{{ row.fullName }}</span>
                <span class="sub mono">CMS {{ row.cmsId }} · {{ row.hostelName || 'Unassigned' }}</span>
              }
              @case ('bed') {
                <span>
                  {{
                    view() === 'cur'
                      ? (row.floor && row.roomNumber && row.bedLabel
                          ? 'Floor ' + row.floor + ' · Room ' + row.roomNumber + ' · Bed ' + row.bedLabel
                          : '—')
                      : (row.assignedOn ? formatDate(row.assignedOn) : '—')
                  }}
                </span>
              }
              @case ('date') {
                <span>
                  {{
                    view() === 'cur'
                      ? (row.allocatedOn ? formatDate(row.allocatedOn) : '—')
                      : 'Awaiting Manager'
                  }}
                </span>
              }
            }
          </ng-template>
        </app-data-table>
      }
    </div>
  `,
})
export class AdminAllocationsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/allocations');

  protected readonly view = signal('cur');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<AdminAllocationMonitoringOverview | null>(null);

  protected readonly currentRows = computed(() => this.overview()?.currentAllocations ?? []);
  protected readonly pendingRows = computed(() => this.overview()?.pendingAllocations ?? []);
  protected readonly historyRows = computed(() => this.overview()?.transferAndHistory ?? []);

  protected readonly viewOptions = computed<readonly SegmentedOption[]>(() => [
    { value: 'cur', label: 'Current allocations', count: this.currentRows().length },
    { value: 'pend', label: 'Pending allocations', count: this.pendingRows().length },
    { value: 'hist', label: 'Transfers & history', count: this.historyRows().length },
  ]);

  protected readonly studentColumns = computed<readonly TableColumn<AdminStudentRecord>[]>(() => [
    { key: 'student', label: 'Student', main: true, sortable: true, value: (s) => `${s.fullName} ${s.cmsId}` },
    {
      key: 'bed',
      label: this.view() === 'cur' ? 'Floor, room & bed' : 'Assigned on',
      value: (s) => s.bedLabel || s.assignedOn || '',
    },
    {
      key: 'date',
      label: this.view() === 'cur' ? 'Allocated on' : 'Status',
      value: (s) => s.allocatedOn || '',
    },
  ]);

  protected readonly historyColumns: readonly TableColumn<HistoryRow>[] = [
    { key: 'student', label: 'Student', main: true, value: (x) => `${x.studentName} ${x.cmsId}` },
    { key: 'action', label: 'Action', value: (x) => x.action },
    { key: 'by', label: 'By', value: (x) => x.actor },
    { key: 'when', label: 'When', sortable: true, sortValue: (x) => x.timestamp, value: (x) => x.timestamp },
  ];

  ngOnInit(): void {
    void this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.adminApi.getAllocationMonitoring();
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

  protected formatBedTransfer(row: { fromBed?: string | null; toBed?: string | null }): string {
    return [row.fromBed ? `From ${row.fromBed}` : null, row.toBed ? `To ${row.toBed}` : null]
      .filter((v): v is string => Boolean(v))
      .join(' · ');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
