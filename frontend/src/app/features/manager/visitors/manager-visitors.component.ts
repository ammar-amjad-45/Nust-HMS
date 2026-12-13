import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ManagerRequestRecord } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { DecisionModalComponent } from '../../../shared/components/decision-modal/decision-modal.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

/**
 * Manager Visitor Requests module (`/manager/visitors`).
 */
@Component({
  selector: 'app-manager-visitors',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    SegmentedControlComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RequestDetailDialogComponent,
    DecisionModalComponent,
  ],
  template: `
    <app-page-header
      title="Visitor Requests"
      subtitle="Review and decide student campus-entry visitor requests for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live visitor requests are not loaded in Development Preview mode."
        />
      }

      <app-alert-box
        tone="info"
        title="Campus entry permission only"
        message="Approving a visitor request grants university campus entry permission only and does not authorize entry inside residential hostel wings."
      />

      <app-segmented-control
        ariaLabel="Visitor queue"
        [options]="queueOptions()"
        [value]="activeQueue()"
        (valueChange)="activeQueue.set($event)"
      />

      <app-data-table
        [rows]="filteredRows()"
        [columns]="columns"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by student, CMS ID, or visitor"
        ariaLabel="Visitor requests"
        noun="requests"
        emptyIcon="visitor"
        emptyTitle="Nothing in this queue"
        emptyDescription="Student visitor requests appear here automatically."
        (retry)="loadRequests()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('student') {
              <span class="font-medium text-[#142F50]">{{ row.student.fullName }}</span>
              <span class="sub mono">CMS {{ row.student.cmsId }}</span>
            }
            @case ('request') {
              <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                {{ row.summary }}
              </button>
              <span class="sub mono">{{ row.id }}</span>
            }
            @case ('visitDate') {
              <span>{{ row.extraMeta?.visitDate ? formatDate(row.extraMeta!.visitDate!) : '—' }}</span>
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

    <app-request-detail-dialog
      [request]="selectedRequest()"
      [studentSummary]="selectedRequest()?.student ?? null"
      (closed)="selectedRequest.set(null)"
    >
      <ng-container actions>
        @if (selectedRequest()?.status === 'Pending') {
          <button
            type="button"
            class="btn btn-danger-outline"
            (click)="openDecision(selectedRequest()!, 'Rejected')"
          >
            Reject
          </button>
          <button
            type="button"
            class="btn btn-primary"
            (click)="openDecision(selectedRequest()!, 'Approved')"
          >
            Approve
          </button>
        }
      </ng-container>
    </app-request-detail-dialog>

    <app-decision-modal
      [visible]="decisionTarget() !== null"
      [title]="(decisionAction() === 'Rejected' ? 'Reject ' : 'Approve ') + (decisionTarget()?.id ?? '') + '?'"
      [subtitle]="decisionTarget() ? decisionTarget()!.student.fullName + ' · ' + decisionTarget()!.summary : ''"
      [remarksLabel]="decisionAction() === 'Rejected' ? 'Reason for rejection' : 'Remarks (optional)'"
      [remarksRequired]="decisionAction() === 'Rejected'"
      [confirmLabel]="decisionAction() === 'Rejected' ? 'Reject' : 'Approve'"
      [danger]="decisionAction() === 'Rejected'"
      [submitting]="submitting()"
      [errorMessage]="decisionError()"
      [isPreviewError]="decisionIsPreview()"
      (closed)="decisionTarget.set(null)"
      (submitted)="submitDecision($event)"
    />
  `,
})
export class ManagerVisitorsComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/visitors');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly activeQueue = signal('pending');
  protected readonly selectedRequest = signal<ManagerRequestRecord | null>(null);

  protected readonly decisionTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly decisionAction = signal<'Approved' | 'Rejected'>('Approved');
  protected readonly submitting = signal(false);
  protected readonly decisionError = signal<string | null>(null);
  protected readonly decisionIsPreview = signal(false);

  protected readonly queueOptions = computed<readonly SegmentedOption[]>(() => [
    {
      value: 'pending',
      label: 'Pending',
      count: this.requests().filter((r) => r.status === 'Pending').length,
    },
    {
      value: 'history',
      label: 'Decision history',
      count: this.requests().filter((r) => r.status !== 'Pending').length,
    },
  ]);

  protected readonly filteredRows = computed(() =>
    this.activeQueue() === 'pending'
      ? this.requests().filter((r) => r.status === 'Pending')
      : this.requests().filter((r) => r.status !== 'Pending'),
  );

  protected readonly columns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'request', label: 'Request', value: (r) => `${r.summary} ${r.id}` },
    {
      key: 'visitDate',
      label: 'Visit date',
      sortable: true,
      sortValue: (r) => r.extraMeta?.visitDate || '',
      value: (r) => (r.extraMeta?.visitDate ? formatDisplayDate(r.extraMeta.visitDate) : ''),
    },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
  ];

  ngOnInit(): void {
    void this.loadRequests();
  }

  protected async loadRequests(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.managerApi.getRequests('visitor');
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

  protected openDecision(req: ManagerRequestRecord, action: 'Approved' | 'Rejected'): void {
    this.selectedRequest.set(null);
    this.decisionAction.set(action);
    this.decisionError.set(null);
    this.decisionIsPreview.set(false);
    this.decisionTarget.set(req);
  }

  protected async submitDecision(remarks: string): Promise<void> {
    const target = this.decisionTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.decisionError.set(null);
    this.decisionIsPreview.set(false);
    const res = await this.managerApi.decideRequest(
      {
        requestId: target.id,
        decision: this.decisionAction(),
        remarks: remarks || undefined,
      },
      'visitor',
    );
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.decisionIsPreview.set(true);
      this.decisionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.decisionError.set(res.error);
      return;
    }
    if (res.data) {
      this.requests.update((list) => list.map((r) => (r.id === res.data!.id ? res.data! : r)));
    }
    this.decisionTarget.set(null);
    this.toast.show(`${target.id} ${this.decisionAction().toLowerCase()}.`, 'success');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
