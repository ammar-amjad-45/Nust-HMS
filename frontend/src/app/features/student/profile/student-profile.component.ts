import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import {
  PROFILE_CORRECTION_FIELDS,
  ProfileCorrectionFieldDef,
  SelectedFileAttachment,
  StudentProfile,
  StudentRequestRecord,
} from '../../../core/models/student.models';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { FileDropInputComponent } from '../../../shared/components/file-drop-input/file-drop-input.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

interface ProfileKeyValue {
  readonly label: string;
  readonly value: string;
  readonly mono?: boolean;
}

interface ProfileSectionGroup {
  readonly heading: string;
  readonly fields: readonly ProfileKeyValue[];
}

/**
 * Student My Profile module (`/student/profile`).
 *
 * Finalized policy rules implemented:
 * - Student profile fields are read-only; changes require a correction request.
 * - Ordinary contact/guardian corrections route to the Hostel Manager for review.
 * - Sensitive academic/identity corrections (Full name, Date of birth, CNIC, School,
 *   Programme, Semester) route to System Admin for review.
 * - CMS ID is never editable.
 */
@Component({
  selector: 'app-student-profile',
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
    LoadingSkeletonComponent,
    ErrorStateComponent,
  ],
  template: `
    <app-page-header
      title="My Profile"
      subtitle="Personal, academic, contact, and guardian records are read-only."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openCorrectionModal()">
          <app-icon name="file" />
          Request a correction
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live student profile data is not loaded in Development Preview mode. You can inspect the layout and correction request form, while backend submissions remain disabled."
        />
      }

      <app-alert-box
        tone="info"
        title="How profile corrections are reviewed"
        message="Ordinary contact and guardian corrections are reviewed by your Hostel Manager. Sensitive academic and identity corrections (Full name, Date of birth, CNIC, School, Programme, Semester) require System Admin review. CMS ID cannot be changed."
      />

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="4" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load profile"
            [message]="error()!"
            (retry)="loadProfileData()"
          />
        </section>
      } @else {
        <!-- 4 Profile Information Cards -->
        <div
          class="hms-grid"
          style="grid-template-columns: repeat(auto-fit, minmax(320px, 1fr))"
        >
          @for (group of profileGroups(); track group.heading) {
            <section class="card card-pad stack" [attr.aria-label]="group.heading">
              <h2>{{ group.heading }}</h2>
              <div class="kv" style="grid-template-columns: repeat(auto-fit, minmax(140px, 1fr))">
                @for (item of group.fields; track item.label) {
                  <div>
                    <div class="k">{{ item.label }}</div>
                    <div class="v" [class.mono]="item.mono">{{ item.value }}</div>
                  </div>
                }
              </div>
            </section>
          }
        </div>

        <!-- Correction Requests Table -->
        <section class="stack" style="gap: 8px" aria-labelledby="corr-table-h">
          <div>
            <h2 id="corr-table-h">Correction requests</h2>
            <p class="help">
              Each request shows whether it is an Ordinary (Hostel Manager) or Sensitive (System
              Admin) correction along with reviewer remarks.
            </p>
          </div>

          <app-data-table
            [rows]="correctionRequests()"
            [columns]="columns"
            [searchable]="true"
            searchPlaceholder="Search correction requests"
            ariaLabel="Profile correction requests"
            noun="requests"
            emptyIcon="file"
            emptyTitle="No correction requests"
            emptyDescription="Submitted profile correction requests and their assigned reviewer status will appear here."
          >
            <ng-template #cell let-row let-col="column">
              @switch (col.key) {
                @case ('field') {
                  <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                    {{ row.correctionMeta?.fieldLabel || row.summary }}
                  </button>
                  <span class="sub mono">{{ row.id }}</span>
                }
                @case ('category') {
                  @if (row.correctionMeta?.correctionCategory === 'sensitive') {
                    <app-status-badge label="Sensitive" tone="warning" [small]="true" />
                  } @else {
                    <app-status-badge label="Ordinary" tone="info" [small]="true" />
                  }
                }
                @case ('reviewer') {
                  <span>{{ row.correctionMeta?.assignedReviewer || 'Pending assignment' }}</span>
                }
                @case ('requested') {
                  <span>{{ row.correctionMeta?.requestedValue || '—' }}</span>
                }
                @case ('submitted') {
                  <span>{{ formatDate(row.createdAt) }}</span>
                }
                @case ('status') {
                  <app-status-badge [label]="row.status" [small]="true" />
                }
                @case ('remarks') {
                  <span>{{ row.correctionMeta?.reviewerRemarks || 'Not reviewed yet' }}</span>
                }
              }
            </ng-template>
          </app-data-table>
        </section>
      }
    </div>

    <!-- Request a Profile Correction Modal -->
    <app-modal-dialog
      [visible]="modalOpen()"
      title="Request a profile correction"
      subtitle="CMS ID cannot be modified. Review authority depends on whether the field is Ordinary or Sensitive."
      [wide]="true"
      (closed)="closeCorrectionModal()"
    >
      <form
        id="profileCorrectionForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="form"
        (ngSubmit)="submitCorrection()"
      >
        @if (submitFeedbackError()) {
          <app-alert-box
            [tone]="submitFeedbackIsPreview() ? 'warning' : 'danger'"
            [title]="submitFeedbackIsPreview() ? 'Action unavailable in Development Preview' : 'Submission failed'"
            [message]="submitFeedbackError()!"
          />
        }

        <div class="form-grid">
          <app-form-field
            label="Field to correct"
            forId="corr-field"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('fieldKey')"
          >
            <select
              id="corr-field"
              class="control"
              formControlName="fieldKey"
              [class.is-invalid]="!!fieldError('fieldKey')"
            >
              <option value="">Select a field</option>
              <optgroup label="Ordinary corrections (Hostel Manager review)">
                @for (f of ordinaryFields; track f.key) {
                  <option [value]="f.key">{{ f.label }} ({{ f.group }})</option>
                }
              </optgroup>
              <optgroup label="Sensitive academic &amp; identity corrections (System Admin review)">
                @for (f of sensitiveFields; track f.key) {
                  <option [value]="f.key">{{ f.label }} ({{ f.group }})</option>
                }
              </optgroup>
            </select>
          </app-form-field>

          @if (selectedFieldDef(); as def) {
            <div class="full">
              <app-alert-box
                [tone]="def.category === 'sensitive' ? 'warning' : 'info'"
                [title]="
                  def.category === 'sensitive'
                    ? 'Sensitive academic/identity correction · Reviewed by System Admin'
                    : 'Ordinary profile correction · Reviewed by Hostel Manager'
                "
                [message]="
                  def.category === 'sensitive'
                    ? 'This field is restricted academic or identity data. Your request will be routed to System Admin for verification; Hostel Managers cannot approve sensitive profile changes.'
                    : 'This contact or guardian field is an ordinary profile correction and will be reviewed by your Hostel Manager.'
                "
              />
            </div>

            <app-form-field label="Current recorded value" forId="corr-current">
              <input
                id="corr-current"
                type="text"
                class="control"
                [value]="currentValueForSelectedField()"
                readonly
                disabled
              />
            </app-form-field>
          }

          <app-form-field
            label="Correct value"
            forId="corr-requested"
            [required]="true"
            [fullWidth]="!selectedFieldDef()"
            [error]="fieldError('requestedValue')"
          >
            <input
              id="corr-requested"
              type="text"
              class="control"
              formControlName="requestedValue"
              placeholder="Enter the accurate value"
              [class.is-invalid]="!!fieldError('requestedValue')"
            />
          </app-form-field>

          <app-form-field
            label="Reason"
            forId="corr-reason"
            [required]="true"
            [fullWidth]="true"
            [error]="fieldError('reason')"
          >
            <textarea
              id="corr-reason"
              class="control"
              rows="3"
              formControlName="reason"
              placeholder="Explain why this record needs correction"
              [class.is-invalid]="!!fieldError('reason')"
            ></textarea>
          </app-form-field>

          <app-form-field
            label="Supporting document (optional)"
            forId="corr-docs"
            [fullWidth]="true"
            helpText="Recommended for sensitive academic or identity corrections (e.g. CNIC or official letter)."
          >
            <app-file-drop-input
              inputId="corr-docs"
              accept=".pdf,.jpg,.jpeg,.png"
              [files]="attachments()"
              (filesChange)="attachments.set($event)"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeCorrectionModal()">
          Cancel
        </button>
        <button
          type="submit"
          form="profileCorrectionForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit correction request
          }
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Request Detail Dialog -->
    <app-request-detail-dialog
      [request]="selectedRequest()"
      (closed)="selectedRequest.set(null)"
    />
  `,
})
export class StudentProfileComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/profile');
  protected readonly ordinaryFields = PROFILE_CORRECTION_FIELDS.filter(
    (f) => f.category === 'ordinary',
  );
  protected readonly sensitiveFields = PROFILE_CORRECTION_FIELDS.filter(
    (f) => f.category === 'sensitive',
  );

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly profile = signal<StudentProfile | null>(null);
  protected readonly correctionRequests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);

  protected readonly modalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitFeedbackError = signal<string | null>(null);
  protected readonly submitFeedbackIsPreview = signal(false);
  protected readonly attachments = signal<readonly SelectedFileAttachment[]>([]);
  private readonly selectedFieldKeySignal = signal<string>('');

  protected readonly form = this.fb.nonNullable.group({
    fieldKey: ['', Validators.required],
    requestedValue: ['', [Validators.required, Validators.maxLength(200)]],
    reason: ['', [Validators.required, Validators.maxLength(500)]],
  });

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    {
      key: 'field',
      label: 'Field',
      main: true,
      sortable: true,
      value: (r) => r.correctionMeta?.fieldLabel || r.summary,
    },
    {
      key: 'category',
      label: 'Correction type',
      sortable: true,
      value: (r) =>
        r.correctionMeta?.correctionCategory === 'sensitive' ? 'Sensitive' : 'Ordinary',
    },
    {
      key: 'reviewer',
      label: 'Assigned reviewer',
      sortable: true,
      value: (r) => r.correctionMeta?.assignedReviewer || '',
    },
    {
      key: 'requested',
      label: 'Requested value',
      value: (r) => r.correctionMeta?.requestedValue || '',
    },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      value: (r) => r.status,
    },
    {
      key: 'remarks',
      label: 'Reviewer remarks',
      value: (r) => r.correctionMeta?.reviewerRemarks || 'Not reviewed yet',
    },
  ];

  protected readonly selectedFieldDef = computed<ProfileCorrectionFieldDef | null>(() => {
    const key = this.selectedFieldKeySignal();
    return PROFILE_CORRECTION_FIELDS.find((f) => f.key === key) ?? null;
  });

  protected readonly currentValueForSelectedField = computed(() => {
    const def = this.selectedFieldDef();
    const p = this.profile();
    if (!def || !p) {
      return 'Not loaded';
    }
    const raw = p[def.key];
    if (raw === null || raw === undefined || raw === '') {
      return 'Not recorded';
    }
    if (def.key === 'dateOfBirth') {
      return formatDisplayDate(String(raw));
    }
    return String(raw);
  });

  protected readonly profileGroups = computed<readonly ProfileSectionGroup[]>(() => {
    const p = this.profile();
    const val = (v: string | number | null | undefined): string =>
      v !== null && v !== undefined && String(v).trim().length > 0 ? String(v) : 'Not available';

    return [
      {
        heading: 'Personal information',
        fields: [
          { label: 'Full name', value: val(p?.fullName) },
          { label: 'CMS ID', value: val(p?.cmsId), mono: true },
          {
            label: 'Date of birth',
            value: p?.dateOfBirth ? formatDisplayDate(p.dateOfBirth) : 'Not available',
          },
          { label: 'Gender', value: val(p?.gender) },
          { label: 'CNIC / Identity number', value: val(p?.cnic), mono: true },
        ],
      },
      {
        heading: 'Academic information',
        fields: [
          { label: 'School', value: val(p?.school) },
          { label: 'Programme', value: val(p?.program) },
          { label: 'Semester', value: p?.semester != null ? `Semester ${p.semester}` : 'Not available' },
          { label: 'Batch', value: val(p?.batch) },
        ],
      },
      {
        heading: 'Contact information',
        fields: [
          { label: 'Email address', value: val(p?.email) },
          { label: 'Phone number', value: val(p?.phone) },
          { label: 'Home address', value: val(p?.homeAddress) },
          { label: 'Emergency contact', value: val(p?.emergencyContactName) },
          { label: 'Emergency phone', value: val(p?.emergencyContactPhone) },
        ],
      },
      {
        heading: 'Guardian information',
        fields: [
          { label: 'Guardian name', value: val(p?.guardianName) },
          { label: 'Relationship', value: val(p?.guardianRelation) },
          { label: 'Guardian phone', value: val(p?.guardianPhone) },
          { label: 'Guardian address', value: val(p?.guardianAddress) },
        ],
      },
    ];
  });

  constructor() {
    this.form.controls.fieldKey.valueChanges.subscribe((value) => {
      this.selectedFieldKeySignal.set(value);
      this.submitFeedbackError.set(null);
    });
  }

  ngOnInit(): void {
    void this.loadProfileData();
  }

  protected async loadProfileData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const [profileRes, requestsRes] = await Promise.all([
      this.studentApi.getMyProfile(),
      this.studentApi.getMyRequests('correction'),
    ]);

    this.loading.set(false);

    if (profileRes.isPreviewUnavailable || requestsRes.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.profile.set(null);
      this.correctionRequests.set([]);
      return;
    }

    if (!profileRes.ok) {
      this.error.set(profileRes.error);
      return;
    }

    this.profile.set(profileRes.data);
    this.correctionRequests.set(requestsRes.ok && requestsRes.data ? requestsRes.data : []);
  }

  protected openCorrectionModal(): void {
    this.form.reset({ fieldKey: '', requestedValue: '', reason: '' });
    this.selectedFieldKeySignal.set('');
    this.attachments.set([]);
    this.submitFeedbackError.set(null);
    this.submitFeedbackIsPreview.set(false);
    this.modalOpen.set(true);
  }

  protected closeCorrectionModal(): void {
    if (this.submitting()) {
      return;
    }
    this.modalOpen.set(false);
  }

  protected fieldError(controlName: 'fieldKey' | 'requestedValue' | 'reason'): string {
    const ctrl = this.form.controls[controlName];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('sameValue')) {
      return 'This is already the current recorded value.';
    }
    if (ctrl.hasError('maxlength')) {
      return 'Value exceeds maximum allowed length.';
    }
    return '';
  }

  protected async submitCorrection(): Promise<void> {
    this.submitFeedbackError.set(null);
    this.submitFeedbackIsPreview.set(false);
    this.form.markAllAsTouched();

    const def = this.selectedFieldDef();
    const requested = this.form.controls.requestedValue.value.trim();
    const current = this.currentValueForSelectedField();

    if (def && this.profile() && requested && requested === current) {
      this.form.controls.requestedValue.setErrors({ sameValue: true });
      return;
    }

    if (this.form.invalid || !def) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitProfileCorrection({
      fieldKey: def.key,
      fieldLabel: def.label,
      correctionCategory: def.category,
      assignedReviewer: def.reviewer,
      currentValue: this.profile() ? current : '',
      requestedValue: requested,
      reason: this.form.controls.reason.value.trim(),
      attachments: this.attachments(),
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.submitFeedbackIsPreview.set(true);
      this.submitFeedbackError.set(res.error);
      return;
    }

    if (!res.ok) {
      this.submitFeedbackError.set(res.error);
      return;
    }

    if (res.data) {
      this.correctionRequests.update((list) => [res.data!, ...list]);
    }
    this.modalOpen.set(false);
    this.toast.show(
      `Correction request routed to ${def.reviewer} for review.`,
      'success',
      'Request submitted',
    );
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
