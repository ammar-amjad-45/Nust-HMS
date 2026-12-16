import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ManagerRequestRecord } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { DecisionModalComponent } from '../../../shared/components/decision-modal/decision-modal.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate, getTodayPktIso } from '../../../shared/utilities/date-format.util';

type LeaveDecisionKind =
  | 'approveLeave'
  | 'rejectLeave'
  | 'declineCancel'
  | 'approveExt'
  | 'rejectExt';

/**
 * Manager Leave & Out-pass Management module (`/manager/leave`).
 * Supports approvals, rejections, extension/cancellation decisions, and recording actual returns.
 * Uses the unified Manager approval workflow for both boys' and girls' hostels.
 */
@Component({
  selector: 'app-manager-leave',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    SegmentedControlComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RequestDetailDialogComponent,
    DecisionModalComponent,
    ModalDialogComponent,
    FormFieldComponent,
  ],
  template: `
    <app-page-header
      title="Leave & Out-pass Management"
      subtitle="Decide student leave requests, extensions, cancellations, and record actual returns."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live student leave queues are not loaded in Development Preview mode."
        />
      }

      <app-segmented-control
        ariaLabel="Leave queue"
        [options]="queueOptions()"
        [value]="activeQueue()"
        (valueChange)="activeQueue.set($event)"
      />

      <app-data-table
        [rows]="filteredRows()"
        [columns]="columns"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by student, CMS ID, or destination"
        ariaLabel="Leave requests"
        noun="requests"
        emptyIcon="door"
        emptyTitle="Nothing in this queue"
        emptyDescription="Student leave requests, extensions, and overdue returns appear here."
        (retry)="loadRequests()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('student') {
              <span class="font-medium text-[#142F50]">{{ row.student.fullName }}</span>
              <span class="sub mono">
                CMS {{ row.student.cmsId }} · {{ row.student.bedDisplay || 'No room' }}
              </span>
            }
            @case ('request') {
              <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                {{ row.summary }}
              </button>
              <span class="sub mono">{{ row.id }}</span>
            }
            @case ('dates') {
              <span>{{ leaveDateRange(row) }}</span>
              @if (row.extraMeta?.earlyReturnReported) {
                <span class="sub">Early return reported</span>
              }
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

    <!-- Detail Dialog with Leave Actions -->
    <app-request-detail-dialog
      [request]="selectedRequest()"
      [studentSummary]="selectedRequest()?.student ?? null"
      (closed)="selectedRequest.set(null)"
    >
      <ng-container actions>
        @if (selectedRequest(); as r) {
          @if (r.status === 'Pending') {
            <button
              type="button"
              class="btn btn-danger-outline"
              (click)="openDecision(r, 'rejectLeave')"
            >
              Reject
            </button>
            <button
              type="button"
              class="btn btn-primary"
              (click)="openDecision(r, 'approveLeave')"
            >
              Approve
            </button>
          }
          @if (r.status === 'Cancellation requested') {
            <button
              type="button"
              class="btn btn-danger-outline"
              (click)="openDecision(r, 'declineCancel')"
            >
              Decline cancellation
            </button>
            <button
              type="button"
              class="btn btn-primary"
              (click)="approveCancellation(r)"
            >
              Approve cancellation
            </button>
          }
          @if (r.leaveMeta?.extension?.status === 'Pending') {
            <button
              type="button"
              class="btn btn-danger-outline"
              (click)="openDecision(r, 'rejectExt')"
            >
              Reject extension
            </button>
            <button
              type="button"
              class="btn btn-primary"
              (click)="openDecision(r, 'approveExt')"
            >
              Approve extension
            </button>
          }
          @if (canRecordReturn(r)) {
            <button
              type="button"
              class="btn btn-primary"
              (click)="openReturnModal(r)"
            >
              Record actual return
            </button>
          }
        }
      </ng-container>
    </app-request-detail-dialog>

    <!-- Decision Remarks Modal -->
    <app-decision-modal
      [visible]="decisionTarget() !== null"
      [title]="decisionTitle()"
      [subtitle]="
        decisionTarget()
          ? decisionTarget()!.student.fullName + ' · ' + decisionTarget()!.summary
          : ''
      "
      [remarksLabel]="decisionRemarksRequired() ? 'Reason' : 'Remarks (optional)'"
      [remarksRequired]="decisionRemarksRequired()"
      [confirmLabel]="decisionConfirmLabel()"
      [danger]="decisionIsDanger()"
      [submitting]="submitting()"
      [errorMessage]="actionError()"
      [isPreviewError]="actionIsPreview()"
      (closed)="decisionTarget.set(null)"
      (submitted)="submitDecision($event)"
    />

    <!-- Record Actual Return Modal -->
    <app-modal-dialog
      [visible]="returnTarget() !== null"
      title="Record actual return"
      [subtitle]="
        returnTarget()
          ? returnTarget()!.student.fullName + ' · ' + leaveDateRange(returnTarget()!)
          : ''
      "
      (closed)="closeReturnModal()"
    >
      <form
        id="actualReturnForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="returnForm"
        (ngSubmit)="submitActualReturn()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Action failed'"
            [message]="actionError()!"
          />
        }

        <app-form-field
          label="Actual return date"
          forId="ret-date"
          [required]="true"
          [fullWidth]="true"
          [error]="returnDateError()"
        >
          <input
            id="ret-date"
            type="date"
            class="control"
            [max]="todayIso"
            formControlName="actualReturnDate"
            [class.is-invalid]="!!returnDateError()"
          />
        </app-form-field>

        <app-form-field label="Note (optional)" forId="ret-note" [fullWidth]="true">
          <textarea id="ret-note" class="control" rows="2" formControlName="note"></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="closeReturnModal()">
          Cancel
        </button>
        <button
          type="submit"
          form="actualReturnForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          Record return
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class ManagerLeaveComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/leave');
  protected readonly todayIso = getTodayPktIso();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly activeQueue = signal('pending');
  protected readonly selectedRequest = signal<ManagerRequestRecord | null>(null);

  protected readonly decisionTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly decisionKind = signal<LeaveDecisionKind>('approveLeave');
  protected readonly returnTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly returnForm = this.fb.nonNullable.group({
    actualReturnDate: [this.todayIso, Validators.required],
    note: ['', Validators.maxLength(300)],
  });

  protected readonly queueOptions = computed<readonly SegmentedOption[]>(() => {
    const all = this.requests();
    return [
      { value: 'pending', label: 'Pending', count: all.filter((r) => r.status === 'Pending').length },
      {
        value: 'changes',
        label: 'Extensions & cancellations',
        count: all.filter((r) =>
          ['Extension requested', 'Cancellation requested'].includes(r.status),
        ).length,
      },
      { value: 'away', label: 'On leave', count: all.filter((r) => r.status.toLowerCase() === 'on leave').length },
      { value: 'overdue', label: 'Overdue returns', count: all.filter((r) => r.status === 'Overdue return').length },
      { value: 'all', label: 'All', count: all.length },
    ];
  });

  protected readonly filteredRows = computed(() => {
    const all = this.requests();
    switch (this.activeQueue()) {
      case 'pending':
        return all.filter((r) => r.status === 'Pending');
      case 'changes':
        return all.filter((r) =>
          ['Extension requested', 'Cancellation requested'].includes(r.status),
        );
      case 'away':
        return all.filter((r) => r.status.toLowerCase() === 'on leave');
      case 'overdue':
        return all.filter((r) => r.status === 'Overdue return');
      default:
        return all;
    }
  });

  protected readonly columns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'request', label: 'Request', value: (r) => `${r.summary} ${r.id}` },
    { key: 'dates', label: 'Dates', value: (r) => this.leaveDateRange(r) },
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

    const res = await this.managerApi.getRequests('leave');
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

  protected canRecordReturn(r: ManagerRequestRecord): boolean {
    const st = r.status.toLowerCase();
    return st === 'on leave' || st === 'overdue return' || st === 'extension requested';
  }

  protected openDecision(req: ManagerRequestRecord, kind: LeaveDecisionKind): void {
    this.selectedRequest.set(null);
    this.decisionKind.set(kind);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.decisionTarget.set(req);
  }

  protected decisionTitle(): string {
    const id = this.decisionTarget()?.id ?? '';
    switch (this.decisionKind()) {
      case 'approveLeave':
        return `Approve ${id}?`;
      case 'rejectLeave':
        return `Reject ${id}?`;
      case 'declineCancel':
        return `Decline cancellation for ${id}?`;
      case 'approveExt':
        return `Approve extension for ${id}?`;
      case 'rejectExt':
        return `Reject extension for ${id}?`;
    }
  }

  protected decisionConfirmLabel(): string {
    switch (this.decisionKind()) {
      case 'approveLeave':
      case 'approveExt':
        return 'Approve';
      case 'declineCancel':
        return 'Decline';
      default:
        return 'Reject';
    }
  }

  protected decisionRemarksRequired(): boolean {
    return ['rejectLeave', 'declineCancel', 'rejectExt'].includes(this.decisionKind());
  }

  protected decisionIsDanger(): boolean {
    return this.decisionRemarksRequired();
  }

  protected async submitDecision(remarks: string): Promise<void> {
    const target = this.decisionTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const kind = this.decisionKind();
    const res =
      kind === 'approveLeave' || kind === 'rejectLeave'
        ? await this.managerApi.decideRequest({
            requestId: target.id,
            decision: kind === 'approveLeave' ? 'Approved' : 'Rejected',
            remarks: remarks || undefined,
          })
        : kind === 'declineCancel'
          ? await this.managerApi.decideLeaveCancellation({
              requestId: target.id,
              approve: false,
              remarks,
            })
          : await this.managerApi.decideLeaveExtension({
              requestId: target.id,
              approve: kind === 'approveExt',
              remarks: remarks || undefined,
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
      this.replaceRow(res.data);
    }
    this.decisionTarget.set(null);
    this.toast.show('Leave decision recorded and student notified.', 'success');
  }

  protected async approveCancellation(req: ManagerRequestRecord): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Approve leave cancellation?',
      message: 'The leave will be cancelled and no mess-off deduction will apply.',
      confirmLabel: 'Approve cancellation',
    });
    if (!ok) {
      return;
    }
    const res = await this.managerApi.decideLeaveCancellation({
      requestId: req.id,
      approve: true,
    });
    if (!res.ok) {
      this.toast.show(res.error || 'Unable to approve cancellation.', res.isPreviewUnavailable ? 'warning' : 'danger');
      return;
    }
    if (res.data) {
      this.replaceRow(res.data);
    }
    this.selectedRequest.set(null);
    this.toast.show('Leave cancelled.', 'success');
  }

  protected openReturnModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.returnForm.reset({
      actualReturnDate: req.extraMeta?.earlyReturnDate || this.todayIso,
      note: '',
    });
    this.returnTarget.set(req);
  }

  protected closeReturnModal(): void {
    if (this.submitting()) {
      return;
    }
    this.returnTarget.set(null);
  }

  protected returnDateError(): string {
    const ctrl = this.returnForm.controls.actualReturnDate;
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'Return date is required.';
    }
    if (ctrl.hasError('futureDate')) {
      return 'Actual return date cannot be in the future.';
    }
    return '';
  }

  protected async submitActualReturn(): Promise<void> {
    const target = this.returnTarget();
    if (!target) {
      return;
    }
    this.returnForm.markAllAsTouched();
    const date = this.returnForm.controls.actualReturnDate.value;
    if (date > this.todayIso) {
      this.returnForm.controls.actualReturnDate.setErrors({ futureDate: true });
      return;
    }
    if (this.returnForm.invalid) {
      return;
    }

    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.managerApi.recordActualReturn({
      requestId: target.id,
      actualReturnDate: date,
      note: this.returnForm.controls.note.value.trim() || undefined,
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
      this.replaceRow(res.data);
    }
    this.returnTarget.set(null);
    this.toast.show('Actual return recorded.', 'success');
  }

  private replaceRow(updated: ManagerRequestRecord): void {
    this.requests.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
  }

  protected leaveDateRange(r: ManagerRequestRecord): string {
    const dep = r.extraMeta?.departureDate || r.leaveMeta?.departureDate;
    const ret = r.extraMeta?.returnDate || r.leaveMeta?.returnDate;
    if (dep && ret) {
      return `${formatDisplayDate(dep, { year: false })} to ${formatDisplayDate(ret, { year: false })}`;
    }
    return '—';
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
