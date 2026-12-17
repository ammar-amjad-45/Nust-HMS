import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AdminHostelRecord,
  AdminStaffRecord,
  StaffAccountStatus,
} from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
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
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

/**
 * System Admin Staff & User Management module (`/admin/staff`).
 * Manages Hostel Manager and Caretaker accounts, hostel assignments, account status,
 * and backend-issued password reset requests (zero demo password notes).
 */
@Component({
  selector: 'app-admin-staff',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
  ],
  template: `
    <app-page-header
      title="Staff & User Management"
      subtitle="Create Hostel Manager and Caretaker accounts, assign hostels, and manage account status."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-primary" (click)="openStaffForm(null)">
          <app-icon name="plus" />
          Create staff account
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live staff accounts are not loaded in Development Preview mode."
        />
      }

      @if (issuedCredentialNotice()) {
        <app-alert-box
          tone="success"
          title="Temporary credential issued"
          [message]="issuedCredentialNotice()!"
        />
      }

      <app-data-table
        [rows]="staff()"
        [columns]="columns"
        [filters]="filters()"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search staff by name or username"
        ariaLabel="Staff accounts"
        noun="accounts"
        emptyIcon="usercog"
        emptyTitle="No staff accounts loaded"
        emptyDescription="Hostel Manager and Caretaker accounts appear here once loaded from the backend."
        (retry)="loadData()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('name') {
              <span class="font-medium text-[#142F50]">{{ row.fullName }}</span>
              <span class="sub mono">{{ row.username }}</span>
            }
            @case ('role') {
              <span>{{ row.roleTitle }}</span>
            }
            @case ('hostel') {
              <span>{{ row.assignedHostelName || 'Unassigned' }}</span>
            }
            @case ('status') {
              <app-status-badge [label]="statusLabel(row.status)" [small]="true" />
            }
            @case ('actions') {
              <div class="flex flex-wrap gap-1">
                <button type="button" class="btn btn-ghost btn-sm" (click)="openStaffForm(row)">
                  Edit
                </button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="openStatusModal(row)">
                  Status
                </button>
                <button type="button" class="btn btn-ghost btn-sm" (click)="onResetPassword(row)">
                  Reset password
                </button>
              </div>
            }
          }
        </ng-template>
      </app-data-table>
    </div>

    <!-- Create / Edit Staff Modal -->
    <app-modal-dialog
      [visible]="formOpen()"
      [title]="editingStaff() ? 'Edit ' + editingStaff()!.fullName : 'Create staff account'"
      subtitle="Hostel Managers and Caretakers share operational permissions for their assigned hostel."
      (closed)="formOpen.set(false)"
    >
      <form
        id="adminStaffForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="staffForm"
        (ngSubmit)="submitStaff()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Save failed'"
            [message]="actionError()!"
          />
        }

        <div class="form-grid">
          <app-form-field label="Full name" forId="stf-name" [required]="true" [fullWidth]="true">
            <input id="stf-name" type="text" class="control" formControlName="fullName" />
          </app-form-field>

          <app-form-field
            label="Username"
            forId="stf-user"
            [required]="true"
            [helpText]="editingStaff() ? 'Username cannot be edited after creation.' : ''"
          >
            <input
              id="stf-user"
              type="text"
              class="control mono"
              formControlName="username"
              [readonly]="!!editingStaff()"
              placeholder="first.last"
            />
          </app-form-field>

          <app-form-field label="Role" forId="stf-role" [required]="true">
            <select id="stf-role" class="control" formControlName="role">
              <option value="manager">Hostel Manager</option>
              <option value="caretaker">Caretaker</option>
            </select>
          </app-form-field>

          <app-form-field label="Assigned hostel" forId="stf-hostel" [required]="true" [fullWidth]="true">
            <select id="stf-hostel" class="control" formControlName="assignedHostelId">
              <option value="">Select hostel</option>
              @for (h of hostels(); track h.id) {
                <option [value]="h.id">{{ h.name }}</option>
              }
            </select>
          </app-form-field>
        </div>

        <p class="help m-0">
          Initial credentials and onboarding notifications are issued by the backend authentication
          service.
        </p>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="formOpen.set(false)">
          Cancel
        </button>
        <button type="submit" form="adminStaffForm" class="btn btn-primary" [disabled]="submitting()">
          {{ editingStaff() ? 'Save changes' : 'Create account' }}
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Account Status Modal -->
    <app-modal-dialog
      [visible]="statusTarget() !== null"
      [title]="statusTarget() ? 'Account status: ' + statusTarget()!.fullName : 'Account status'"
      (closed)="statusTarget.set(null)"
    >
      <form
        id="staffStatusForm"
        class="stack"
        style="gap: 12px"
        [formGroup]="statusForm"
        (ngSubmit)="submitStatus()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Update failed'"
            [message]="actionError()!"
          />
        }

        <div class="stack" style="gap: 8px" role="radiogroup" aria-label="Account status">
          <label class="card p-3 flex items-start gap-2.5 cursor-pointer" style="box-shadow: none">
            <input type="radio" name="status" value="active" formControlName="status" class="mt-1" />
            <span>
              <strong class="block text-[14px] text-[#142F50]">Active</strong>
              <span class="help">Can sign in and manage assigned hostel.</span>
            </span>
          </label>
          <label class="card p-3 flex items-start gap-2.5 cursor-pointer" style="box-shadow: none">
            <input type="radio" name="status" value="inactive" formControlName="status" class="mt-1" />
            <span>
              <strong class="block text-[14px] text-[#142F50]">Inactive</strong>
              <span class="help">Deactivated; sign-in returns ACCOUNT_INACTIVE.</span>
            </span>
          </label>
          <label class="card p-3 flex items-start gap-2.5 cursor-pointer" style="box-shadow: none">
            <input type="radio" name="status" value="suspended" formControlName="status" class="mt-1" />
            <span>
              <strong class="block text-[14px] text-[#142F50]">Suspended</strong>
              <span class="help">Temporarily blocked from signing in.</span>
            </span>
          </label>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="statusTarget.set(null)">
          Cancel
        </button>
        <button type="submit" form="staffStatusForm" class="btn btn-primary" [disabled]="submitting()">
          Save status
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminStaffComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/staff');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly staff = signal<readonly AdminStaffRecord[]>([]);
  protected readonly hostels = signal<readonly AdminHostelRecord[]>([]);

  protected readonly formOpen = signal(false);
  protected readonly editingStaff = signal<AdminStaffRecord | null>(null);
  protected readonly statusTarget = signal<AdminStaffRecord | null>(null);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);
  protected readonly issuedCredentialNotice = signal<string | null>(null);

  protected readonly staffForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(120)]],
    username: ['', [Validators.required, Validators.maxLength(60)]],
    role: ['manager' as 'manager' | 'caretaker', Validators.required],
    assignedHostelId: ['', Validators.required],
  });

  protected readonly statusForm = this.fb.nonNullable.group({
    status: ['active' as StaffAccountStatus, Validators.required],
  });

  protected readonly columns: readonly TableColumn<AdminStaffRecord>[] = [
    { key: 'name', label: 'Name', main: true, sortable: true, value: (u) => `${u.fullName} ${u.username}` },
    { key: 'role', label: 'Role', sortable: true, value: (u) => u.roleTitle },
    { key: 'hostel', label: 'Hostel', sortable: true, value: (u) => u.assignedHostelName || 'Unassigned' },
    { key: 'status', label: 'Status', sortable: true, value: (u) => this.statusLabel(u.status) },
    { key: 'actions', label: 'Actions', value: () => '' },
  ];

  protected readonly filters = computed<readonly TableFilter<AdminStaffRecord>[]>(() => [
    {
      key: 'hostel',
      label: 'Hostel',
      options: this.hostels().map((h) => ({ value: h.id, label: h.name })),
      predicate: (row, val) => row.assignedHostelId === val,
    },
    {
      key: 'role',
      label: 'Role',
      options: [
        { value: 'manager', label: 'Hostel Manager' },
        { value: 'caretaker', label: 'Caretaker' },
      ],
      predicate: (row, val) => row.role === val,
    },
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'active', label: 'Active' },
        { value: 'inactive', label: 'Inactive' },
        { value: 'suspended', label: 'Suspended' },
      ],
      predicate: (row, val) => row.status === val,
    },
  ]);

  ngOnInit(): void {
    void this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const [stfRes, hosRes] = await Promise.all([
      this.adminApi.getStaffAccounts(),
      this.adminApi.getHostels(),
    ]);
    this.loading.set(false);

    if (stfRes.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.staff.set([]);
      this.hostels.set([]);
      return;
    }
    if (!stfRes.ok) {
      this.error.set(stfRes.error);
      return;
    }
    this.staff.set(stfRes.data ?? []);
    this.hostels.set(hosRes.ok && hosRes.data ? hosRes.data : []);
  }

  protected openStaffForm(account: AdminStaffRecord | null): void {
    this.editingStaff.set(account);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.staffForm.reset({
      fullName: account?.fullName ?? '',
      username: account?.username ?? '',
      role: account?.role ?? 'manager',
      assignedHostelId: account?.assignedHostelId ?? '',
    });
    this.formOpen.set(true);
  }

  protected async submitStaff(): Promise<void> {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.staffForm.markAllAsTouched();
    if (this.staffForm.invalid) {
      return;
    }
    this.submitting.set(true);
    const res = await this.adminApi.saveStaffAccount({
      id: this.editingStaff()?.id,
      fullName: this.staffForm.controls.fullName.value.trim(),
      username: this.staffForm.controls.username.value.trim(),
      role: this.staffForm.controls.role.value,
      assignedHostelId: this.staffForm.controls.assignedHostelId.value,
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.actionIsPreview.set(true);
      this.actionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    this.formOpen.set(false);
    if (res.data?.temporaryPassword) {
      this.issuedCredentialNotice.set(
        `Account "${res.data.username}" created. One-time temporary password: ${res.data.temporaryPassword}`,
      );
    }
    this.toast.show('Staff account saved and audited.', 'success');
    void this.loadData();
  }

  protected openStatusModal(account: AdminStaffRecord): void {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.statusForm.reset({ status: account.status });
    this.statusTarget.set(account);
  }

  protected async submitStatus(): Promise<void> {
    const target = this.statusTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.adminApi.changeStaffStatus({
      staffId: target.id,
      status: this.statusForm.controls.status.value,
    });
    this.submitting.set(false);

    if (res.isPreviewUnavailable) {
      this.actionIsPreview.set(true);
      this.actionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    this.statusTarget.set(null);
    this.toast.show('Staff account status updated and audited.', 'success');
    void this.loadData();
  }

  protected async onResetPassword(account: AdminStaffRecord): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: `Request password reset for ${account.fullName}?`,
      message: 'The backend authentication service will process the password reset and log an audit entry.',
      confirmLabel: 'Request reset',
    });
    if (!ok) {
      return;
    }
    const res = await this.adminApi.requestStaffPasswordReset(account.id);
    if (!res.ok) {
      this.toast.show(
        res.error || 'Unable to trigger password reset.',
        res.isPreviewUnavailable ? 'warning' : 'danger',
      );
      return;
    }
    if (res.data?.temporaryPassword) {
      this.issuedCredentialNotice.set(
        `Password reset for "${account.username}" (${account.fullName}). One-time temporary password: ${res.data.temporaryPassword}`,
      );
    }
    this.toast.show('Password reset and active sessions revoked.', 'success');
  }

  protected statusLabel(status: StaffAccountStatus): string {
    if (status === 'active') {
      return 'Active';
    }
    return status === 'suspended' ? 'Suspended' : 'Inactive';
  }
}
