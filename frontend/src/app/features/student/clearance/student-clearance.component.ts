import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { StudentProfile, StudentRequestRecord } from '../../../core/models/student.models';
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
import {
  formatDisplayDate,
  formatDisplayDateTime,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

const CLEARANCE_REASONS = [
  'Degree completed',
  'Semester Freeze',
  'Moving off campus',
  'Leaving the university',
  'Other',
] as const;

const CLEARANCE_STATUSES = ['Awaiting checks', 'Completed'] as const;

/**
 * Student Hostel Clearance module (`/student/clearance`).
 *
 * Finalized policy rules implemented:
 * - Tracks all three required departmental checks:
 *   1. Hostel Manager: room, key, and vacating check
 *   2. Mess Department: outstanding mess bills check
 *   3. Accounts Department: other university financial obligations check
 * - Manager completes final clearance only after all three checks are approved.
 * - Requires an allocated bed and explicit bed-release acknowledgment to initiate.
 */
@Component({
  selector: 'app-student-clearance',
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
      title="Hostel Clearance"
      subtitle="Initiate hostel vacating clearance and track all three departmental checks."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="cannotCreateReason() !== null"
          (click)="openNewModal()"
        >
          <app-icon name="plus" />
          Request clearance
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live clearance requests and departmental check records are not loaded in Development Preview mode."
        />
      }

      @if (cannotCreateReason(); as reason) {
        <p class="help m-0">{{ reason }}</p>
      }

      <!-- Active / Latest Clearance Tracker Card -->
      @if (latestClearance(); as clr) {
        @if (clr.clearanceMeta; as meta) {
          <section class="card card-pad stack" aria-labelledby="clr-active-h">
            <div class="card-head">
              <div>
                <h2 id="clr-active-h">
                  Current clearance · <span class="mono">{{ clr.id }}</span>
                </h2>
                <p class="help">
                  Requested {{ formatDate(clr.createdAt) }} · vacating
                  {{ formatDate(meta.vacateDate) }}
                </p>
              </div>
              <app-status-badge [label]="clr.status" />
            </div>

            <div>
              @for (chk of meta.checks; track chk.department) {
                <div class="list-row">
                  <div class="flex-1 min-w-0">
                    <div class="font-semibold text-[#142F50]">{{ chk.label }}</div>
                    <div class="help">
                      @if (chk.decidedBy) {
                        {{ chk.decidedBy }}@if (chk.decidedAt) { · {{ formatDateTime(chk.decidedAt) }} }
                      } @else {
                        Waiting for departmental approval
                      }
                      @if (chk.note) {
                        · {{ chk.note }}
                      }
                    </div>
                  </div>
                  <app-status-badge [label]="chk.status" />
                </div>
              }
            </div>

            @if (clr.status === 'Completed' && meta.certificateReference) {
              <app-alert-box
                tone="success"
                [title]="'Clearance certificate reference: ' + meta.certificateReference"
                message="Final clearance completed by your Hostel Manager after all three departmental checks were approved. Your bed has been released."
              />
              <div>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  (click)="copyCertificate(meta.certificateReference)"
                >
                  <app-icon name="copy" size="sm" />
                  Copy certificate reference
                </button>
              </div>
            } @else {
              <app-alert-box
                tone="info"
                title="Pending departmental approvals"
                message="Your Hostel Manager completes final hostel clearance only after Hostel Manager (room, key, and vacating), Mess Department, and Accounts Department checks are all approved."
              />
            }
          </section>
        }
      } @else {
        <app-alert-box
          tone="info"
          title="Three departmental checks required"
          message="Hostel clearance requires approval from your Hostel Manager (room, keys, and vacating), Mess Department (outstanding mess bills), and Accounts Department (other university financial obligations). Your Hostel Manager completes final clearance after all three checks pass."
        />
      }

      <!-- Clearance History Table -->
      <section class="stack" style="gap: 8px" aria-label="Clearance history">
        <h2>Clearance history</h2>
        <app-data-table
          [rows]="requests()"
          [columns]="columns"
          [filters]="filters"
          [loading]="loading()"
          [error]="error()"
          searchPlaceholder="Search clearance records"
          ariaLabel="Hostel clearance history"
          noun="records"
          emptyIcon="clipcheck"
          emptyTitle="No clearance requests yet"
          emptyDescription="Initiated hostel clearance requests and departmental check statuses appear here."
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
      title="Request hostel clearance"
      subtitle="Three checks are required: Hostel Manager, Mess Department, and Accounts Department."
      [wide]="true"
      (closed)="closeModal()"
    >
      <form
        id="clearanceForm"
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
            label="Intended vacating date"
            forId="clr-date"
            [required]="true"
            [error]="fieldError('vacateDate')"
          >
            <input
              id="clr-date"
              type="date"
              class="control"
              [min]="todayIso"
              formControlName="vacateDate"
              [class.is-invalid]="!!fieldError('vacateDate')"
            />
          </app-form-field>

          <app-form-field
            label="Reason"
            forId="clr-reason"
            [required]="true"
            [error]="fieldError('reason')"
          >
            <select
              id="clr-reason"
              class="control"
              formControlName="reason"
              [class.is-invalid]="!!fieldError('reason')"
            >
              <option value="">Select reason</option>
              @for (reason of reasons; track reason) {
                <option [value]="reason">{{ reason }}</option>
              }
            </select>
          </app-form-field>

          <div class="full">
            <label class="flex items-start gap-2.5 text-[14px] text-[#142F50] cursor-pointer">
              <input
                id="clr-ack"
                type="checkbox"
                formControlName="bedReleaseAcknowledged"
                class="mt-1"
              />
              <span>
                I understand my allocated bed will be released after final clearance is completed.
                <span class="text-[#C62828]" aria-hidden="true">*</span>
              </span>
            </label>
            @if (fieldError('bedReleaseAcknowledged'); as err) {
              <div class="field-error mt-1" role="alert">
                <app-icon name="alert" size="sm" />
                <span>{{ err }}</span>
              </div>
            }
          </div>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancel</button>
        <button
          type="submit"
          form="clearanceForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit clearance request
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
export class StudentClearanceComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/clearance');
  protected readonly reasons = CLEARANCE_REASONS;
  protected readonly todayIso = getTodayPktIso();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly profile = signal<StudentProfile | null>(null);
  protected readonly requests = signal<readonly StudentRequestRecord[]>([]);
  protected readonly selectedRequest = signal<StudentRequestRecord | null>(null);

  protected readonly modalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);

  protected readonly latestClearance = computed(() => this.requests()[0] ?? null);

  protected readonly cannotCreateReason = computed<string | null>(() => {
    if (this.requests().some((r) => r.status !== 'Completed')) {
      return 'You already have a hostel clearance request in progress.';
    }
    const p = this.profile();
    if (p && !p.bedLabel) {
      return 'Clearance is available to students with an allocated bed.';
    }
    return null;
  });

  protected readonly form = this.fb.nonNullable.group({
    vacateDate: ['', Validators.required],
    reason: ['', Validators.required],
    bedReleaseAcknowledged: [false, Validators.requiredTrue],
  });

  protected readonly columns: readonly TableColumn<StudentRequestRecord>[] = [
    { key: 'request', label: 'Clearance', main: true, value: (r) => `${r.summary} ${r.id}` },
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
      options: CLEARANCE_STATUSES.map((s) => ({ value: s, label: s })),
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
      this.studentApi.getMyRequests('clearance'),
      this.studentApi.getMyProfile(),
    ]);

    this.loading.set(false);

    if (reqRes.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.requests.set([]);
      this.profile.set(null);
      return;
    }
    if (!reqRes.ok) {
      this.error.set(reqRes.error);
      return;
    }

    this.requests.set(reqRes.data ?? []);
    this.profile.set(profRes.ok ? profRes.data : null);
  }

  protected openNewModal(): void {
    if (this.cannotCreateReason() !== null) {
      return;
    }
    this.form.reset({ vacateDate: '', reason: '', bedReleaseAcknowledged: false });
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

  protected fieldError(name: 'vacateDate' | 'reason' | 'bedReleaseAcknowledged'): string {
    const ctrl = this.form.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return name === 'bedReleaseAcknowledged'
        ? 'Please acknowledge that your bed will be released upon final clearance.'
        : 'This field is required.';
    }
    if (ctrl.hasError('pastDate')) {
      return 'Vacating date cannot be in the past.';
    }
    return '';
  }

  protected async submit(): Promise<void> {
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.form.markAllAsTouched();

    const date = this.form.controls.vacateDate.value;
    if (date && date < this.todayIso) {
      this.form.controls.vacateDate.setErrors({ pastDate: true });
      return;
    }
    if (this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitClearanceRequest({
      vacateDate: date,
      reason: this.form.controls.reason.value,
      bedReleaseAcknowledged: true,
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
      'Clearance requested. Track the three departmental checks on this page.',
      'success',
      'Clearance initiated',
    );
  }

  protected async copyCertificate(ref: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(ref);
      this.toast.show('Certificate reference copied.', 'success');
    } catch {
      this.toast.show(`Copy unavailable. Reference: ${ref}`, 'info');
    }
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
