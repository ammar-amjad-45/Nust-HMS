import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminClearanceRow, PROXY_DEPARTMENT_LABELS } from '../../../core/models/admin.models';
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

type ClearanceDept = 'mess' | 'accounts';

@Component({
  selector: 'app-admin-clearance',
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
      title="Hostel Clearance Monitoring"
      subtitle="Monitor three-department clearance progress and record Mess Department or Accounts Department decisions."
      [crumbs]="breadcrumbs"
    >
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadClearances()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend clearance monitoring endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <app-alert-box
      tone="info"
      message="Hostel Manager verifies room, keys, and vacating. Mess Department verifies mess bills. Accounts Department verifies other university financial obligations. The Hostel Manager completes final clearance only after all three checks are approved."
      class="block mb-4"
    />

    <app-data-table
      [rows]="clearances()"
      [columns]="columns"
      [filters]="filters()"
      [loading]="loading()"
      [error]="error()"
      searchPlaceholder="Search by reference, student, CMS ID, or hostel"
      ariaLabel="University-wide hostel clearances"
      noun="clearances"
      emptyIcon="clipcheck"
      emptyTitle="No hostel clearance records loaded"
      [emptyDescription]="
        isPreviewMode()
          ? 'Connect to the HMS backend to monitor university-wide hostel clearances.'
          : 'No hostel clearance requests are currently on record.'
      "
      (retry)="loadClearances()"
    >
      <ng-template #cell let-row let-col="column">
        @switch (col.key) {
          @case ('ref') {
            <button type="button" class="row-btn mono" (click)="openDetail(row)">
              {{ row.id }}
            </button>
          }
          @case ('student') {
            <div class="font-medium text-ink">{{ row.student.fullName }}</div>
            <div class="sub mono">{{ row.student.cmsId }}</div>
          }
          @case ('hostel') {
            <span>{{ row.hostelName }}</span>
          }
          @case ('checks') {
            <div class="flex flex-wrap gap-1.5">
              <app-status-badge
                [label]="'Manager: ' + checkStatus(row, 'manager')"
                [small]="true"
              />
              <app-status-badge
                [label]="'Mess: ' + checkStatus(row, 'mess')"
                [small]="true"
              />
              <app-status-badge
                [label]="'Accounts: ' + checkStatus(row, 'accounts')"
                [small]="true"
              />
            </div>
          }
          @case ('status') {
            <div class="flex flex-wrap items-center gap-1.5">
              <app-status-badge [label]="row.status" [small]="true" />
              @if (row.delayed) {
                <app-status-badge label="Delayed" tone="danger" [small]="true" />
              }
            </div>
          }
          @case ('actions') {
            <button type="button" class="btn btn-secondary btn-sm" (click)="openDetail(row)">
              Inspect
            </button>
          }
        }
      </ng-template>
    </app-data-table>

    <!-- Clearance Detail Modal -->
    <app-modal-dialog
      [visible]="selectedRow() !== null"
      [title]="selectedRow()?.id || 'Hostel clearance'"
      [subtitle]="selectedRow() ? selectedRow()!.student.fullName + ' · ' + selectedRow()!.hostelName : ''"
      [wide]="true"
      (closed)="selectedRow.set(null)"
    >
      @if (selectedRow(); as row) {
        <div class="space-y-4">
          <div class="kv">
            <div>
              <div class="k">Student</div>
              <div class="v">{{ row.student.fullName }} ({{ row.student.cmsId }})</div>
            </div>
            <div>
              <div class="k">Hostel</div>
              <div class="v">{{ row.hostelName }}</div>
            </div>
            <div>
              <div class="k">Submitted</div>
              <div class="v">{{ formatDate(row.createdAt) }} ({{ row.daysOpen }} days open)</div>
            </div>
            <div>
              <div class="k">Overall status</div>
              <div class="v"><app-status-badge [label]="row.status" [small]="true" /></div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div class="p-3 rounded border border-border bg-surface-muted space-y-2">
              <div class="text-xs font-semibold uppercase tracking-wide text-muted">
                1. Hostel Manager Check
              </div>
              <app-status-badge [label]="checkStatus(row, 'manager')" [small]="true" />
              <p class="text-xs text-muted">
                Room, keys, and vacating inspection handled by the assigned Hostel Manager.
              </p>
            </div>

            <div class="p-3 rounded border border-border bg-surface-muted space-y-2">
              <div class="text-xs font-semibold uppercase tracking-wide text-muted">
                2. Mess Department Check
              </div>
              <app-status-badge [label]="checkStatus(row, 'mess')" [small]="true" />
              <p class="text-xs text-muted">Verifies outstanding mess bills.</p>
              <button
                type="button"
                class="btn btn-secondary btn-sm w-full"
                (click)="openDeptModal(row, 'mess')"
              >
                Record Mess Department decision
              </button>
            </div>

            <div class="p-3 rounded border border-border bg-surface-muted space-y-2">
              <div class="text-xs font-semibold uppercase tracking-wide text-muted">
                3. Accounts Department Check
              </div>
              <app-status-badge [label]="checkStatus(row, 'accounts')" [small]="true" />
              <p class="text-xs text-muted">Verifies other university financial obligations.</p>
              <button
                type="button"
                class="btn btn-secondary btn-sm w-full"
                (click)="openDeptModal(row, 'accounts')"
              >
                Record Accounts Department decision
              </button>
            </div>
          </div>
        </div>
      }
      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="selectedRow.set(null)">
          Close
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Separate Mess / Accounts Departmental Proxy Modal -->
    <app-modal-dialog
      [visible]="deptTarget() !== null"
      [title]="
        deptTarget() === 'mess'
          ? 'Record Mess Department Decision'
          : 'Record Accounts Department Decision'
      "
      [subtitle]="selectedRow() ? selectedRow()!.id + ' · ' + selectedRow()!.student.fullName : ''"
      (closed)="closeDeptModal()"
    >
      @if (deptTarget(); as dept) {
        <app-proxy-decision-banner
          [department]="dept"
          [detail]="
            dept === 'mess'
              ? 'Record the mess-bill clearance decision communicated by the Mess Department. Admin is recorded only as the operator entering the decision.'
              : 'Record the university financial clearance decision communicated by the Accounts Department. Admin is recorded only as the operator entering the decision.'
          "
          class="block mb-4"
        />
      }

      @if (saveError()) {
        <app-alert-box
          [tone]="saveIsPreview() ? 'warning' : 'danger'"
          [message]="saveError()!"
          class="block mb-4"
        />
      }

      <form [formGroup]="deptForm" (ngSubmit)="submitDeptDecision()" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <app-form-field
            [label]="deptTarget() === 'mess' ? 'Mess Department authority' : 'Accounts Department authority'"
            forId="clr-maker"
            [required]="true"
            [error]="fieldError('decisionMakerName', 'Enter the departmental decision-maker name or designation.')"
          >
            <input
              id="clr-maker"
              type="text"
              class="input"
              formControlName="decisionMakerName"
              [placeholder]="deptTarget() === 'mess' ? 'e.g. Mess Officer' : 'e.g. Accounts Officer'"
            />
          </app-form-field>

          <app-form-field
            label="Official decision date"
            forId="clr-date"
            [required]="true"
            [error]="fieldError('decisionDate', 'Select the official decision date.')"
          >
            <input
              id="clr-date"
              type="date"
              class="input"
              [max]="todayIso"
              formControlName="decisionDate"
            />
          </app-form-field>
        </div>

        <app-form-field
          label="Department reference / slip number"
          forId="clr-ref"
          hint="Optional clearance slip, voucher, or email reference."
        >
          <input
            id="clr-ref"
            type="text"
            class="input"
            formControlName="departmentReference"
            placeholder="e.g. ACC/CLR/2026-88"
          />
        </app-form-field>

        <app-form-field label="Departmental decision" [required]="true">
          <div class="flex flex-wrap gap-4 pt-1">
            <label class="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input type="radio" formControlName="cleared" [value]="true" />
              Cleared
            </label>
            <label class="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input type="radio" formControlName="cleared" [value]="false" />
              Not cleared (dues pending)
            </label>
          </div>
        </app-form-field>

        <app-form-field
          label="Remarks"
          forId="clr-remarks"
          [required]="true"
          [error]="fieldError('remarks', 'Enter departmental remarks (at least 6 characters).')"
        >
          <textarea
            id="clr-remarks"
            rows="3"
            class="input"
            formControlName="remarks"
            placeholder="Record exact clearance remarks or pending obligation details..."
          ></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeDeptModal()">Cancel</button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="saving()"
          (click)="submitDeptDecision()"
        >
          {{ saving() ? 'Recording...' : 'Record decision' }}
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminClearanceComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/clearance');
  protected readonly todayIso = getTodayPktIso();
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly clearances = signal<readonly AdminClearanceRow[]>([]);
  protected readonly selectedRow = signal<AdminClearanceRow | null>(null);
  protected readonly deptTarget = signal<ClearanceDept | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saveIsPreview = signal(false);

  protected readonly deptForm = this.fb.nonNullable.group({
    decisionMakerName: ['', [Validators.required, Validators.maxLength(120)]],
    decisionDate: [this.todayIso, Validators.required],
    departmentReference: ['', Validators.maxLength(80)],
    cleared: [true, Validators.required],
    remarks: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(500)]],
  });

  protected readonly columns: readonly TableColumn<AdminClearanceRow>[] = [
    { key: 'ref', label: 'Reference', value: (r) => r.id },
    {
      key: 'student',
      label: 'Student',
      main: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'hostel', label: 'Hostel', value: (r) => r.hostelName },
    { key: 'checks', label: 'Departmental checks', sortable: false },
    { key: 'status', label: 'Status', value: (r) => r.status },
    { key: 'actions', label: 'Action', sortable: false },
  ];

  protected readonly filters = computed<readonly TableFilter<AdminClearanceRow>[]>(() => {
    const hostels = Array.from(new Set(this.clearances().map((c) => c.hostelName))).sort();
    const statuses = Array.from(new Set(this.clearances().map((c) => c.status))).sort();
    return [
      {
        key: 'hostel',
        label: 'Hostel',
        options: hostels.map((h) => ({ value: h, label: h })),
        predicate: (r, v) => r.hostelName === v,
      },
      {
        key: 'status',
        label: 'Status',
        options: statuses.map((s) => ({ value: s, label: s })),
        predicate: (r, v) => r.status === v,
      },
    ];
  });

  ngOnInit(): void {
    void this.loadClearances();
  }

  protected async loadClearances(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.adminApi.getClearanceMonitoring();
    this.loading.set(false);
    if (res.ok && res.data) {
      this.clearances.set(res.data);
    } else if (res.isPreviewUnavailable) {
      this.clearances.set([]);
    } else {
      this.error.set(res.error || 'Unable to load clearance records.');
    }
  }

  protected checkStatus(row: AdminClearanceRow, key: 'manager' | 'mess' | 'accounts'): string {
    const checks = row.clearanceMeta?.checks ?? row.extraMeta?.clearanceChecks ?? [];
    const found = checks.find((c) => c.department.toLowerCase().includes(key));
    return found?.status ?? 'Pending';
  }

  protected openDetail(row: AdminClearanceRow): void {
    this.selectedRow.set(row);
  }

  protected openDeptModal(row: AdminClearanceRow, dept: ClearanceDept): void {
    this.selectedRow.set(row);
    this.deptTarget.set(dept);
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    this.deptForm.reset({
      decisionMakerName: '',
      decisionDate: this.todayIso,
      departmentReference: '',
      cleared: true,
      remarks: '',
    });
  }

  protected closeDeptModal(): void {
    this.deptTarget.set(null);
    this.saveError.set(null);
  }

  protected async submitDeptDecision(): Promise<void> {
    const row = this.selectedRow();
    const dept = this.deptTarget();
    if (!row || !dept || this.deptForm.invalid) {
      this.deptForm.markAllAsTouched();
      return;
    }
    const raw = this.deptForm.getRawValue();
    this.saving.set(true);
    this.saveError.set(null);
    this.saveIsPreview.set(false);

    const res = await this.adminApi.recordClearanceDepartmentDecision({
      requestId: row.id,
      department: dept,
      departmentKey: dept,
      attributionLabel: PROXY_DEPARTMENT_LABELS[dept],
      decisionMakerName: raw.decisionMakerName.trim(),
      decisionDate: raw.decisionDate,
      departmentReference: raw.departmentReference.trim() || undefined,
      cleared: raw.cleared,
      remarks: raw.remarks.trim(),
    });

    this.saving.set(false);
    if (res.ok) {
      this.toast.show(
        dept === 'mess' ? 'Mess Department decision recorded.' : 'Accounts Department decision recorded.',
        'success',
      );
      this.closeDeptModal();
      await this.loadClearances();
    } else {
      this.saveError.set(res.error);
      this.saveIsPreview.set(res.isPreviewUnavailable);
    }
  }

  protected fieldError(
    controlName: keyof typeof this.deptForm.controls,
    message: string,
  ): string {
    const ctrl = this.deptForm.controls[controlName];
    return ctrl.touched && ctrl.invalid ? message : '';
  }

  protected formatDate(value?: string | null): string {
    return formatDisplayDate(value);
  }
}
