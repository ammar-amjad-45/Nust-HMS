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

const MAINTENANCE_CATEGORIES = [
  { value: 'ELECTRICAL', label: 'Electrical' },
  { value: 'PLUMBING', label: 'Plumbing' },
  { value: 'FURNITURE', label: 'Furniture & Carpentry' },
  { value: 'CLEANING', label: 'Cleaning' },
  { value: 'OTHER', label: 'Other (Internet / General)' },
] as const;

const MAINTENANCE_STATUSES = ['Pending', 'Assigned', 'In Progress', 'Completed'] as const;

/**
 * Student Maintenance Requests module (`/student/maintenance`).
 */
@Component({
  selector: 'app-student-maintenance',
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
      title="Maintenance"
      subtitle="Report electrical, plumbing, furniture, internet, or common-area issues."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openNewModal()">
          <app-icon name="plus" />
          New maintenance request
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live maintenance requests are not loaded in Development Preview mode."
        />
      }

      <section class="stack" style="gap: 8px" aria-label="My maintenance requests">
        <h2>My maintenance requests</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search by ID, category, or location"
          ariaLabel="My maintenance requests"
          noun="requests"
          emptyIcon="wrench"
          emptyTitle="No maintenance requests yet"
          emptyDescription="Use New maintenance request to report an issue in your room or hostel."
          (retry)="loadData()"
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
      title="New maintenance request"
      [wide]="true"
      (closed)="closeModal()"
    >
      <form
        id="maintenanceForm"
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
            label="Category"
            forId="maint-cat"
            [required]="true"
            [error]="fieldError('category')"
          >
            <select
              id="maint-cat"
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

          <app-form-field
            label="Location"
            forId="maint-loc"
            [required]="true"
            helpText="Your room is pre-filled when available. Change it for a common area."
            [error]="fieldError('location')"
          >
            <input
              id="maint-loc"
              type="text"
              class="control"
              formControlName="location"
              placeholder="e.g. Room 204 or 2nd Floor Washroom"
              [class.is-invalid]="!!fieldError('location')"
            />
          </app-form-field>

          <app-form-field
            label="Description"
            forId="maint-desc"
            [required]="true"
            [fullWidth]="true"
            helpText="Up to 400 characters."
            [error]="fieldError('description')"
          >
            <textarea
              id="maint-desc"
              class="control"
              rows="3"
              maxlength="400"
              formControlName="description"
              placeholder="Describe the issue clearly"
              [class.is-invalid]="!!fieldError('description')"
            ></textarea>
          </app-form-field>

          <app-form-field
            label="Photo (optional)"
            forId="maint-photo"
            [fullWidth]="true"
          >
            <app-file-drop-input
              inputId="maint-photo"
              accept=".jpg,.jpeg,.png"
              promptText="Choose photo(s) to attach"
              hintText="JPG or PNG"
              [files]="photos()"
              (filesChange)="photos.set($event)"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancel</button>
        <button
          type="submit"
          form="maintenanceForm"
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
export class StudentMaintenanceComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/maintenance');
  protected readonly categories = MAINTENANCE_CATEGORIES;

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);
  protected readonly defaultRoomLocation = signal('');

  protected readonly modalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);
  protected readonly photos = signal<readonly SelectedFileAttachment[]>([]);

  protected readonly form = this.fb.nonNullable.group({
    category: ['', Validators.required],
    location: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(200)]],
    description: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(2000)]],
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
      options: MAINTENANCE_STATUSES.map((s) => ({ value: s, label: s })),
      predicate: (row, selected) => row.status.toLowerCase() === selected.toLowerCase(),
    },
  ];

  ngOnInit(): void {
    void this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const [reqRes, profRes] = await Promise.all([
      this.studentApi.getMyRequests('maintenance'),
      this.studentApi.getMyProfile(),
    ]);

    this.loading.set(false);

    if (reqRes.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.requests.set([]);
      return;
    }
    if (!reqRes.ok) {
      this.error.set(reqRes.error);
      return;
    }

    this.requests.set(reqRes.data ?? []);
    if (profRes.ok && profRes.data?.roomNumber) {
      this.defaultRoomLocation.set(`Room ${profRes.data.roomNumber}`);
    }
  }

  protected openNewModal(): void {
    this.form.reset({
      category: '',
      location: this.defaultRoomLocation(),
      description: '',
    });
    this.photos.set([]);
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

  protected fieldError(name: 'category' | 'location' | 'description'): string {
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
    const res = await this.studentApi.submitMaintenanceRequest({
      category: this.form.controls.category.value,
      location: this.form.controls.location.value.trim(),
      description: this.form.controls.description.value.trim(),
      photos: this.photos(),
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
    this.toast.show('Maintenance request submitted.', 'success', 'Request submitted');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
