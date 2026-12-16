import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ManagerRequestRecord } from '../../../core/models/manager.models';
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

const MAINTENANCE_CATEGORIES = [
  'Electrical',
  'Plumbing',
  'Furniture',
  'Cleaning',
  'Other',
] as const;

const MAINTENANCE_ASSIGNEES = [
  'Hostel electrician (Works Dept.)',
  'Plumber (Works Dept.)',
  'Carpenter (Works Dept.)',
  'Housekeeping team',
  'IT services',
] as const;

/**
 * Manager Maintenance Management module (`/manager/maintenance`).
 */
@Component({
  selector: 'app-manager-maintenance',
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
      title="Maintenance Management"
      subtitle="Assign repair tasks, track progress, and record maintenance resolutions."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live maintenance requests are not loaded in Development Preview mode."
        />
      }

      <app-segmented-control
        ariaLabel="Maintenance queue"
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
        searchPlaceholder="Search by student, CMS ID, or issue"
        ariaLabel="Maintenance requests"
        noun="requests"
        emptyIcon="wrench"
        emptyTitle="Nothing in this queue"
        emptyDescription="Hostel maintenance requests submitted by students appear here."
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
              <span class="sub">
                <span class="mono">{{ row.referenceCode || (row.id.length > 12 ? row.id.slice(0, 8) : row.id) }}</span>@if (row.issueSnippet) { · {{ row.issueSnippet }} }
              </span>
            }
            @case ('assignee') {
              <span>{{ row.extraMeta?.assignee || 'Not assigned' }}</span>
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
          @if (r.status === 'Pending' || r.status === 'Submitted' || r.status === 'Assigned') {
            <button type="button" class="btn btn-secondary" (click)="openAssignModal(r)">
              {{ r.status === 'Pending' || r.status === 'Submitted' ? 'Assign work' : 'Reassign' }}
            </button>
          }
          @if (r.status === 'Pending' || r.status === 'Submitted' || r.status === 'Assigned') {
            <button type="button" class="btn btn-secondary" (click)="openProgressModal(r)">
              Mark In Progress
            </button>
          }
          @if (r.status === 'Pending' || r.status === 'Submitted' || r.status === 'Assigned' || r.status === 'In Progress') {
            <button type="button" class="btn btn-primary" (click)="openResolveModal(r)">
              Record resolution
            </button>
          }
        }
      </ng-container>
    </app-request-detail-dialog>

    <!-- Assign Work Modal -->
    <app-modal-dialog
      [visible]="assignTarget() !== null"
      title="Assign maintenance work"
      [subtitle]="assignTarget() ? assignTarget()!.id + ' · ' + assignTarget()!.summary : ''"
      (closed)="assignTarget.set(null)"
    >
      <form
        id="assignMaintForm"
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

        <app-form-field label="Assign to" forId="maint-asgn" [required]="true" [fullWidth]="true">
          <select id="maint-asgn" class="control" formControlName="assignee">
            <option value="">Select technician or team</option>
            @for (a of assignees; track a) {
              <option [value]="a">{{ a }}</option>
            }
          </select>
        </app-form-field>

        <app-form-field label="Note to student (optional)" forId="maint-note" [fullWidth]="true">
          <textarea id="maint-note" class="control" rows="3" formControlName="note"></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="assignTarget.set(null)">
          Cancel
        </button>
        <button type="submit" form="assignMaintForm" class="btn btn-primary" [disabled]="submitting()">
          Assign
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Progress / Resolution Remarks Modal -->
    <app-decision-modal
      [visible]="decisionTarget() !== null"
      [title]="decisionMode() === 'progress' ? 'Mark In Progress' : 'Record resolution'"
      [subtitle]="decisionTarget() ? decisionTarget()!.id + ' · ' + decisionTarget()!.summary : ''"
      [remarksLabel]="decisionMode() === 'progress' ? 'Progress note (optional)' : 'Resolution details'"
      [remarksRequired]="decisionMode() === 'resolve'"
      [confirmLabel]="decisionMode() === 'progress' ? 'Update status' : 'Resolve'"
      [submitting]="submitting()"
      [errorMessage]="actionError()"
      [isPreviewError]="actionIsPreview()"
      (closed)="decisionTarget.set(null)"
      (submitted)="submitDecision($event)"
    />
  `,
})
export class ManagerMaintenanceComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/maintenance');
  protected readonly assignees = MAINTENANCE_ASSIGNEES;

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly activeQueue = signal('open');
  protected readonly selectedRequest = signal<ManagerRequestRecord | null>(null);

  protected readonly assignTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly decisionTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly decisionMode = signal<'progress' | 'resolve'>('resolve');
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly assignForm = this.fb.nonNullable.group({
    assignee: ['', Validators.required],
    note: ['', Validators.maxLength(400)],
  });

  protected readonly queueOptions = computed<readonly SegmentedOption[]>(() => [
    {
      value: 'open',
      label: 'Open',
      count: this.requests().filter((r) => r.status !== 'Completed' && r.status !== 'Resolved').length,
    },
    {
      value: 'resolved',
      label: 'Completed',
      count: this.requests().filter((r) => r.status === 'Completed' || r.status === 'Resolved').length,
    },
  ]);

  protected readonly filteredRows = computed(() =>
    this.activeQueue() === 'open'
      ? this.requests().filter((r) => r.status !== 'Completed' && r.status !== 'Resolved')
      : this.requests().filter((r) => r.status === 'Completed' || r.status === 'Resolved'),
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
      key: 'assignee',
      label: 'Assigned to',
      value: (r) => r.extraMeta?.assignee || 'Not assigned',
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

  protected readonly filters: readonly TableFilter<ManagerRequestRecord>[] = [
    {
      key: 'category',
      label: 'Category',
      options: MAINTENANCE_CATEGORIES.map((c) => ({ value: c, label: c })),
      predicate: (row, selected) =>
        (row.extraMeta?.category || row.summary).toLowerCase().includes(selected.toLowerCase()),
    },
  ];

  ngOnInit(): void {
    void this.loadRequests();
  }

  protected async loadRequests(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.managerApi.getRequests('maintenance');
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

  protected openAssignModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.assignForm.reset({ assignee: req.extraMeta?.assignee || '', note: '' });
    this.assignTarget.set(req);
  }

  protected openProgressModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.decisionMode.set('progress');
    this.decisionTarget.set(req);
  }

  protected openResolveModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.decisionMode.set('resolve');
    this.decisionTarget.set(req);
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
    const res = await this.managerApi.assignWork({
      requestId: target.id,
      assignee: this.assignForm.controls.assignee.value,
      note: this.assignForm.controls.note.value.trim() || undefined,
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
    this.assignTarget.set(null);
    this.toast.show('Maintenance work assigned.', 'success');
  }

  protected async submitDecision(remarks: string): Promise<void> {
    const target = this.decisionTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const res =
      this.decisionMode() === 'progress'
        ? await this.managerApi.setWorkInProgress({
            requestId: target.id,
            status: 'In Progress',
            note: remarks || undefined,
          })
        : await this.managerApi.resolveWork({
            requestId: target.id,
            resolution: remarks,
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
    this.decisionTarget.set(null);
    this.toast.show(
      this.decisionMode() === 'progress'
        ? 'Status updated to In Progress.'
        : 'Maintenance request resolved.',
      'success',
    );
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
