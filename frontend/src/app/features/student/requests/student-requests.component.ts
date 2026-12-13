import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  STUDENT_REQUEST_TYPE_LABEL,
  STUDENT_REQUEST_TYPE_ROUTE,
  StudentRequestRecord,
  StudentRequestType,
} from '../../../core/models/student.models';
import { StudentPortalService } from '../../../core/services/student-portal.service';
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

/**
 * Unified Student "My Requests" module (`/student/requests`).
 * Aggregates every request type submitted across Student Portal modules with search,
 * type/state filtering, detail modal inspection, and direct links to source modules.
 */
@Component({
  selector: 'app-student-requests',
  imports: [
    RouterLink,
    PageHeaderComponent,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RequestDetailDialogComponent,
  ],
  template: `
    <app-page-header
      title="My Requests"
      subtitle="Every request you have submitted across Student Portal modules, in one place."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live student requests are not loaded in Development Preview mode."
        />
      }

      <app-data-table
        [rows]="requests()"
        [columns]="columns"
        [filters]="filters"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search requests by ID, type, or summary"
        ariaLabel="All my requests"
        noun="requests"
        emptyIcon="list"
        emptyTitle="No requests yet"
        emptyDescription="Requests you submit from Leave, Maintenance, Visitors, Vehicles, Complaints, Profile, Freeze, or Clearance appear here."
        (retry)="loadRequests()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('what') {
              <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                {{ row.summary }}
              </button>
              <span class="sub">
                {{ typeLabel(row.type) }} · <span class="mono">{{ row.id }}</span>
              </span>
            }
            @case ('submitted') {
              <span>{{ formatDate(row.createdAt) }}</span>
            }
            @case ('updated') {
              <span>{{ formatDate(row.updatedAt) }}</span>
            }
            @case ('status') {
              <app-status-badge [label]="row.status" [small]="true" />
            }
            @case ('module') {
              <a class="btn btn-ghost btn-sm" [routerLink]="typeRoute(row.type)">Open module</a>
            }
          }
        </ng-template>
      </app-data-table>
    </div>

    <app-request-detail-dialog
      [request]="selectedRequest()"
      (closed)="selectedRequest.set(null)"
    />
  `,
})
export class StudentRequestsComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/requests');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    {
      key: 'what',
      label: 'Request',
      main: true,
      value: (r) => `${r.summary} ${STUDENT_REQUEST_TYPE_LABEL[r.type]} ${r.id}`,
    },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    {
      key: 'updated',
      label: 'Updated',
      sortable: true,
      sortValue: (r) => r.updatedAt,
      value: (r) => formatDisplayDate(r.updatedAt),
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
    { key: 'module', label: 'Module', value: (r) => STUDENT_REQUEST_TYPE_LABEL[r.type] },
  ];

  protected readonly filters: readonly TableFilter<StudentRequestRecord>[] = [
    {
      key: 'type',
      label: 'Type',
      options: (Object.entries(STUDENT_REQUEST_TYPE_LABEL) as [StudentRequestType, string][]).map(
        ([value, label]) => ({ value, label }),
      ),
      predicate: (row, selected) => row.type === selected,
    },
    {
      key: 'state',
      label: 'State',
      options: [
        { value: 'open', label: 'Open' },
        { value: 'closed', label: 'Closed' },
      ],
      predicate: (row, selected) => (selected === 'open' ? row.isOpen : !row.isOpen),
    },
  ];

  ngOnInit(): void {
    void this.loadRequests();
  }

  protected async loadRequests(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.studentApi.getMyRequests();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.requests.set([]);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }

    this.requests.set(res.data ?? []);
  }

  protected typeLabel(type: StudentRequestType): string {
    return STUDENT_REQUEST_TYPE_LABEL[type];
  }

  protected typeRoute(type: StudentRequestType): string {
    return STUDENT_REQUEST_TYPE_ROUTE[type];
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
