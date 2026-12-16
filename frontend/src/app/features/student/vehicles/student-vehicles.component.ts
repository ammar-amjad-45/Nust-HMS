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

const VEHICLE_STATUSES = ['Pending', 'Approved', 'Rejected'] as const;
const REG_NO_PATTERN = /^[A-Za-z0-9-\s]{3,15}$/;

/**
 * Student Vehicle Management module (`/student/vehicles`).
 */
@Component({
  selector: 'app-student-vehicles',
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
      title="Vehicles"
      subtitle="Register a personal vehicle for hostel parking approval and track its status."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openNewModal()">
          <app-icon name="plus" />
          Register vehicle
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live vehicle registrations are not loaded in Development Preview mode."
        />
      }

      <section class="stack" style="gap: 8px" aria-label="My vehicles">
        <h2>My vehicles</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search by ID or registration number"
          ariaLabel="My vehicles"
          noun="vehicles"
          emptyIcon="car"
          emptyTitle="No vehicles registered yet"
          emptyDescription="Use Register vehicle to submit a vehicle registration request."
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
      title="Register vehicle"
      [wide]="true"
      (closed)="closeModal()"
    >
      <form
        id="vehicleForm"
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
            label="Vehicle type"
            forId="veh-type"
            [required]="true"
            [error]="fieldError('vehicleType')"
          >
            <select
              id="veh-type"
              class="control"
              formControlName="vehicleType"
              [class.is-invalid]="!!fieldError('vehicleType')"
            >
              <option value="Motorcycle">Motorcycle</option>
              <option value="Car">Car</option>
              <option value="Bicycle">Bicycle</option>
              <option value="Other">Other</option>
            </select>
          </app-form-field>

          <app-form-field
            label="Registration number"
            forId="veh-reg"
            [required]="true"
            [error]="fieldError('registrationNumber')"
          >
            <input
              id="veh-reg"
              type="text"
              class="control mono"
              formControlName="registrationNumber"
              placeholder="e.g. ICT-AB-213"
              [class.is-invalid]="!!fieldError('registrationNumber')"
            />
          </app-form-field>

          <app-form-field
            label="Make and model"
            forId="veh-make"
            [required]="true"
            [error]="fieldError('makeAndModel')"
          >
            <input
              id="veh-make"
              type="text"
              class="control"
              formControlName="makeAndModel"
              placeholder="e.g. Honda CD 70"
              [class.is-invalid]="!!fieldError('makeAndModel')"
            />
          </app-form-field>

          <app-form-field
            label="Colour"
            forId="veh-colour"
            [required]="true"
            [error]="fieldError('colour')"
          >
            <input
              id="veh-colour"
              type="text"
              class="control"
              formControlName="colour"
              placeholder="e.g. Black"
              [class.is-invalid]="!!fieldError('colour')"
            />
          </app-form-field>

          <app-form-field
            label="Ownership information"
            forId="veh-owner"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('ownershipInfo')"
          >
            <input
              id="veh-owner"
              type="text"
              class="control"
              formControlName="ownershipInfo"
              placeholder="e.g. Registered in student's or father's name"
              [class.is-invalid]="!!fieldError('ownershipInfo')"
            />
          </app-form-field>

          <app-form-field
            label="Supporting information"
            forId="veh-info"
            [fullWidth]="true"
          >
            <textarea
              id="veh-info"
              class="control"
              rows="2"
              formControlName="supportingInfo"
              placeholder="Owner, purpose, parking needs"
            ></textarea>
          </app-form-field>

          <app-form-field
            label="Registration or licence documents"
            forId="veh-docs"
            [fullWidth]="true"
          >
            <app-file-drop-input
              inputId="veh-docs"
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
          form="vehicleForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit registration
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
export class StudentVehiclesComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/vehicles');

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
    vehicleType: ['Motorcycle' as 'Motorcycle' | 'Car' | 'Bicycle' | 'Other', Validators.required],
    registrationNumber: ['', [Validators.required, Validators.pattern(REG_NO_PATTERN)]],
    makeAndModel: ['', [Validators.required, Validators.maxLength(80)]],
    colour: ['', [Validators.required, Validators.maxLength(40)]],
    ownershipInfo: ['', [Validators.required, Validators.maxLength(160)]],
    supportingInfo: ['', Validators.maxLength(300)],
  });

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    { key: 'request', label: 'Vehicle', main: true, value: (r) => `${r.summary} ${r.id}` },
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
      options: VEHICLE_STATUSES.map((s) => ({ value: s, label: s })),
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

    const res = await this.studentApi.getMyRequests('vehicle');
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
      vehicleType: 'Motorcycle',
      registrationNumber: '',
      makeAndModel: '',
      colour: '',
      ownershipInfo: '',
      supportingInfo: '',
    });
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

  protected fieldError(
    name: 'vehicleType' | 'registrationNumber' | 'makeAndModel' | 'colour' | 'ownershipInfo',
  ): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('pattern')) {
      return 'Use 3 to 15 letters, numbers, spaces, or hyphens only.';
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
    const res = await this.studentApi.submitVehicleRequest({
      vehicleType: this.form.controls.vehicleType.value,
      registrationNumber: this.form.controls.registrationNumber.value.trim().toUpperCase(),
      makeAndModel: this.form.controls.makeAndModel.value.trim(),
      colour: this.form.controls.colour.value.trim(),
      ownershipInfo: this.form.controls.ownershipInfo.value.trim(),
      supportingInfo: this.form.controls.supportingInfo.value.trim() || undefined,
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
    this.toast.show('Vehicle registration submitted for review.', 'success', 'Request submitted');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
