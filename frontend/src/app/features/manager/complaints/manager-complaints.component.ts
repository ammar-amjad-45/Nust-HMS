import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  ManagerRequestRecord,
  isConfidentialComplaint,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { DecisionModalComponent } from '../../../shared/components/decision-modal/decision-modal.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

const COMPLAINT_CATEGORIES = [
  'Mess Service',
  'Cleanliness',
  'Amenities',
  'Staff Behaviour',
  'Other',
] as const;

const COMPLAINT_ASSIGNEES = [
  'Hostel Manager',
  'Caretaker',
  'Mess supervisor',
  'Security supervisor',
  'IT services',
  'Housekeeping team',
] as const;

/**
 * Manager Complaints Management module (`/manager/complaints`).
 *
 * Security rule:
 * - Displays ORDINARY hostel complaints ONLY.
 * - Confidential complaints against the Hostel Manager are excluded by the backend
 *   and defensively filtered here (`!isConfidentialComplaint(r)`).
 */
@Component({
  selector: 'app-manager-complaints',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    SegmentedControlComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RequestDetailDialogComponent,
    ModalDialogComponent,
    FormFieldComponent,
    DecisionModalComponent,
  ],
  template: `
    <app-page-header
      title="Complaints Management"
      subtitle="Review, assign, and resolve ordinary hostel complaints for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live hostel complaint queues are not loaded in Development Preview mode."
        />
      }

      <app-segmented-control
        ariaLabel="Complaints queue"
        [options]="queueOptions()"
        [value]="activeQueue()"
        (valueChange)="activeQueue.set($event)"
      />

      <app-data-table
        [rows]="filteredRows()"
        [columns]="columns"
        [filters]="filters"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by student, CMS ID, or complaint"
        ariaLabel="Ordinary hostel complaints"
        noun="complaints"
        emptyIcon="message"
        emptyTitle="Nothing in this queue"
        emptyDescription="Ordinary student hostel complaints appear here."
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
        @if (selectedRequest(); as r) {
          @if (r.status === 'Submitted') {
            <button type="button" class="btn btn-secondary" (click)="openAssignModal(r)">
              Assign and respond
            </button>
          }
          @if (r.status !== 'Resolved' && r.status !== 'Closed') {
            <button type="button" class="btn btn-primary" (click)="openResolveModal(r)">
              Record resolution
            </button>
          }
        }
      </ng-container>
    </app-request-detail-dialog>

    <!-- Assign Modal -->
    <app-modal-dialog
      [visible]="assignTarget() !== null"
      title="Assign complaint"
      [subtitle]="assignTarget() ? assignTarget()!.id + ' · ' + assignTarget()!.summary : ''"
      (closed)="assignTarget.set(null)"
    >
      <form
        id="assignComplaintForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="assignForm"
        (ngSubmit)="submitAssign()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Assignment failed'"
            [message]="actionError()!"
          />
        }

        <app-form-field label="Assign to" forId="cmp-asgn" [required]="true" [fullWidth]="true">
          <select id="cmp-asgn" class="control" formControlName="assignee">
            <option value="">Select staff or team</option>
            @for (a of assignees; track a) {
              <option [value]="a">{{ a }}</option>
            }
          </select>
        </app-form-field>

        <app-form-field label="Note to student (optional)" forId="cmp-note" [fullWidth]="true">
          <textarea id="cmp-note" class="control" rows="3" formControlName="note"></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="assignTarget.set(null)">
          Cancel
        </button>
        <button type="submit" form="assignComplaintForm" class="btn btn-primary" [disabled]="submitting()">
          Assign
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Resolve Modal -->
    <app-decision-modal
      [visible]="resolveTarget() !== null"
      title="Record resolution"
      [subtitle]="resolveTarget() ? resolveTarget()!.id + ' · ' + resolveTarget()!.student.fullName : ''"
      remarksLabel="Response to the student"
      remarksPlaceholder="Explain how this complaint was resolved"
      [remarksRequired]="true"
      confirmLabel="Resolve"
      [submitting]="submitting()"
      [errorMessage]="actionError()"
      [isPreviewError]="actionIsPreview()"
      (closed)="resolveTarget.set(null)"
      (submitted)="submitResolve($event)"
    />
  `,
})
export class ManagerComplaintsComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/complaints');
  protected readonly assignees = COMPLAINT_ASSIGNEES;

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly activeQueue = signal('open');
  protected readonly selectedRequest = signal<ManagerRequestRecord | null>(null);

  protected readonly assignTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly resolveTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly assignForm = this.fb.nonNullable.group({
    assignee: ['', Validators.required],
    note: ['', Validators.maxLength(400)],
  });

  protected readonly ordinaryRequests = computed(() =>
    this.requests().filter((r) => !isConfidentialComplaint(r)),
  );

  protected readonly queueOptions = computed<readonly SegmentedOption[]>(() => [
    {
      value: 'open',
      label: 'Open',
      count: this.ordinaryRequests().filter((r) => r.status !== 'Resolved' && r.status !== 'Closed').length,
    },
    {
      value: 'resolved',
      label: 'Resolved',
      count: this.ordinaryRequests().filter((r) => r.status === 'Resolved' || r.status === 'Closed').length,
    },
  ]);

  protected readonly filteredRows = computed(() =>
    this.activeQueue() === 'open'
      ? this.ordinaryRequests().filter((r) => r.status !== 'Resolved' && r.status !== 'Closed')
      : this.ordinaryRequests().filter((r) => r.status === 'Resolved' || r.status === 'Closed'),
  );

  protected readonly columns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'request', label: 'Complaint', value: (r) => `${r.summary} ${r.id}` },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
  ];

  protected readonly filters: readonly TableFilter<ManagerRequestRecord>[] = [
    {
      key: 'category',
      label: 'Category',
      options: COMPLAINT_CATEGORIES.map((c) => ({ value: c, label: c })),
      predicate: (row, selected) =>
        (row.extraMeta?.category || row.summary).toLowerCase() === selected.toLowerCase(),
    },
  ];

  ngOnInit(): void {
    void this.loadRequests();
  }

  protected async loadRequests(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.managerApi.getRequests('complaint');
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
    this.requests.set((res.data ?? []).filter((r) => !isConfidentialComplaint(r)));
  }

  protected openAssignModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.assignForm.reset({ assignee: '', note: '' });
    this.assignTarget.set(req);
  }

  protected openResolveModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.resolveTarget.set(req);
  }

  protected async submitAssign(): Promise<void> {
    const target = this.assignTarget();
    if (!target || this.assignForm.invalid) {
      this.assignForm.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.managerApi.setWorkInProgress(
      {
        requestId: target.id,
        status: 'In Progress',
        note: `Assigned to ${this.assignForm.controls.assignee.value}${this.assignForm.controls.note.value.trim() ? ' — ' + this.assignForm.controls.note.value.trim() : ''}`,
      },
      'complaint',
    );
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
    this.assignTarget.set(null);
    this.toast.show('Complaint assigned and student notified.', 'success');
  }

  protected async submitResolve(resolution: string): Promise<void> {
    const target = this.resolveTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.managerApi.resolveWork(
      {
        requestId: target.id,
        resolution,
      },
      'complaint',
    );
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
    this.resolveTarget.set(null);
    this.toast.show('Complaint marked Resolved.', 'success');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
