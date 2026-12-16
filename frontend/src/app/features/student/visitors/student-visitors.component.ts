import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { StudentRequestRecord } from '../../../core/models/student.models';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate, getTodayPktIso } from '../../../shared/utilities/date-format.util';

const VISITOR_RELATIONSHIPS = [
  'Father',
  'Mother',
  'Brother',
  'Sister',
  'Guardian',
  'Other relative',
  'Family friend',
] as const;

const VISITOR_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;

/**
 * Student Visitor Requests module (`/student/visitors`).
 *
 * Finalized policy rules implemented:
 * - Retains required Relationship field from the approved prototype; no unapproved extra fields added.
 * - Clearly states visitor approval grants university campus entry permission only, not hostel entry.
 */
@Component({
  selector: 'app-student-visitors',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
    RequestDetailDialogComponent,
  ],
  template: `
    <app-page-header
      title="Visitors"
      subtitle="Request university campus entry permission for a visitor."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openNewModal()">
          <app-icon name="plus" />
          New visitor request
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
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
        message="Approved visitor requests grant university campus entry permission only and do not permit entry inside hostel residential areas."
      />

      <section class="stack" style="gap: 8px" aria-label="My visitor requests">
        <h2>My visitor requests</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search by ID or visitor name"
          ariaLabel="My visitor requests"
          noun="requests"
          emptyIcon="visitor"
          emptyTitle="No visitor requests yet"
          emptyDescription="Use New visitor request to request campus entry for a visitor."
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
      title="New visitor request"
      subtitle="Approval grants university campus entry only, not hostel entry."
      [wide]="true"
      (closed)="closeModal()"
    >
      <form
        id="visitorForm"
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
            label="Visitor name"
            forId="vis-name"
            [required]="true"
            [error]="fieldError('visitorName')"
          >
            <input
              id="vis-name"
              type="text"
              class="control"
              autocomplete="off"
              formControlName="visitorName"
              placeholder="Full name of visitor"
              [class.is-invalid]="!!fieldError('visitorName')"
            />
          </app-form-field>

          <app-form-field
            label="Relationship"
            forId="vis-rel"
            [required]="true"
            [error]="fieldError('relationship')"
          >
            <select
              id="vis-rel"
              class="control"
              formControlName="relationship"
              [class.is-invalid]="!!fieldError('relationship')"
            >
              <option value="">Select relationship</option>
              @for (rel of relationships; track rel) {
                <option [value]="rel">{{ rel }}</option>
              }
            </select>
          </app-form-field>

          <app-form-field
            label="Visitor CNIC"
            forId="vis-cnic"
            [required]="true"
            [error]="fieldError('visitorCnic')"
          >
            <input
              id="vis-cnic"
              type="text"
              class="control mono"
              autocomplete="off"
              formControlName="visitorCnic"
              placeholder="e.g. 35202-1234567-1"
              [class.is-invalid]="!!fieldError('visitorCnic')"
            />
          </app-form-field>

          <app-form-field
            label="Visitor phone"
            forId="vis-phone"
            [required]="true"
            [error]="fieldError('visitorPhone')"
          >
            <input
              id="vis-phone"
              type="tel"
              class="control"
              autocomplete="off"
              formControlName="visitorPhone"
              placeholder="e.g. +92-300-1234567"
              [class.is-invalid]="!!fieldError('visitorPhone')"
            />
          </app-form-field>

          <app-form-field
            label="Visit date"
            forId="vis-date"
            [required]="true"
            [error]="fieldError('visitDate')"
          >
            <input
              id="vis-date"
              type="date"
              class="control"
              [min]="todayIso"
              formControlName="visitDate"
              [class.is-invalid]="!!fieldError('visitDate')"
            />
          </app-form-field>

          <app-form-field
            label="Expected arrival time"
            forId="vis-time"
            [required]="true"
            [error]="fieldError('expectedArrivalTime')"
          >
            <input
              id="vis-time"
              type="time"
              class="control"
              formControlName="expectedArrivalTime"
              [class.is-invalid]="!!fieldError('expectedArrivalTime')"
            />
          </app-form-field>

          <app-form-field
            label="Purpose"
            forId="vis-purpose"
            [required]="true"
            [fullWidth]="true"
            helpText="Up to 200 characters."
            [error]="fieldError('purpose')"
          >
            <textarea
              id="vis-purpose"
              class="control"
              rows="3"
              maxlength="200"
              formControlName="purpose"
              placeholder="Reason for campus visit"
              [class.is-invalid]="!!fieldError('purpose')"
            ></textarea>
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancel</button>
        <button
          type="submit"
          form="visitorForm"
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

    <app-request-detail-dialog
      [request]="selectedRequest()"
      (closed)="selectedRequest.set(null)"
    />
  `,
})
export class StudentVisitorsComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/visitors');
  protected readonly relationships = VISITOR_RELATIONSHIPS;
  protected readonly todayIso = getTodayPktIso();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);

  protected readonly modalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    visitorName: ['', [Validators.required, Validators.maxLength(120)]],
    visitorCnic: ['', [Validators.required, Validators.maxLength(20)]],
    visitorPhone: ['', [Validators.required, Validators.maxLength(30)]],
    relationship: ['', Validators.required],
    visitDate: ['', Validators.required],
    expectedArrivalTime: ['', Validators.required],
    purpose: ['', [Validators.required, Validators.maxLength(200)]],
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
      options: VISITOR_STATUSES.map((s) => ({ value: s, label: s })),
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

    const res = await this.studentApi.getMyRequests('visitor');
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
    this.form.reset({
      visitorName: '',
      visitorCnic: '',
      visitorPhone: '',
      relationship: '',
      visitDate: '',
      expectedArrivalTime: '',
      purpose: '',
    });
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

  protected fieldError(
    name:
      | 'visitorName'
      | 'visitorCnic'
      | 'visitorPhone'
      | 'relationship'
      | 'visitDate'
      | 'expectedArrivalTime'
      | 'purpose',
  ): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('pastDate')) {
      return 'Choose today or a later date.';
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

    const date = this.form.controls.visitDate.value;
    if (date && date < this.todayIso) {
      this.form.controls.visitDate.setErrors({ pastDate: true });
      return;
    }
    if (this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitVisitorRequest({
      visitorName: this.form.controls.visitorName.value.trim(),
      visitorCnic: this.form.controls.visitorCnic.value.trim(),
      visitorPhone: this.form.controls.visitorPhone.value.trim(),
      relationship: this.form.controls.relationship.value,
      visitDate: date,
      expectedArrivalTime: this.form.controls.expectedArrivalTime.value,
      purpose: this.form.controls.purpose.value.trim(),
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
    this.toast.show('Visitor request submitted to your Hostel Manager.', 'success', 'Request submitted');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
