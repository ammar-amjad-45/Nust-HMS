import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { AdminComplaintRow, isConfidentialComplaint } from '../../../core/models/admin.models';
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
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { TabOption, TabsComponent } from '../../../shared/components/tabs/tabs.component';
import { TimelineComponent, TimelineEntry } from '../../../shared/components/timeline/timeline.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

type ComplaintsTab = 'ordinary' | 'maintenance' | 'confidential';

@Component({
  selector: 'app-admin-complaints',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    TabsComponent,
    DataTableComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    ModalDialogComponent,
    FormFieldComponent,
    TimelineComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="Complaints & Maintenance Monitoring"
      subtitle="University-wide oversight of ordinary complaints, maintenance requests, and authorized confidential complaints."
      [crumbs]="breadcrumbs"
    >
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadActiveTab()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend complaint and maintenance endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <app-tabs
      [tabs]="tabs()"
      [activeKey]="activeTab()"
      ariaLabel="Complaints and maintenance views"
      (activeKeyChange)="onTabChange($event)"
    />

    @if (activeTab() === 'confidential' && !hasConfidentialAccess()) {
      <div class="card card-pad">
        <app-empty-state
          icon="lock"
          title="Confidential complaints access restricted"
          description="Your System Admin account does not have backend-granted confidential complaint permission. Confidential records, counts, and audit entries are excluded across all views. Only an appropriately authorized administrator can grant this permission."
        />
      </div>
    } @else {
      @if (activeTab() === 'confidential') {
        <app-alert-box
          tone="warning"
          title="Authorized confidential complaint channel"
          message="These complaints involve a Hostel Manager and are completely hidden from the concerned Manager and their Caretakers. Every view, investigation note, and resolution is recorded in the backend audit log."
          class="block mb-4"
        />
      } @else {
        <app-alert-box
          tone="info"
          message="Ordinary complaints and maintenance requests are monitored read-only at the Admin level. Hostel Managers handle operational resolution."
          class="block mb-4"
        />
      }

      <app-data-table
        [rows]="visibleRows()"
        [columns]="columns()"
        [filters]="filters()"
        [loading]="loading()"
        [error]="error()"
        searchPlaceholder="Search by reference, student, hostel, or category"
        [ariaLabel]="tableAriaLabel()"
        noun="records"
        [emptyIcon]="activeTab() === 'maintenance' ? 'wrench' : 'message'"
        [emptyTitle]="emptyTitle()"
        [emptyDescription]="emptyDescription()"
        (retry)="loadActiveTab()"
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
            @case ('category') {
              <span>{{ row.extraMeta?.category || row.type }}</span>
              @if (activeTab() === 'confidential' && row.againstManagerName) {
                <div class="sub">Against: {{ row.againstManagerName }}</div>
              }
            }
            @case ('date') {
              <span>{{ formatDate(row.createdAt) }}</span>
            }
            @case ('status') {
              <app-status-badge [label]="row.status" [small]="true" />
            }
            @case ('actions') {
              <button type="button" class="btn btn-secondary btn-sm" (click)="openDetail(row)">
                View
              </button>
            }
          }
        </ng-template>
      </app-data-table>
    }

    <!-- Record detail & authorized confidential investigation modal -->
    <app-modal-dialog
      [visible]="selectedRow() !== null"
      [title]="selectedRow()?.id || 'Record detail'"
      [subtitle]="selectedRow() ? (selectedRow()!.extraMeta?.category || selectedRow()!.type) + ' · ' + selectedRow()!.hostelName : ''"
      [wide]="true"
      (closed)="closeDetail()"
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
              <div class="k">Status</div>
              <div class="v"><app-status-badge [label]="row.status" [small]="true" /></div>
            </div>
            <div>
              <div class="k">Submitted</div>
              <div class="v">{{ formatDate(row.createdAt) }}</div>
            </div>
            @if (row.againstManagerName) {
              <div>
                <div class="k">Concerned Manager</div>
                <div class="v">{{ row.againstManagerName }}</div>
              </div>
            }
          </div>

          <div class="p-3 bg-surface-muted rounded border border-border text-sm text-ink">
            {{ row.summary }}
          </div>

          @if (row.timeline.length) {
            <div>
              <h4 class="text-sm font-semibold text-ink mb-2">History & Notes</h4>
              <app-timeline [entries]="toTimeline(row)" />
            </div>
          }

          @if (activeTab() === 'confidential' && hasConfidentialAccess() && row.status !== 'Resolved' && row.status !== 'Closed') {
            <div class="border-t border-border pt-4 space-y-4">
              @if (actionError()) {
                <app-alert-box
                  [tone]="actionIsPreview() ? 'warning' : 'danger'"
                  [message]="actionError()!"
                />
              }

              <form [formGroup]="noteForm" (ngSubmit)="submitInvestigationNote()" class="space-y-3">
                <app-form-field
                  label="Add confidential investigation note"
                  forId="conf-note"
                  [required]="true"
                  hint="Audited on the backend and never visible to the concerned Manager or Caretakers."
                  [error]="noteForm.controls.note.touched && noteForm.controls.note.invalid ? 'Please enter an investigation note (at least 10 characters).' : ''"
                >
                  <textarea
                    id="conf-note"
                    rows="2"
                    class="input"
                    formControlName="note"
                    placeholder="Record factual investigation findings or follow-up steps..."
                  ></textarea>
                </app-form-field>
                <div class="flex flex-wrap gap-2">
                  <button type="submit" class="btn btn-secondary btn-sm" [disabled]="submitting()">
                    Add investigation note
                  </button>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    [disabled]="submitting()"
                    (click)="openResolveMode.set(true)"
                  >
                    Resolve complaint
                  </button>
                </div>
              </form>

              @if (openResolveMode()) {
                <form
                  [formGroup]="resolveForm"
                  (ngSubmit)="submitResolve()"
                  class="p-3 rounded border border-border bg-surface-muted space-y-3"
                >
                  <app-form-field
                    label="Final resolution summary"
                    forId="conf-resolution"
                    [required]="true"
                    [error]="resolveForm.controls.resolution.touched && resolveForm.controls.resolution.invalid ? 'Please enter a resolution summary (at least 10 characters).' : ''"
                  >
                    <textarea
                      id="conf-resolution"
                      rows="3"
                      class="input"
                      formControlName="resolution"
                      placeholder="Summarize the administrative outcome and closing remarks..."
                    ></textarea>
                  </app-form-field>
                  <div class="flex gap-2">
                    <button type="submit" class="btn btn-primary btn-sm" [disabled]="submitting()">
                      Confirm resolution
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      (click)="openResolveMode.set(false)"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              }
            </div>
          }
        </div>
      }
      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closeDetail()">Close</button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminComplaintsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/complaints');
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly hasConfidentialAccess = computed(() => this.auth.hasConfidentialAccess());

  protected readonly activeTab = signal<ComplaintsTab>('ordinary');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly rows = signal<readonly AdminComplaintRow[]>([]);
  protected readonly selectedRow = signal<AdminComplaintRow | null>(null);
  protected readonly openResolveMode = signal(false);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly noteForm = this.fb.nonNullable.group({
    note: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(1000)]],
  });

  protected readonly resolveForm = this.fb.nonNullable.group({
    resolution: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(1000)]],
  });

  protected readonly tabs = computed<readonly TabOption[]>(() => [
    { key: 'ordinary', label: 'Ordinary complaints' },
    { key: 'maintenance', label: 'Maintenance' },
    { key: 'confidential', label: 'Confidential complaints' },
  ]);

  /**
   * Defensive client-side strip in addition to mandatory backend exclusion.
   */
  protected readonly visibleRows = computed(() => {
    const items = this.rows();
    if (this.activeTab() === 'ordinary' || !this.hasConfidentialAccess()) {
      return items.filter((r) => !isConfidentialComplaint(r));
    }
    return items;
  });

  protected readonly columns = computed<readonly TableColumn<AdminComplaintRow>[]>(() => [
    { key: 'ref', label: 'Reference', value: (r) => r.id },
    {
      key: 'student',
      label: 'Student',
      main: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    { key: 'hostel', label: 'Hostel', value: (r) => r.hostelName },
    { key: 'category', label: 'Category', value: (r) => r.extraMeta?.category || r.type },
    { key: 'date', label: 'Submitted', value: (r) => r.createdAt },
    { key: 'status', label: 'Status', value: (r) => r.status },
    { key: 'actions', label: 'Action', sortable: false },
  ]);

  protected readonly filters = computed<readonly TableFilter<AdminComplaintRow>[]>(() => {
    const hostels = Array.from(new Set(this.visibleRows().map((r) => r.hostelName))).sort();
    const statuses = Array.from(new Set(this.visibleRows().map((r) => r.status))).sort();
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

  protected readonly tableAriaLabel = computed(() => {
    switch (this.activeTab()) {
      case 'maintenance':
        return 'University-wide maintenance requests';
      case 'confidential':
        return 'Confidential complaints';
      default:
        return 'University-wide ordinary complaints';
    }
  });

  protected readonly emptyTitle = computed(() => {
    switch (this.activeTab()) {
      case 'maintenance':
        return 'No maintenance requests loaded';
      case 'confidential':
        return 'No confidential complaints loaded';
      default:
        return 'No ordinary complaints loaded';
    }
  });

  protected readonly emptyDescription = computed(() => {
    if (this.isPreviewMode()) {
      return 'Connect to the HMS backend to monitor complaints and maintenance records.';
    }
    return 'Matching records will appear here once submitted.';
  });

  ngOnInit(): void {
    void this.loadActiveTab();
  }

  protected onTabChange(key: string): void {
    const next = key as ComplaintsTab;
    this.activeTab.set(next);
    void this.loadActiveTab();
  }

  protected async loadActiveTab(): Promise<void> {
    if (this.activeTab() === 'confidential' && !this.hasConfidentialAccess()) {
      this.rows.set([]);
      this.error.set(null);
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    const res = await this.adminApi.getComplaintsAndMaintenance(this.activeTab());
    this.loading.set(false);
    if (res.ok && res.data) {
      this.rows.set(res.data);
    } else if (res.isPreviewUnavailable) {
      this.rows.set([]);
    } else {
      this.error.set(res.error || 'Unable to load records.');
    }
  }

  protected openDetail(row: AdminComplaintRow): void {
    this.selectedRow.set(row);
    this.openResolveMode.set(false);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.noteForm.reset({ note: '' });
    this.resolveForm.reset({ resolution: '' });
  }

  protected closeDetail(): void {
    this.selectedRow.set(null);
    this.openResolveMode.set(false);
    this.actionError.set(null);
  }

  protected async submitInvestigationNote(): Promise<void> {
    const row = this.selectedRow();
    if (!row || this.noteForm.invalid) {
      this.noteForm.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.adminApi.addConfidentialInvestigationNote({
      requestId: row.id,
      note: this.noteForm.getRawValue().note.trim(),
    });
    this.submitting.set(false);
    if (res.ok) {
      this.toast.show('Investigation note recorded.', 'success');
      this.noteForm.reset({ note: '' });
      await this.loadActiveTab();
      this.closeDetail();
    } else {
      this.actionError.set(res.error);
      this.actionIsPreview.set(res.isPreviewUnavailable);
    }
  }

  protected async submitResolve(): Promise<void> {
    const row = this.selectedRow();
    if (!row || this.resolveForm.invalid) {
      this.resolveForm.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    const res = await this.adminApi.resolveConfidentialComplaint(
      row.id,
      this.resolveForm.getRawValue().resolution.trim(),
    );
    this.submitting.set(false);
    if (res.ok) {
      this.toast.show('Confidential complaint resolved.', 'success');
      await this.loadActiveTab();
      this.closeDetail();
    } else {
      this.actionError.set(res.error);
      this.actionIsPreview.set(res.isPreviewUnavailable);
    }
  }

  protected toTimeline(row: AdminComplaintRow): readonly TimelineEntry[] {
    return (row.timeline ?? []).map((item) => ({
      timestamp: formatDisplayDate(item.timestamp),
      actor: item.actor,
      role: item.role,
      text: item.text,
      note: item.note,
    }));
  }

  protected formatDate(value?: string | null): string {
    return formatDisplayDate(value);
  }
}
