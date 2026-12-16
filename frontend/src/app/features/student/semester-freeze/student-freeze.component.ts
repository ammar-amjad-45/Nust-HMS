import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  SelectedFileAttachment,
  StudentRequestRecord,
} from '../../../core/models/student.models';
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
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

const FREEZE_STATUSES = ['Submitted', 'Forwarded to DD Hostels', 'Approved', 'Rejected'] as const;
const SEMESTER_OPTIONS = ['Spring 2027', 'Fall 2027'] as const;

/**
 * Student Semester Freeze module (`/student/freeze`).
 *
 * Finalized policy rules:
 * - Manager reviews and forwards applications to DD Hostels (Manager cannot reject).
 * - DD Hostels makes the final Approved/Rejected decision.
 * - Duplicate active applications (`Submitted` or `Forwarded to DD Hostels`) are prevented.
 */
@Component({
  selector: 'app-student-freeze',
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
      title="Semester Freeze"
      subtitle="Apply to freeze your semester and track forwarding and DD Hostels decision."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="hasInProgressApplication()"
          (click)="openNewModal()"
        >
          <app-icon name="plus" />
          New application
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live semester freeze applications are not loaded in Development Preview mode."
        />
      }

      @if (hasInProgressApplication()) {
        <app-alert-box
          tone="warning"
          title="Application already in progress"
          message="You already have a Semester Freeze application awaiting review or DD Hostels decision."
        />
      }

      <app-alert-box
        tone="info"
        title="Approval workflow"
        message="Your Hostel Manager reviews and forwards your application to DD Hostels (the Manager cannot reject Semester Freeze applications). Final approval or rejection is decided by DD Hostels."
      />

      <section class="stack" style="gap: 8px" aria-label="My semester freeze applications">
        <h2>My applications</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search by ID or semester"
          ariaLabel="My semester freeze applications"
          noun="applications"
          emptyIcon="snow"
          emptyTitle="No semester freeze applications yet"
          emptyDescription="Use New application to submit a semester freeze request."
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

    <app-modal-dialog
      [visible]="modalOpen()"
      title="New semester freeze application"
      [wide]="true"
      (closed)="closeModal()"
    >
      <form
        id="freezeForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="form"
        (ngSubmit)="submit()"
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
            label="Leaving date"
            forId="frz-leaving"
            [required]="true"
            [error]="fieldError('leavingDate')"
          >
            <input
              id="frz-leaving"
              type="date"
              class="control"
              formControlName="leavingDate"
              [class.is-invalid]="!!fieldError('leavingDate')"
            />
          </app-form-field>

          <app-form-field
            label="Expected rejoin date"
            forId="frz-rejoin"
            [required]="true"
            [error]="fieldError('expectedRejoinDate')"
          >
            <input
              id="frz-rejoin"
              type="date"
              class="control"
              formControlName="expectedRejoinDate"
              [class.is-invalid]="!!fieldError('expectedRejoinDate')"
            />
          </app-form-field>

          <app-form-field
            label="Semester to freeze"
            forId="frz-sem"
            [fullWidth]="true"
          >
            <select
              id="frz-sem"
              class="control"
              formControlName="semester"
            >
              <option value="">Select semester (optional)</option>
              @for (sem of semesterOptions; track sem) {
                <option [value]="sem">{{ sem }}</option>
              }
            </select>
          </app-form-field>

          <app-form-field
            label="Reason"
            forId="frz-reason"
            [required]="true"
            [fullWidth]="true"
            helpText="Up to 600 characters."
            [error]="fieldError('reason')"
          >
            <textarea
              id="frz-reason"
              class="control"
              rows="4"
              maxlength="600"
              formControlName="reason"
              placeholder="Explain why you are requesting a semester freeze"
              [class.is-invalid]="!!fieldError('reason')"
            ></textarea>
          </app-form-field>

          <app-form-field
            label="Supporting documents"
            forId="frz-docs"
            [fullWidth]="true"
          >
            <app-file-drop-input
              inputId="frz-docs"
              accept=".pdf,.jpg,.jpeg,.png"
              [files]="attachments()"
              (filesChange)="attachments.set($event)"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancel</button>
        <button
          type="submit"
          form="freezeForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit application
          }
        </button>
      </ng-container>
    </app-modal-dialog>

    <app-request-detail-dialog
      [request]="selectedRequest()"
      (closed)="selectedRequest.set(null)"
    />
  `,
})
export class StudentFreezeComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/freeze');
  protected readonly semesterOptions = SEMESTER_OPTIONS;

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);

  protected readonly modalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);
  protected readonly attachments = signal<readonly SelectedFileAttachment[]>([]);

  protected readonly hasInProgressApplication = computed(() =>
    this.requests().some((r) => ['Submitted', 'Forwarded to DD Hostels'].includes(r.status)),
  );

  protected readonly form = this.fb.nonNullable.group({
    leavingDate: ['', Validators.required],
    expectedRejoinDate: ['', Validators.required],
    semester: [''],
    reason: ['', [Validators.required, Validators.maxLength(600)]],
  });

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    { key: 'request', label: 'Application', main: true, value: (r) => `${r.summary} ${r.id}` },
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
      options: FREEZE_STATUSES.map((s) => ({ value: s, label: s })),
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

    const res = await this.studentApi.getMyRequests('freeze');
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
    if (this.hasInProgressApplication()) {
      return;
    }
    this.form.reset({ leavingDate: '', expectedRejoinDate: '', semester: '', reason: '' });
    this.attachments.set([]);
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.modalOpen.set(true);
  }

  protected closeModal(): void {
    if (this.submitting()) {
      return;
    }
    this.modalOpen.set(false);
  }

  protected fieldError(name: 'leavingDate' | 'expectedRejoinDate' | 'reason'): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('maxlength')) {
      return 'Exceeds maximum allowed length.';
    }
    return '';
  }

  protected async submit(): Promise<void> {
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitFreezeRequest({
      leavingDate: this.form.controls.leavingDate.value,
      expectedRejoinDate: this.form.controls.expectedRejoinDate.value,
      semester: this.form.controls.semester.value || undefined,
      reason: this.form.controls.reason.value.trim(),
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
    this.modalOpen.set(false);
    this.toast.show(
      'Application submitted to your Hostel Manager for forwarding to DD Hostels.',
      'success',
      'Application submitted',
    );
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
