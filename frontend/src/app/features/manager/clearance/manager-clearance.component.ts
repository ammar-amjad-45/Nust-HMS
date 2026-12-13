import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ManagerRequestRecord } from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ClearanceCheckRecord } from '../../../core/models/student.models';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { StatusTone } from '../../../shared/components/status-badge/status-map';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

/**
 * Manager Hostel Clearance module (`/manager/clearance`).
 *
 * Finalized policy compliance:
 * - Manager performs the room, keys, and vacating inspection check.
 * - Mess Department verifies outstanding mess bills; Accounts Department verifies other dues.
 * - Manager can complete final clearance ONLY after all three checks are Approved.
 */
@Component({
  selector: 'app-manager-clearance',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    SegmentedControlComponent,
    DataTableComponent,
    StatusBadgeComponent,
    RequestDetailDialogComponent,
    ModalDialogComponent,
    FormFieldComponent,
  ],
  template: `
    <app-page-header
      title="Hostel Clearance"
      subtitle="Complete room/key/vacating checks and finalize clearance once all three departmental checks are approved."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live hostel clearance cases are not loaded in Development Preview mode."
        />
      }

      <app-alert-box
        tone="info"
        title="Three-department clearance gate"
        message="Final hostel clearance can only be completed after Hostel Manager (room, keys, and vacating), Mess Department, and Accounts Department checks are all Approved."
      />

      <app-segmented-control
        ariaLabel="Clearance queue"
        [options]="queueOptions()"
        [value]="activeQueue()"
        (valueChange)="activeQueue.set($event)"
      />

      <app-data-table
        [rows]="filteredRows()"
        [columns]="columns"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by student, CMS ID, or case ID"
        ariaLabel="Hostel clearance cases"
        noun="cases"
        emptyIcon="clipcheck"
        emptyTitle="Nothing in this queue"
        emptyDescription="Student hostel clearance cases for your assigned hostel appear here."
        (retry)="loadRequests()"
      >
        <ng-template #cell let-row let-col="column">
          @switch (col.key) {
            @case ('student') {
              <span class="font-medium text-[#142F50]">{{ row.student.fullName }}</span>
              <span class="sub mono">CMS {{ row.student.cmsId }}</span>
            }
            @case ('request') {
              <button type="button" class="row-btn" (click)="selectedRequest.set(row)">
                {{ row.summary }}
              </button>
              <span class="sub mono">{{ row.id }}</span>
            }
            @case ('checks') {
              <div class="flex flex-wrap gap-1">
                @for (chk of checksFor(row); track chk.department) {
                  <app-status-badge
                    [label]="shortDept(chk.department) + ': ' + chk.status"
                    [tone]="toneForCheck(chk.status)"
                    [small]="true"
                  />
                }
              </div>
            }
            @case ('submitted') {
              <span>{{ formatDate(row.createdAt) }}</span>
            }
            @case ('status') {
              <app-status-badge [label]="row.status" [small]="true" />
            }
          }
        </ng-template>
      </app-data-table>
    </div>

    <app-request-detail-dialog
      [request]="selectedRequest()"
      [studentSummary]="selectedRequest()?.student ?? null"
      (closed)="selectedRequest.set(null)"
    >
      <ng-container actions>
        @if (selectedRequest(); as r) {
          @if (r.status !== 'Completed') {
            @if (managerCheckStatus(r) === 'Pending') {
              <button type="button" class="btn btn-primary" (click)="openCheckModal(r)">
                Complete room, key &amp; vacating check
              </button>
            }
            @if (managerCheckStatus(r) === 'Approved') {
              <button
                type="button"
                class="btn"
                [class.btn-primary]="allChecksApproved(r)"
                [class.btn-secondary]="!allChecksApproved(r)"
                [disabled]="!allChecksApproved(r)"
                (click)="onFinalizeClearance(r)"
              >
                {{
                  allChecksApproved(r)
                    ? 'Complete final clearance'
                    : 'Final clearance (waiting for Mess & Accounts)'
                }}
              </button>
            }
          }
        }
      </ng-container>
    </app-request-detail-dialog>

    <!-- Manager Room / Key / Vacating Checklist Modal -->
    <app-modal-dialog
      [visible]="checkTarget() !== null"
      title="Hostel Manager clearance check"
      [subtitle]="
        checkTarget() ? checkTarget()!.student.fullName + ' · ' + checkTarget()!.id : ''
      "
      (closed)="closeCheckModal()"
    >
      <form
        id="managerCheckForm"
        class="stack"
        style="gap: 12px"
        [formGroup]="checkForm"
        (ngSubmit)="submitManagerCheck()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Action failed'"
            [message]="actionError()!"
          />
        }

        <label class="flex items-start gap-2.5 text-[14px] text-[#142F50] cursor-pointer">
          <input type="checkbox" formControlName="roomInspected" class="mt-1" />
          <span>Room inspected; no damage outstanding <span class="text-[#C62828]">*</span></span>
        </label>

        <label class="flex items-start gap-2.5 text-[14px] text-[#142F50] cursor-pointer">
          <input type="checkbox" formControlName="keysReturned" class="mt-1" />
          <span>Room and cupboard keys returned <span class="text-[#C62828]">*</span></span>
        </label>

        <label class="flex items-start gap-2.5 text-[14px] text-[#142F50] cursor-pointer">
          <input type="checkbox" formControlName="vacatingConfirmed" class="mt-1" />
          <span>
            Student has vacated or will vacate on the stated date
            <span class="text-[#C62828]">*</span>
          </span>
        </label>

        @if (checklistIncomplete()) {
          <div class="field-error" role="alert">
            <app-icon name="alert" size="sm" />
            <span>Confirm all three room, key, and vacating checks before approving.</span>
          </div>
        }

        <app-form-field label="Note (optional)" forId="clr-note" [fullWidth]="true">
          <textarea id="clr-note" class="control" rows="2" formControlName="note"></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="closeCheckModal()">
          Cancel
        </button>
        <button type="submit" form="managerCheckForm" class="btn btn-primary" [disabled]="submitting()">
          Approve check
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class ManagerClearanceComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/clearance');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly requests = signal<readonly ManagerRequestRecord[]>([]);
  protected readonly activeQueue = signal('open');
  protected readonly selectedRequest = signal<ManagerRequestRecord | null>(null);

  protected readonly checkTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly checkForm = this.fb.nonNullable.group({
    roomInspected: [false, Validators.requiredTrue],
    keysReturned: [false, Validators.requiredTrue],
    vacatingConfirmed: [false, Validators.requiredTrue],
    note: ['', Validators.maxLength(300)],
  });

  protected readonly queueOptions = computed<readonly SegmentedOption[]>(() => [
    {
      value: 'open',
      label: 'In progress',
      count: this.requests().filter((r) => r.status !== 'Completed').length,
    },
    {
      value: 'completed',
      label: 'Completed',
      count: this.requests().filter((r) => r.status === 'Completed').length,
    },
  ]);

  protected readonly filteredRows = computed(() =>
    this.activeQueue() === 'open'
      ? this.requests().filter((r) => r.status !== 'Completed')
      : this.requests().filter((r) => r.status === 'Completed'),
  );

  protected readonly columns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'request', label: 'Clearance', value: (r) => `${r.summary} ${r.id}` },
    { key: 'checks', label: 'Checks', value: () => '' },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
  ];

  ngOnInit(): void {
    void this.loadRequests();
  }

  protected async loadRequests(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.managerApi.getRequests('clearance');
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

  protected checksFor(r: ManagerRequestRecord): readonly ClearanceCheckRecord[] {
    return r.clearanceMeta?.checks ?? r.extraMeta?.clearanceChecks ?? [];
  }

  protected managerCheckStatus(r: ManagerRequestRecord): string {
    return (
      this.checksFor(r).find((c) => c.department === 'Hostel Manager')?.status ?? 'Pending'
    );
  }

  protected allChecksApproved(r: ManagerRequestRecord): boolean {
    const checks = this.checksFor(r);
    const hasManager = checks.some(
      (c) => c.department === 'Hostel Manager' && c.status === 'Approved',
    );
    const hasMess = checks.some(
      (c) => c.department === 'Mess Department' && c.status === 'Approved',
    );
    const hasAccounts = checks.some(
      (c) => c.department === 'Accounts Department' && c.status === 'Approved',
    );
    return hasManager && hasMess && hasAccounts;
  }

  protected shortDept(dept: ClearanceCheckRecord['department']): string {
    if (dept === 'Hostel Manager') {
      return 'Manager';
    }
    return dept === 'Mess Department' ? 'Mess' : 'Accounts';
  }

  protected toneForCheck(status: ClearanceCheckRecord['status']): StatusTone {
    if (status === 'Approved') {
      return 'success';
    }
    return status === 'Not cleared' ? 'danger' : 'warning';
  }

  protected openCheckModal(req: ManagerRequestRecord): void {
    this.selectedRequest.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.checkForm.reset({
      roomInspected: false,
      keysReturned: false,
      vacatingConfirmed: false,
      note: '',
    });
    this.checkTarget.set(req);
  }

  protected closeCheckModal(): void {
    if (this.submitting()) {
      return;
    }
    this.checkTarget.set(null);
  }

  protected checklistIncomplete(): boolean {
    const f = this.checkForm;
    return (
      (f.touched || f.dirty) &&
      (f.controls.roomInspected.invalid ||
        f.controls.keysReturned.invalid ||
        f.controls.vacatingConfirmed.invalid)
    );
  }

  protected async submitManagerCheck(): Promise<void> {
    const target = this.checkTarget();
    if (!target) {
      return;
    }
    this.checkForm.markAllAsTouched();
    if (this.checkForm.invalid) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.managerApi.approveManagerClearanceCheck({
      requestId: target.id,
      roomInspected: true,
      keysReturned: true,
      vacatingConfirmed: true,
      note: this.checkForm.controls.note.value.trim() || undefined,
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
    if (res.data) {
      this.requests.update((list) => list.map((r) => (r.id === res.data!.id ? res.data! : r)));
    }
    this.checkTarget.set(null);
    this.toast.show('Hostel Manager check approved.', 'success');
  }

  protected async onFinalizeClearance(req: ManagerRequestRecord): Promise<void> {
    if (!this.allChecksApproved(req)) {
      this.toast.show(
        'Final clearance is available only after Manager, Mess, and Accounts checks are all approved.',
        'warning',
      );
      return;
    }
    const ok = await this.confirmDialog.confirm({
      title: 'Complete final clearance?',
      message: `${req.student.fullName}’s allocated bed will be released and a clearance reference issued.`,
      confirmLabel: 'Complete clearance',
    });
    if (!ok) {
      return;
    }

    const res = await this.managerApi.completeFinalClearance(req.id);
    if (!res.ok) {
      this.toast.show(
        res.error || 'Unable to complete final clearance.',
        res.isPreviewUnavailable ? 'warning' : 'danger',
      );
      return;
    }
    if (res.data) {
      this.requests.update((list) => list.map((r) => (r.id === res.data!.id ? res.data! : r)));
    }
    this.selectedRequest.set(null);
    this.toast.show('Final clearance completed. Bed released.', 'success');
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
