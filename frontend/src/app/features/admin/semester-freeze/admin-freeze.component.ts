import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PROXY_DEPARTMENT_LABELS } from '../../../core/models/admin.models';
import { ManagerRequestRecord } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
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
import { ProxyDecisionBannerComponent } from '../../../shared/components/proxy-decision-banner/proxy-decision-banner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDate, getTodayPktIso } from '../../../shared/utilities/date-format.util';

@Component({
  selector: 'app-admin-freeze',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
    ProxyDecisionBannerComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="Semester Freeze Decisions"
      subtitle="Monitor forwarded Semester Freeze applications and record decisions communicated by DD Hostels."
      [crumbs]="breadcrumbs"
    >
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadApplications()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend Semester Freeze endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <app-proxy-decision-banner
      department="dd_hostels"
      detail="Hostel Managers review and forward applications without rejecting them. Authorized Admin personnel only record the final decision communicated by DD Hostels and never replace DD Hostels as the decision-maker."
      class="block mb-4"
    />

    <app-data-table
      [rows]="applications()"
      [columns]="columns"
      [filters]="filters()"
      [loading]="loading()"
      [error]="error()"
      searchPlaceholder="Search by reference, student, or CMS ID"
      ariaLabel="Semester Freeze applications"
      noun="applications"
      emptyIcon="snow"
      emptyTitle="No Semester Freeze applications loaded"
      [emptyDescription]="
        isPreviewMode()
          ? 'Connect to the HMS backend to view university-wide Semester Freeze applications.'
          : 'No Semester Freeze applications are currently on record.'
      "
      (retry)="loadApplications()"
    >
      <ng-template #cell let-row let-col="column">
        @switch (col.key) {
          @case ('ref') {
            <span class="mono">{{ row.id }}</span>
          }
          @case ('student') {
            <div class="font-medium text-ink">{{ row.student.fullName }}</div>
            <div class="sub mono">{{ row.student.cmsId }}</div>
          }
          @case ('summary') {
            <span>{{ row.summary }}</span>
          }
          @case ('date') {
            <span>{{ formatDate(row.createdAt) }}</span>
          }
          @case ('status') {
            <app-status-badge [label]="row.status" [small]="true" />
          }
          @case ('actions') {
            @if (isForwarded(row)) {
              <button type="button" class="btn btn-primary btn-sm" (click)="openDecisionModal(row)">
                Record DD Hostels decision
              </button>
            } @else {
              <span class="help text-xs">No action pending</span>
            }
          }
        }
      </ng-template>
    </app-data-table>

    <!-- DD Hostels Proxy Decision Modal -->
    <app-modal-dialog
      [visible]="selectedApp() !== null"
      title="Record DD Hostels Decision"
      [subtitle]="selectedApp() ? selectedApp()!.id + ' · ' + selectedApp()!.student.fullName : ''"
      (closed)="closeDecisionModal()"
    >
      <app-proxy-decision-banner
        department="dd_hostels"
        detail="Capture the actual DD Hostels decision-maker, official decision date, and reference. This action is audited under your Admin account while preserving DD Hostels as the authoritative decision-maker."
        class="block mb-4"
      />

      @if (saveError()) {
        <app-alert-box
          [tone]="saveIsPreview() ? 'warning' : 'danger'"
          [message]="saveError()!"
          class="block mb-4"
        />
      }

      <form [formGroup]="decisionForm" (ngSubmit)="submitDecision()" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <app-form-field
            label="DD Hostels decision-maker"
            forId="freeze-maker"
            [required]="true"
            [error]="fieldError('decisionMakerName', 'Enter the name or designation of the DD Hostels authority.')"
          >
            <input
              id="freeze-maker"
              type="text"
              class="input"
              formControlName="decisionMakerName"
              placeholder="e.g. Deputy Director Hostels"
            />
          </app-form-field>

          <app-form-field
            label="Official decision date"
            forId="freeze-date"
            [required]="true"
            [error]="fieldError('decisionDate', 'Select the official decision date.')"
          >
            <input
              id="freeze-date"
              type="date"
              class="input"
              [max]="todayIso"
              formControlName="decisionDate"
            />
          </app-form-field>
        </div>

        <app-form-field
          label="DD Hostels reference / memo number"
          forId="freeze-ref"
          hint="Optional official letter, email, or minute reference."
        >
          <input
            id="freeze-ref"
            type="text"
            class="input"
            formControlName="departmentReference"
            placeholder="e.g. DDH/2026/104"
          />
        </app-form-field>

        <app-form-field label="Decision communicated by DD Hostels" [required]="true">
          <div class="flex flex-wrap gap-4 pt-1">
            <label class="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input type="radio" formControlName="decision" value="Approved" />
              Approved
            </label>
            <label class="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input type="radio" formControlName="decision" value="Rejected" />
              Rejected
            </label>
          </div>
        </app-form-field>

        <app-form-field
          label="Decision remarks"
          forId="freeze-remarks"
          [required]="true"
          [error]="fieldError('remarks', 'Enter remarks summarizing the DD Hostels decision (at least 10 characters).')"
        >
          <textarea
            id="freeze-remarks"
            rows="3"
            class="input"
            formControlName="remarks"
            placeholder="Summarize the conditions or reasons communicated by DD Hostels..."
          ></textarea>
        </app-form-field>

        <label class="flex items-start gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            class="mt-1"
            formControlName="confirmedDepartmentDecision"
          />
          <span>
            I confirm I am recording a decision communicated by DD Hostels (not making an independent Admin decision).
          </span>
        </label>
        @if (decisionForm.controls.confirmedDepartmentDecision.touched && decisionForm.controls.confirmedDepartmentDecision.invalid) {
          <p class="text-xs text-danger">Confirmation is required before submitting.</p>
        }
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeDecisionModal()">Cancel</button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="saving()"
          (click)="submitDecision()"
        >
          {{ saving() ? 'Recording...' : 'Record decision' }}
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminFreezeComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/freeze');
  protected readonly todayIso = getTodayPktIso();
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly applications = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly selectedApp = signal<ManagerRequestRecord | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saveIsPreview = signal(false);

  protected readonly decisionForm = this.fb.nonNullable.group({
    decisionMakerName: ['', [Validators.required, Validators.maxLength(120)]],
    decisionDate: [this.todayIso, Validators.required],
    departmentReference: ['', Validators.maxLength(80)],
    decision: ['Approved' as 'Approved' | 'Rejected', Validators.required],
    remarks: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(600)]],
    confirmedDepartmentDecision: [false, Validators.requiredTrue],
  });

  protected readonly columns: readonly TableColumn<ManagerRequestRecord>[] = [
    { key: 'ref', label: 'Reference', value: (r) => r.id },
    {
      key: 'student',
      label: 'Student',
      main: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'summary', label: 'Details', value: (r) => r.summary },
    { key: 'date', label: 'Submitted', value: (r) => r.createdAt },
    { key: 'status', label: 'Status', value: (r) => r.status },
    { key: 'actions', label: 'Action', sortable: false },
  ];

  protected readonly filters = computed<readonly TableFilter<ManagerRequestRecord>[]>(() => {
    const statuses = Array.from(new Set(this.applications().map((a) => a.status))).sort();
    return [
      {
        key: 'status',
        label: 'Status',
        options: statuses.map((s) => ({ value: s, label: s })),
        predicate: (r, v) => r.status === v,
      },
    ];
  });

  ngOnInit(): void {
    void this.loadApplications();
  }

  protected async loadApplications(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.adminApi.getSemesterFreezeApplications();
    this.loading.set(false);
    if (res.ok && res.data) {
      this.applications.set(res.data);
    } else if (res.isPreviewUnavailable) {
      this.applications.set([]);
    } else {
      this.error.set(res.error || 'Unable to load Semester Freeze applications.');
    }
  }

  protected isForwarded(row: ManagerRequestRecord): boolean {
    return /forwarded/i.test(row.status);
  }

  protected openDecisionModal(row: ManagerRequestRecord): void {
    this.selectedApp.set(row);
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    this.decisionForm.reset({
      decisionMakerName: '',
      decisionDate: this.todayIso,
      departmentReference: '',
      decision: 'Approved',
      remarks: '',
      confirmedDepartmentDecision: false,
    });
  }

  protected closeDecisionModal(): void {
    this.selectedApp.set(null);
    this.saveError.set(null);
  }

  protected async submitDecision(): Promise<void> {
    const app = this.selectedApp();
    if (!app || this.decisionForm.invalid) {
      this.decisionForm.markAllAsTouched();
      return;
    }
    const raw = this.decisionForm.getRawValue();
    this.saving.set(true);
    this.saveError.set(null);
    this.saveIsPreview.set(false);

    const res = await this.adminApi.recordFreezeDecision({
      requestId: app.id,
      departmentKey: 'dd_hostels',
      attributionLabel: PROXY_DEPARTMENT_LABELS.dd_hostels,
      decisionMakerName: raw.decisionMakerName.trim(),
      decisionDate: raw.decisionDate,
      departmentReference: raw.departmentReference.trim() || undefined,
      decision: raw.decision,
      remarks: raw.remarks.trim(),
      confirmedDepartmentDecision: true,
    });

    this.saving.set(false);
    if (res.ok) {
      this.toast.show('DD Hostels decision recorded.', 'success');
      this.closeDecisionModal();
      await this.loadApplications();
    } else {
      this.saveError.set(res.error);
      this.saveIsPreview.set(res.isPreviewUnavailable);
    }
  }

  protected fieldError(
    controlName: keyof typeof this.decisionForm.controls,
    message: string,
  ): string {
    const ctrl = this.decisionForm.controls[controlName];
    return ctrl.touched && ctrl.invalid ? message : '';
  }

  protected formatDate(value?: string | null): string {
    return formatDisplayDate(value);
  }
}
