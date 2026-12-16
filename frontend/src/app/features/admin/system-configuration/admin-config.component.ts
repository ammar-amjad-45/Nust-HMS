import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import {
  AdminAccountPermissionRow,
  AdminSystemConfigOverview,
} from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

type EditSection = 'attendance' | 'session' | 'notifications' | null;

@Component({
  selector: 'app-admin-config',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PageHeaderComponent,
    AlertBoxComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    LoadingSkeletonComponent,
    ModalDialogComponent,
    FormFieldComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="System Configuration"
      subtitle="Configure university-wide attendance policies, academic session settings, notification channels, and audited confidential complaint access."
      [crumbs]="breadcrumbs"
    >
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadConfig()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend system configuration endpoints are disabled in Development Preview mode. Policy defaults shown below reflect finalized NUST HMS specifications."
        class="block mb-4"
      />
    }

    @if (loading()) {
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <app-loading-skeleton variant="card" />
        <app-loading-skeleton variant="card" />
      </div>
    } @else if (error()) {
      <app-alert-box tone="danger" [message]="error()!" />
    } @else {
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <!-- Attendance Policy -->
        <section class="card card-pad flex flex-col justify-between gap-4">
          <div>
            <div class="flex items-center justify-between gap-2 mb-3">
              <h2 class="text-base font-semibold text-ink">Attendance & GPS Policy</h2>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                (click)="openSectionModal('attendance')"
              >
                Edit
              </button>
            </div>
            <div class="kv">
              <div>
                <div class="k">Nightly window (PKT)</div>
                <div class="v">
                  {{ config()?.attendance?.sessionStartPkt || '22:30' }} –
                  {{ config()?.attendance?.sessionEndPkt || '23:30' }} PKT
                </div>
              </div>
              <div>
                <div class="k">GPS accuracy threshold</div>
                <div class="v">{{ config()?.attendance?.gpsAccuracyThresholdMeters ?? 50 }} m</div>
              </div>
              <div>
                <div class="k">Max GPS attempts</div>
                <div class="v">
                  {{ config()?.attendance?.maxGpsAttemptsPerSubmission ?? 3 }} per attendance submission
                </div>
              </div>
              <div>
                <div class="k">Manager live refresh</div>
                <div class="v">{{ config()?.attendance?.managerRefreshSeconds ?? 30 }} seconds</div>
              </div>
            </div>
            <p class="text-xs text-muted mt-3">
              Finalized attendance statuses: Present, Manually Verified, On Leave, Absent, Not Marked.
              GPS failure never auto-marks a student present or absent.
            </p>
          </div>
          <div class="pt-3 border-t border-border flex items-center justify-between text-xs">
            <span class="text-muted">Hostel geofence coordinates</span>
            <a routerLink="/admin/hostels" class="text-primary font-medium hover:underline">
              Manage in Hostel Management →
            </a>
          </div>
        </section>

        <!-- Academic Session & Clearance -->
        <section class="card card-pad flex flex-col justify-between gap-4">
          <div>
            <div class="flex items-center justify-between gap-2 mb-3">
              <h2 class="text-base font-semibold text-ink">Academic Session & Clearance</h2>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                (click)="openSectionModal('session')"
              >
                Edit
              </button>
            </div>
            <div class="kv">
              <div>
                <div class="k">Active session</div>
                <div class="v">{{ config()?.academicSession?.name || 'Not loaded' }}</div>
              </div>
              <div>
                <div class="k">Session dates</div>
                <div class="v">
                  @if (config()?.academicSession?.startDate) {
                    {{ config()!.academicSession.startDate }} to {{ config()!.academicSession.endDate }}
                  } @else {
                    Not loaded
                  }
                </div>
              </div>
              <div>
                <div class="k">Delayed clearance flag</div>
                <div class="v">
                  {{ config()?.academicSession?.delayedClearanceDays ?? 7 }} days open
                </div>
              </div>
            </div>
          </div>
          <div class="pt-3 border-t border-border flex items-center justify-between text-xs">
            <span class="text-muted">Mess rates, billing schedule & unfinalized late fines</span>
            <a routerLink="/admin/mess" class="text-primary font-medium hover:underline">
              Manage in Mess & Billing →
            </a>
          </div>
        </section>

        <!-- Notification Channels -->
        <section class="card card-pad">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h2 class="text-base font-semibold text-ink">System Notification Channels</h2>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              (click)="openSectionModal('notifications')"
            >
              Edit
            </button>
          </div>
          <div class="space-y-2.5 text-sm">
            <div class="flex items-center justify-between py-1.5 border-b border-border">
              <span>In-app notifications</span>
              <app-status-badge
                [label]="(config()?.notifications?.inAppEnabled ?? true) ? 'Enabled' : 'Disabled'"
                [tone]="(config()?.notifications?.inAppEnabled ?? true) ? 'success' : 'neutral'"
                [small]="true"
              />
            </div>
            <div class="flex items-center justify-between py-1.5 border-b border-border">
              <span>Email notifications</span>
              <app-status-badge
                [label]="(config()?.notifications?.emailEnabled ?? false) ? 'Enabled' : 'Disabled'"
                [tone]="(config()?.notifications?.emailEnabled ?? false) ? 'success' : 'neutral'"
                [small]="true"
              />
            </div>
            <div class="flex items-center justify-between py-1.5">
              <span>SMS alerts</span>
              <app-status-badge
                [label]="(config()?.notifications?.smsEnabled ?? false) ? 'Enabled' : 'Disabled'"
                [tone]="(config()?.notifications?.smsEnabled ?? false) ? 'success' : 'neutral'"
                [small]="true"
              />
            </div>
          </div>
        </section>

        <!-- Role Boundaries Summary -->
        <section class="card card-pad">
          <h2 class="text-base font-semibold text-ink mb-3">Portal Authorization Boundaries</h2>
          <div class="space-y-2 text-xs text-muted">
            <div class="p-2.5 rounded bg-surface-muted border border-border">
              <strong class="text-ink">Student:</strong> Own records only; GPS attendance; profile
              corrections via approval workflow; payment reference submission without uploads.
            </div>
            <div class="p-2.5 rounded bg-surface-muted border border-border">
              <strong class="text-ink">Manager / Caretaker:</strong> Assigned hostel only; room/bed
              allocation; manual attendance with reason & presence check; view-only billing; never sees
              confidential complaints against the Manager.
            </div>
            <div class="p-2.5 rounded bg-surface-muted border border-border">
              <strong class="text-ink">System Admin:</strong> University-wide oversight; sensitive
              profile corrections; departmental proxy recording (Accounts, Mess, DD Hostels) preserving
              original authority; backend-gated confidential complaint access.
            </div>
          </div>
        </section>
      </div>

      <!-- Confidential Complaint Access Governance -->
      <section class="card card-pad">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h2 class="text-base font-semibold text-ink">Confidential Complaint Access</h2>
            <p class="text-xs text-muted">
              Controlled via backend-supplied <code>confidentialComplaintsAuthorized</code>. Administrators
              cannot grant or modify their own permission. Every change is written to the backend audit trail.
            </p>
          </div>
          <app-status-badge
            [label]="hasConfidentialAccess() ? 'Your account: Authorized' : 'Your account: Standard'"
            [tone]="hasConfidentialAccess() ? 'info' : 'neutral'"
            [small]="true"
          />
        </div>

        @if (!hasConfidentialAccess()) {
          <app-alert-box
            tone="warning"
            message="Permission changes are restricted to appropriately authorized System Admin accounts. You cannot grant confidential complaint access to yourself or other administrators."
            class="block mb-3"
          />
        }

        @if (permError()) {
          <app-alert-box
            [tone]="permIsPreview() ? 'warning' : 'danger'"
            [message]="permError()!"
            class="block mb-3"
          />
        }

        @if ((config()?.adminPermissions?.length ?? 0) === 0) {
          <app-empty-state
            icon="shield"
            title="No administrator permission records loaded"
            [description]="
              isPreviewMode()
                ? 'Connect to the HMS backend to inspect or manage confidential complaint permissions.'
                : 'Administrator permission records will appear here once loaded from the backend.'
            "
          />
        } @else {
          <div class="overflow-x-auto">
            <table class="tbl w-full">
              <thead>
                <tr>
                  <th>Administrator</th>
                  <th>Username</th>
                  <th>Confidential access</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                @for (row of config()!.adminPermissions; track row.adminUserId) {
                  <tr>
                    <td class="font-medium text-ink">
                      {{ row.fullName }}
                      @if (isSelf(row)) {
                        <span class="sub">(Current account)</span>
                      }
                    </td>
                    <td class="mono">{{ row.username }}</td>
                    <td>
                      <app-status-badge
                        [label]="row.confidentialComplaintsAuthorized ? 'Authorized' : 'Not authorized'"
                        [tone]="row.confidentialComplaintsAuthorized ? 'success' : 'neutral'"
                        [small]="true"
                      />
                    </td>
                    <td>
                      @if (isSelf(row)) {
                        <span class="help text-xs">Self-modification blocked</span>
                      } @else {
                        <button
                          type="button"
                          class="btn btn-secondary btn-sm"
                          [disabled]="!hasConfidentialAccess() || togglingAdminId() === row.adminUserId"
                          (click)="toggleConfidentialPermission(row)"
                        >
                          {{ row.confidentialComplaintsAuthorized ? 'Revoke access' : 'Grant access' }}
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }

    <!-- Edit Section Modal -->
    <app-modal-dialog
      [visible]="editSection() !== null"
      [title]="editModalTitle()"
      (closed)="closeSectionModal()"
    >
      @if (saveError()) {
        <app-alert-box
          [tone]="saveIsPreview() ? 'warning' : 'danger'"
          [message]="saveError()!"
          class="block mb-4"
        />
      }

      @if (editSection() === 'attendance') {
        <form [formGroup]="attendanceForm" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <app-form-field label="Session start (PKT)" forId="cfg-start" [required]="true">
              <input id="cfg-start" type="time" class="input" formControlName="sessionStartPkt" />
            </app-form-field>
            <app-form-field label="Session end (PKT)" forId="cfg-end" [required]="true">
              <input id="cfg-end" type="time" class="input" formControlName="sessionEndPkt" />
            </app-form-field>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <app-form-field label="GPS accuracy (m)" forId="cfg-acc" [required]="true">
              <input
                id="cfg-acc"
                type="number"
                min="10"
                max="200"
                class="input"
                formControlName="gpsAccuracyThresholdMeters"
              />
            </app-form-field>
            <app-form-field label="Max GPS attempts / submission" forId="cfg-attempts" [required]="true">
              <input
                id="cfg-attempts"
                type="number"
                min="1"
                max="5"
                class="input"
                formControlName="maxGpsAttemptsPerSubmission"
              />
            </app-form-field>
            <app-form-field label="Refresh interval (s)" forId="cfg-refresh" [required]="true">
              <input
                id="cfg-refresh"
                type="number"
                min="10"
                max="300"
                class="input"
                formControlName="managerRefreshSeconds"
              />
            </app-form-field>
          </div>
        </form>
      } @else if (editSection() === 'session') {
        <form [formGroup]="sessionForm" class="space-y-4">
          <app-form-field label="Academic session name" forId="cfg-sess-name" [required]="true">
            <input
              id="cfg-sess-name"
              type="text"
              class="input"
              formControlName="name"
              placeholder="e.g. Fall 2026"
            />
          </app-form-field>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <app-form-field label="Start date" forId="cfg-sess-start" [required]="true">
              <input id="cfg-sess-start" type="date" class="input" formControlName="startDate" />
            </app-form-field>
            <app-form-field label="End date" forId="cfg-sess-end" [required]="true">
              <input id="cfg-sess-end" type="date" class="input" formControlName="endDate" />
            </app-form-field>
          </div>
          <app-form-field label="Delayed clearance threshold (days)" forId="cfg-clr-days" [required]="true">
            <input
              id="cfg-clr-days"
              type="number"
              min="1"
              max="60"
              class="input"
              formControlName="delayedClearanceDays"
            />
          </app-form-field>
        </form>
      } @else if (editSection() === 'notifications') {
        <form [formGroup]="notifForm" class="space-y-3">
          <label class="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
            <input type="checkbox" formControlName="inAppEnabled" />
            Enable in-app notifications
          </label>
          <label class="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
            <input type="checkbox" formControlName="emailEnabled" />
            Enable email notifications
          </label>
          <label class="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
            <input type="checkbox" formControlName="smsEnabled" />
            Enable SMS alerts
          </label>
        </form>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeSectionModal()">Cancel</button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="saving()"
          (click)="saveSection()"
        >
          {{ saving() ? 'Saving...' : 'Save changes' }}
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminConfigComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/config');
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly hasConfidentialAccess = computed(() => this.auth.hasConfidentialAccess());
  protected readonly currentUserId = computed(() => this.auth.currentUser()?.id ?? null);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly config = signal<AdminSystemConfigOverview | null>(null);

  protected readonly editSection = signal<EditSection>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saveIsPreview = signal(false);

  protected readonly togglingAdminId = signal<string | null>(null);
  protected readonly permError = signal<string | null>(null);
  protected readonly permIsPreview = signal(false);

  protected readonly attendanceForm = this.fb.nonNullable.group({
    sessionStartPkt: ['22:30', Validators.required],
    sessionEndPkt: ['23:30', Validators.required],
    gpsAccuracyThresholdMeters: [50, [Validators.required, Validators.min(10), Validators.max(200)]],
    maxGpsAttemptsPerSubmission: [3, [Validators.required, Validators.min(1), Validators.max(5)]],
    managerRefreshSeconds: [30, [Validators.required, Validators.min(10), Validators.max(300)]],
  });

  protected readonly sessionForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    startDate: ['', Validators.required],
    endDate: ['', Validators.required],
    delayedClearanceDays: [7, [Validators.required, Validators.min(1), Validators.max(60)]],
  });

  protected readonly notifForm = this.fb.nonNullable.group({
    inAppEnabled: [true],
    emailEnabled: [false],
    smsEnabled: [false],
  });

  protected readonly editModalTitle = computed(() => {
    switch (this.editSection()) {
      case 'attendance':
        return 'Edit Attendance & GPS Policy';
      case 'session':
        return 'Edit Academic Session & Clearance';
      case 'notifications':
        return 'Edit Notification Channels';
      default:
        return 'Edit configuration';
    }
  });

  ngOnInit(): void {
    void this.loadConfig();
  }

  protected async loadConfig(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.adminApi.getSystemConfig();
    this.loading.set(false);
    if (res.ok && res.data) {
      this.config.set(res.data);
    } else if (res.isPreviewUnavailable) {
      this.config.set(null);
    } else {
      this.error.set(res.error || 'Unable to load system configuration.');
    }
  }

  protected isSelf(row: AdminAccountPermissionRow): boolean {
    return this.currentUserId() !== null && this.currentUserId() === row.adminUserId;
  }

  protected openSectionModal(section: Exclude<EditSection, null>): void {
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    const cfg = this.config();
    if (section === 'attendance') {
      this.attendanceForm.reset({
        sessionStartPkt: cfg?.attendance.sessionStartPkt ?? '22:30',
        sessionEndPkt: cfg?.attendance.sessionEndPkt ?? '23:30',
        gpsAccuracyThresholdMeters: cfg?.attendance.gpsAccuracyThresholdMeters ?? 50,
        maxGpsAttemptsPerSubmission: cfg?.attendance.maxGpsAttemptsPerSubmission ?? 3,
        managerRefreshSeconds: cfg?.attendance.managerRefreshSeconds ?? 30,
      });
    } else if (section === 'session') {
      this.sessionForm.reset({
        name: cfg?.academicSession.name ?? '',
        startDate: cfg?.academicSession.startDate ?? '',
        endDate: cfg?.academicSession.endDate ?? '',
        delayedClearanceDays: cfg?.academicSession.delayedClearanceDays ?? 7,
      });
    } else {
      this.notifForm.reset({
        inAppEnabled: cfg?.notifications.inAppEnabled ?? true,
        emailEnabled: cfg?.notifications.emailEnabled ?? false,
        smsEnabled: cfg?.notifications.smsEnabled ?? false,
      });
    }
    this.editSection.set(section);
  }

  protected closeSectionModal(): void {
    this.editSection.set(null);
    this.saveError.set(null);
  }

  protected async saveSection(): Promise<void> {
    const section = this.editSection();
    if (!section) return;

    let values: Record<string, unknown>;
    if (section === 'attendance') {
      if (this.attendanceForm.invalid) {
        this.attendanceForm.markAllAsTouched();
        return;
      }
      values = this.attendanceForm.getRawValue();
    } else if (section === 'session') {
      if (this.sessionForm.invalid) {
        this.sessionForm.markAllAsTouched();
        return;
      }
      values = this.sessionForm.getRawValue();
    } else {
      values = this.notifForm.getRawValue();
    }

    this.saving.set(true);
    this.saveError.set(null);
    this.saveIsPreview.set(false);
    const res = await this.adminApi.updateSystemConfigSection(section, values);
    this.saving.set(false);
    if (res.ok) {
      this.toast.show('System configuration updated.', 'success');
      this.closeSectionModal();
      await this.loadConfig();
    } else {
      this.saveError.set(res.error);
      this.saveIsPreview.set(res.isPreviewUnavailable);
    }
  }

  protected async toggleConfidentialPermission(row: AdminAccountPermissionRow): Promise<void> {
    if (this.isSelf(row) || !this.hasConfidentialAccess()) return;
    this.togglingAdminId.set(row.adminUserId);
    this.permError.set(null);
    this.permIsPreview.set(false);
    const res = await this.adminApi.setConfidentialComplaintPermission(
      row.adminUserId,
      !row.confidentialComplaintsAuthorized,
    );
    this.togglingAdminId.set(null);
    if (res.ok) {
      this.toast.show('Confidential complaint permission updated and logged.', 'success');
      await this.loadConfig();
    } else {
      this.permError.set(res.error);
      this.permIsPreview.set(res.isPreviewUnavailable);
    }
  }
}
