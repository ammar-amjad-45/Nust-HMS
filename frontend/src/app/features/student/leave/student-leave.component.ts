import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  SelectedFileAttachment,
  StudentRequestRecord,
} from '../../../core/models/student.models';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { FileDropInputComponent } from '../../../shared/components/file-drop-input/file-drop-input.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import {
  addDaysToIso,
  formatDisplayDate,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

const LEAVE_STATUSES = [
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
 * Student Leave & Out-pass module (`/student/leave`).
 * Supports new leave applications with overlap/date validation, finalized mess-off policy notice,
 * and follow-up workflows (cancel pending, request cancellation, request extension, report early return).
 */
@Component({
  selector: 'app-student-leave',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
    FileDropInputComponent,
    RequestDetailDialogComponent,
  ],
  template: `
    <app-page-header
      title="Leave & Out-pass"
      subtitle="Apply for hostel leave, request extensions, or report an early return."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openNewModal()">
          <app-icon name="plus" />
          New leave request
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live leave records are not loaded in Development Preview mode. Form validation can be inspected while backend submissions remain disabled."
        />
      }

      <app-alert-box
        tone="info"
        title="Leave &amp; automatic mess-off policy"
        message="Hostel Manager/Caretaker reviews leave applications. Approved leave automatically qualifies for mess-off calculated by the backend: only complete intervening days away count (departure and return dates are excluded), capped at 12 cumulative days per calendar month. Cross-month leave days are allocated to their respective months, and early returns or approved extensions recalculate deductions."
      />

      <section class="stack" style="gap: 8px" aria-label="My leave requests">
        <h2>My leave requests</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search by ID or destination"
          ariaLabel="My leave requests"
          noun="requests"
          emptyIcon="door"
          emptyTitle="No leave requests yet"
          emptyDescription="Use New leave request to submit a leave or out-pass application."
          (retry)="loadRequests()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('request') {
                <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                  {{ row.summary }}
                </button>
                <span class="sub mono">{{ row.id }}</span>
              }
              @case ('submitted') {
                <span>{{ formatDate(row.createdAt) }}</span>
              }
              @case ('updated') {
                <span>{{ row.latestUpdateText }}</span>
              }
              @case ('status') {
                <app-status-badge [label]="row.status" [small]="true" />
              }
            }
          </ng-template>
        </app-data-table>
      </section>
    </div>

    <!-- New Leave Request Modal -->
    <app-modal-dialog
      [visible]="newModalOpen()"
      title="New leave request"
      subtitle="Submit your departure date, expected return date, destination, and reason."
      [wide]="true"
      (closed)="closeNewModal()"
    >
      <form
        id="newLeaveForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="newForm"
        (ngSubmit)="submitNewLeave()"
      >
        @if (submitError()) {
          <app-alert-box
            [tone]="submitIsPreview() ? 'warning' : 'danger'"
            [title]="submitIsPreview() ? 'Action unavailable in Development Preview' : 'Submission failed'"
            [message]="submitError()!"
          />
        }

        <div class="form-grid">
          <app-form-field
            label="Departure date"
            forId="leave-dep"
            [required]="true"
            [error]="newFieldError('departureDate')"
          >
            <input
              id="leave-dep"
              type="date"
              class="control"
              [min]="todayIso"
              formControlName="departureDate"
              [class.is-invalid]="!!newFieldError('departureDate')"
            />
          </app-form-field>

          <app-form-field
            label="Expected return date"
            forId="leave-ret"
            [required]="true"
            [error]="newFieldError('returnDate')"
          >
            <input
              id="leave-ret"
              type="date"
              class="control"
              [min]="tomorrowIso"
              formControlName="returnDate"
              [class.is-invalid]="!!newFieldError('returnDate')"
            />
          </app-form-field>

          <app-form-field
            label="Destination"
            forId="leave-dest"
            [required]="true"
            [fullWidth]="true"
            [error]="newFieldError('destination')"
          >
            <input
              id="leave-dest"
              type="text"
              class="control"
              formControlName="destination"
              placeholder="City or address"
              [class.is-invalid]="!!newFieldError('destination')"
            />
          </app-form-field>

          <app-form-field
            label="Reason"
            forId="leave-reason"
            [required]="true"
            [fullWidth]="true"
            helpText="Up to 300 characters."
            [error]="newFieldError('reason')"
          >
            <textarea
              id="leave-reason"
              class="control"
              rows="3"
              maxlength="300"
              formControlName="reason"
              placeholder="Reason for leave"
              [class.is-invalid]="!!newFieldError('reason')"
            ></textarea>
          </app-form-field>

          <app-form-field
            label="Supporting documents (optional)"
            forId="leave-docs"
            [fullWidth]="true"
          >
            <app-file-drop-input
              inputId="leave-docs"
              accept=".pdf,.jpg,.jpeg,.png"
              [files]="attachments()"
              (filesChange)="attachments.set($event)"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeNewModal()">Cancel</button>
        <button
          type="submit"
          form="newLeaveForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit request
          }
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Request Detail Dialog with Leave Actions -->
    <app-request-detail-dialog
      [request]="selectedRequest()"
      (closed)="selectedRequest.set(null)"
    >
      <ng-container actions>
        @if (selectedRequest()?.leaveMeta; as meta) {
          @if (meta.canCancelImmediately) {
            <button
              type="button"
              class="btn btn-danger-outline"
              (click)="onCancelPending(selectedRequest()!)"
            >
              Cancel request
            </button>
          }
          @if (meta.canRequestCancellation) {
            <button
              type="button"
              class="btn btn-danger-outline"
              (click)="openFollowUp('cancel', selectedRequest()!)"
            >
              Request cancellation
            </button>
          }
          @if (meta.canRequestExtension) {
            <button
              type="button"
              class="btn btn-secondary"
              (click)="openFollowUp('extension', selectedRequest()!)"
            >
              Request extension
            </button>
          }
          @if (meta.canReportEarlyReturn) {
            <span class="help text-xs">
              Returning early? Please report in person to your Hostel Manager so they can record
              your official return date and update mess-off days.
            </span>
          }
        }
      </ng-container>
    </app-request-detail-dialog>

    <!-- Follow-up Action Modal (Cancellation request / Extension / Early return) -->
    <app-modal-dialog
      [visible]="followUpKind() !== null"
      [title]="followUpTitle()"
      (closed)="followUpKind.set(null)"
    >
      <form
        id="leaveFollowUpForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="followUpForm"
        (ngSubmit)="submitFollowUp()"
      >
        @if (followUpError()) {
          <app-alert-box tone="danger" title="Unable to complete action" [message]="followUpError()!" />
        }

        @if (followUpKind() === 'extension') {
          <app-form-field
            label="New return date"
            forId="leave-fu-date"
            [required]="true"
          >
            <input
              id="leave-fu-date"
              type="date"
              class="control"
              formControlName="targetDate"
            />
          </app-form-field>
        }

        <app-form-field
          label="Reason"
          forId="leave-fu-reason"
          [required]="true"
        >
          <textarea
            id="leave-fu-reason"
            class="control"
            rows="3"
            formControlName="reason"
          ></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="followUpKind.set(null)">
          Cancel
        </button>
        <button
          type="submit"
          form="leaveFollowUpForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          Send request
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class StudentLeaveComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/leave');
  protected readonly todayIso = getTodayPktIso();
  protected readonly tomorrowIso = addDaysToIso(this.todayIso, 1);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);

  protected readonly newModalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);
  protected readonly attachments = signal<readonly SelectedFileAttachment[]>([]);

  protected readonly followUpKind = signal<'cancel' | 'extension' | null>(null);
  protected readonly followUpTarget = signal<StudentRequestRecord | null>(null);
  protected readonly followUpError = signal<string | null>(null);

  protected readonly newForm = this.fb.nonNullable.group({
    departureDate: ['', Validators.required],
    returnDate: ['', Validators.required],
    destination: ['', [Validators.required, Validators.maxLength(150)]],
    reason: ['', [Validators.required, Validators.maxLength(300)]],
  });

  protected readonly followUpForm = this.fb.nonNullable.group({
    targetDate: [''],
    reason: [''],
  });

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    { key: 'request', label: 'Request', main: true, value: (r) => `${r.summary} ${r.id}` },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    { key: 'updated', label: 'Last update', value: (r) => r.latestUpdateText },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
  ];

  protected readonly filters: readonly TableFilter<StudentRequestRecord>[] = [
    {
      key: 'status',
      label: 'Status',
      options: LEAVE_STATUSES.map((s) => ({ value: s, label: s })),
      predicate: (row, selected) => row.status.toLowerCase() === selected.toLowerCase(),
    },
  ];

  ngOnInit(): void {
    void this.loadRequests();
  }

  protected async loadRequests(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.studentApi.getMyRequests('leave');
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

  protected openNewModal(): void {
    this.newForm.reset({ departureDate: '', returnDate: '', destination: '', reason: '' });
    this.attachments.set([]);
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.newModalOpen.set(true);
  }

  protected closeNewModal(): void {
    if (this.submitting()) {
      return;
    }
    this.newModalOpen.set(false);
  }

  protected newFieldError(
    name: 'departureDate' | 'returnDate' | 'destination' | 'reason',
  ): string {
    const ctrl = this.newForm.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('pastDate')) {
      return 'Departure date cannot be in the past.';
    }
    if (ctrl.hasError('returnOrder')) {
      return 'Return date must be after the departure date.';
    }
    if (ctrl.hasError('overlap')) {
      return `Overlaps with existing leave request ${ctrl.getError('overlap')}.`;
    }
    if (ctrl.hasError('maxlength')) {
      return 'Exceeds maximum allowed length.';
    }
    return '';
  }

  protected async submitNewLeave(): Promise<void> {
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.newForm.markAllAsTouched();

    const dep = this.newForm.controls.departureDate.value;
    const ret = this.newForm.controls.returnDate.value;

    if (dep && dep < this.todayIso) {
      this.newForm.controls.departureDate.setErrors({ pastDate: true });
      return;
    }
    if (dep && ret && ret <= dep) {
      this.newForm.controls.returnDate.setErrors({ returnOrder: true });
      return;
    }

    const clash = this.requests().find(
      (r) =>
        r.isOpen &&
        r.leaveMeta &&
        dep < r.leaveMeta.returnDate &&
        ret > r.leaveMeta.departureDate,
    );
    if (clash) {
      this.newForm.controls.departureDate.setErrors({ overlap: clash.id });
      return;
    }

    if (this.newForm.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitLeaveRequest({
      departureDate: dep,
      returnDate: ret,
      destination: this.newForm.controls.destination.value.trim(),
      reason: this.newForm.controls.reason.value.trim(),
      attachments: this.attachments(),
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.submitIsPreview.set(true);
      this.submitError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.submitError.set(res.error);
      return;
    }
    if (res.data) {
      this.requests.update((list) => [res.data!, ...list]);
    }
    this.newModalOpen.set(false);
    this.toast.show('Leave request submitted to your Hostel Manager.', 'success', 'Request submitted');
  }

  protected async onCancelPending(req: StudentRequestRecord): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Cancel this leave request?',
      message: 'A pending leave request is cancelled immediately.',
      confirmLabel: 'Cancel request',
      cancelLabel: 'Keep request',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    const res = await this.studentApi.cancelLeaveRequest({
      requestId: req.id,
      reason: 'Cancelled by student',
    });
    if (!res.ok) {
      this.toast.show(res.error || 'Unable to cancel request.', res.isPreviewUnavailable ? 'warning' : 'danger');
      return;
    }
    if (res.data) {
      this.replaceRequest(res.data);
    }
    this.selectedRequest.set(null);
    this.toast.show('Leave request cancelled.', 'success');
  }

  protected openFollowUp(
    kind: 'cancel' | 'extension',
    req: StudentRequestRecord,
  ): void {
    this.selectedRequest.set(null);
    this.followUpTarget.set(req);
    this.followUpKind.set(kind);
    this.followUpError.set(null);
    this.followUpForm.reset({
      targetDate:
        kind === 'extension' && req.leaveMeta
          ? addDaysToIso(req.leaveMeta.returnDate, 1)
          : this.todayIso,
      reason: '',
    });
  }

  protected followUpTitle(): string {
    switch (this.followUpKind()) {
      case 'cancel':
        return 'Request leave cancellation';
      case 'extension':
        return 'Request leave extension';
      default:
        return '';
    }
  }

  protected async submitFollowUp(): Promise<void> {
    const kind = this.followUpKind();
    const target = this.followUpTarget();
    if (!kind || !target) {
      return;
    }
    this.followUpError.set(null);
    const reason = this.followUpForm.controls.reason.value.trim();
    const targetDate = this.followUpForm.controls.targetDate.value;

    if (!reason) {
      this.followUpError.set('Please provide a reason.');
      return;
    }
    if (kind === 'extension' && !targetDate) {
      this.followUpError.set('Please choose a date.');
      return;
    }

    this.submitting.set(true);
    const res =
      kind === 'cancel'
        ? await this.studentApi.cancelLeaveRequest({ requestId: target.id, reason })
        : await this.studentApi.requestLeaveExtension({
            requestId: target.id,
            newReturnDate: targetDate,
            reason,
          });
    this.submitting.set(false);

    if (!res.ok) {
      this.followUpError.set(res.error);
      return;
    }
    if (res.data) {
      this.replaceRequest(res.data);
    }
    this.followUpKind.set(null);
    this.toast.show('Request sent to your Hostel Manager.', 'success');
  }

  private replaceRequest(updated: StudentRequestRecord): void {
    this.requests.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
