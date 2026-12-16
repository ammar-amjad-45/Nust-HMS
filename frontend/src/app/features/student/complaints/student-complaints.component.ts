import { Component, OnInit, inject, signal } from '@angular/core';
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

const COMPLAINT_CATEGORIES = [
  { value: 'MESS_SERVICE', label: 'Mess service' },
  { value: 'CLEANLINESS', label: 'Cleanliness' },
  { value: 'AMENITIES', label: 'Room & Amenities' },
  { value: 'STAFF_BEHAVIOUR', label: 'Staff behaviour' },
  { value: 'OTHER', label: 'Other (Security / Internet / General)' },
] as const;

const COMPLAINT_STATUSES = ['Submitted', 'Under Review', 'Resolved', 'Closed'] as const;

/**
 * Student Complaints & Feedback module (`/student/complaints`).
 * Supports standard hostel complaints (Hostel Manager) and confidential complaints
 * against the Hostel Manager (strictly visible only to authorized System Admin users).
 */
@Component({
  selector: 'app-student-complaints',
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
      title="Complaints & Feedback"
      subtitle="Submit a hostel complaint or a confidential complaint about the Hostel Manager."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openNewModal()">
          <app-icon name="plus" />
          New complaint
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live complaint records are not loaded in Development Preview mode."
        />
      }

      <app-alert-box
        tone="info"
        title="Confidential complaint handling"
        message="Standard hostel complaints are handled by your Hostel Manager. Confidential complaints about the Hostel Manager are routed exclusively to authorized System Admin accounts and are never visible to your Hostel Manager or Caretakers."
      />

      <section class="stack" style="gap: 8px" aria-label="My complaints">
        <h2>My complaints</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search by ID or category"
          ariaLabel="My complaints"
          noun="complaints"
          emptyIcon="message"
          emptyTitle="No complaints submitted yet"
          emptyDescription="Use New complaint to report an issue or submit confidential feedback."
          (retry)="loadRequests()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('request') {
                <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                  {{ row.summary }}
                </button>
                <span class="sub mono">
                  {{ row.id }}@if (row.complaintMeta?.confidential) { · Confidential }
                </span>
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
      title="New complaint"
      [wide]="true"
      (closed)="closeModal()"
    >
      <form
        id="complaintForm"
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
            label="Complaint type"
            [required]="true"
            [fullWidth]="true"
          >
            <div class="stack" style="gap: 8px" role="radiogroup" aria-label="Complaint routing">
              <label
                class="card p-3 flex items-start gap-2.5 cursor-pointer"
                style="box-shadow: none"
              >
                <input
                  type="radio"
                  name="route"
                  value="hostel"
                  formControlName="route"
                  class="mt-1"
                />
                <span>
                  <strong class="block text-[14px] text-[#142F50]">Hostel complaint</strong>
                  <span class="help">Goes to your Hostel Manager for operational follow-up.</span>
                </span>
              </label>

              <label
                class="card p-3 flex items-start gap-2.5 cursor-pointer"
                style="box-shadow: none"
              >
                <input
                  type="radio"
                  name="route"
                  value="manager"
                  formControlName="route"
                  class="mt-1"
                />
                <span>
                  <strong class="block text-[14px] text-[#142F50]">
                    Complaint about the Hostel Manager
                  </strong>
                  <span class="help">
                    Confidential. Goes to authorized System Admin users only; hidden from the
                    Hostel Manager and Caretakers.
                  </span>
                </span>
              </label>
            </div>
          </app-form-field>

          @if (form.controls.route.value === 'hostel') {
            <app-form-field
              label="Category"
              forId="cmp-cat"
              [required]="true"
              [fullWidth]="true"
              [error]="fieldError('category')"
            >
              <select
                id="cmp-cat"
                class="control"
                formControlName="category"
                [class.is-invalid]="!!fieldError('category')"
              >
                <option value="">Select category</option>
                @for (cat of categories; track cat.value) {
                  <option [value]="cat.value">{{ cat.label }}</option>
                }
              </select>
            </app-form-field>
          } @else {
            <div class="full">
              <app-alert-box
                tone="warning"
                title="Confidential submission"
                message="This complaint will be categorized under Conduct of Hostel Manager and restricted to authorized System Admin accounts."
              />
            </div>
          }

          <app-form-field
            label="Subject"
            forId="cmp-subject"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('subject')"
          >
            <input
              id="cmp-subject"
              type="text"
              class="control"
              maxlength="150"
              formControlName="subject"
              placeholder="Short summary of your complaint"
              [class.is-invalid]="!!fieldError('subject')"
            />
          </app-form-field>

          <app-form-field
            label="Description"
            forId="cmp-desc"
            [required]="true"
            [fullWidth]="true"
            helpText="Up to 600 characters."
            [error]="fieldError('description')"
          >
            <textarea
              id="cmp-desc"
              class="control"
              rows="4"
              maxlength="600"
              formControlName="description"
              placeholder="Provide clear details of the issue"
              [class.is-invalid]="!!fieldError('description')"
            ></textarea>
          </app-form-field>

          <app-form-field
            label="Supporting attachment (optional)"
            forId="cmp-att"
            [fullWidth]="true"
          >
            <app-file-drop-input
              inputId="cmp-att"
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
          form="complaintForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit complaint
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
export class StudentComplaintsComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/complaints');
  protected readonly categories = COMPLAINT_CATEGORIES;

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

  protected readonly form = this.fb.nonNullable.group({
    route: ['hostel' as 'hostel' | 'manager', Validators.required],
    category: [''],
    subject: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(200)]],
    description: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(2000)]],
  });

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    { key: 'request', label: 'Complaint', main: true, value: (r) => `${r.summary} ${r.id}` },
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
      options: COMPLAINT_STATUSES.map((s) => ({ value: s, label: s })),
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

    const res = await this.studentApi.getMyRequests('complaint');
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
    this.form.reset({ route: 'hostel', category: '', subject: '', description: '' });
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

  protected fieldError(name: 'category' | 'subject' | 'description'): string {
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

    const isConfidential = this.form.controls.route.value === 'manager';
    if (!isConfidential && !this.form.controls.category.value) {
      this.form.controls.category.setErrors({ required: true });
      return;
    }
    if (this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitComplaintRequest({
      route: this.form.controls.route.value,
      confidential: isConfidential,
      category: isConfidential ? 'ADMIN_GRIEVANCE' : this.form.controls.category.value,
      subject: this.form.controls.subject.value.trim(),
      description: this.form.controls.description.value.trim(),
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
    this.toast.show('Complaint submitted.', 'success', 'Complaint submitted');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
