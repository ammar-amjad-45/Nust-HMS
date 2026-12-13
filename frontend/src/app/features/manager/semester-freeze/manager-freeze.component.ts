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
 * Manager Semester Freeze module (`/manager/freeze`).
 *
 * Finalized policy compliance:
 * - Hostel Manager reviews and FORWARDS applications to DD Hostels with remarks.
 * - Hostel Manager CANNOT reject Semester Freeze applications (no Reject action exists).
 */
@Component({
  selector: 'app-manager-freeze',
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
      title="Semester Freeze"
      subtitle="Review student Semester Freeze applications and forward them with remarks to DD Hostels."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live Semester Freeze applications are not loaded in Development Preview mode."
        />
      }

      <app-alert-box
        tone="info"
        title="Review and forward only"
        message="Hostel Managers review and forward Semester Freeze applications to DD Hostels with remarks. Managers cannot reject applications; final approval or rejection belongs exclusively to DD Hostels."
      />

      <app-segmented-control
        ariaLabel="Semester Freeze queue"
        [options]="queueOptions()"
        [value]="activeQueue()"
        (valueChange)="activeQueue.set($event)"
      />

      <app-data-table
        [rows]="filteredRows()"
        [columns]="columns"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by student, CMS ID, or semester"
        ariaLabel="Semester Freeze applications"
        noun="applications"
        emptyIcon="snow"
        emptyTitle="Nothing in this queue"
        emptyDescription="Semester Freeze applications from residents of your hostel appear here."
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
        @if (selectedRequest()?.status === 'Submitted') {
          <button
            type="button"
            class="btn btn-primary"
            (click)="openForwardModal(selectedRequest()!)"
          >
            Forward to DD Hostels
          </button>
        }
      </ng-container>
    </app-request-detail-dialog>

    <app-decision-modal
      [visible]="forwardTarget() !== null"
      title="Forward to DD Hostels"
      [subtitle]="
        forwardTarget()
          ? forwardTarget()!.student.fullName + ' · ' + forwardTarget()!.summary
          : ''
      "
      remarksLabel="Manager remarks"
      remarksPlaceholder="Provide hostel verification notes for DD Hostels"
      [remarksRequired]="true"
      confirmLabel="Forward to DD Hostels"
      [danger]="false"
      [submitting]="submitting()"
      [errorMessage]="actionError()"
      [isPreviewError]="actionIsPreview()"
      (closed)="forwardTarget.set(null)"
      (submitted)="submitForward($event)"
    />
  `,
})
export class ManagerFreezeComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/freeze');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly activeQueue = signal('review');
  protected readonly selectedRequest = signal<ManagerRequestRecord | null>(null);

  protected readonly forwardTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly queueOptions = computed<readonly SegmentedOption[]>(() => [
    {
      value: 'review',
      label: 'To review',
      count: this.requests().filter((r) => r.status === 'Submitted').length,
    },
    {
      value: 'forwarded',
      label: 'Forwarded & decided',
      count: this.requests().filter((r) => r.status !== 'Submitted').length,
    },
  ]);

  protected readonly filteredRows = computed(() =>
    this.activeQueue() === 'review'
      ? this.requests().filter((r) => r.status === 'Submitted')
      : this.requests().filter((r) => r.status !== 'Submitted'),
  );

  protected readonly columns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'request', label: 'Application', value: (r) => `${r.summary} ${r.id}` },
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
    const res = await this.managerApi.getRequests('freeze');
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

  protected openForwardModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.forwardTarget.set(req);
  }

  protected async submitForward(remarks: string): Promise<void> {
    const target = this.forwardTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const res = await this.managerApi.forwardSemesterFreeze({
      requestId: target.id,
      remarks,
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.actionIsPreview.set(true);
      this.actionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    if (res.data) {
      this.requests.update((list) => list.map((r) => (r.id === res.data!.id ? res.data! : r)));
    }
    this.forwardTarget.set(null);
    this.toast.show('Application forwarded to DD Hostels.', 'success');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
