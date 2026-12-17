import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { environment } from '../../../environments/environment';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { AlertBoxComponent } from '../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../shared/components/app-icon/app-icon.component';
import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo.component';
import { ALL_ICON_NAMES, IconName } from '../../shared/components/app-icon/icon-paths';
import {
  AttendanceCardComponent,
  AttendanceSessionState,
} from '../../shared/components/attendance-card/attendance-card.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../shared/components/error-state/error-state.component';
import { FormFieldComponent } from '../../shared/components/form-field/form-field.component';
import { KpiStatCardComponent } from '../../shared/components/kpi-stat-card/kpi-stat-card.component';
import { LoadingSkeletonComponent } from '../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../shared/components/modal-dialog/modal-dialog.component';
import {
  BreadcrumbItem,
  PageHeaderComponent,
} from '../../shared/components/page-header/page-header.component';
import {
  SegmentedControlComponent,
  SegmentedOption,
} from '../../shared/components/segmented-control/segmented-control.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { StatusTone } from '../../shared/components/status-badge/status-map';
import { TabOption, TabsComponent } from '../../shared/components/tabs/tabs.component';
import { TimelineComponent, TimelineEntry } from '../../shared/components/timeline/timeline.component';

interface ColorToken {
  readonly name: string;
  readonly cssVar: string;
  readonly hex: string;
  readonly usage: string;
}

interface StructuralRow {
  readonly code: string;
  readonly label: string;
  readonly category: 'Category A' | 'Category B';
  readonly count: number;
  readonly state: string;
}

@Component({
  selector: 'app-design-system',
  imports: [
    ReactiveFormsModule,
    AppIconComponent,
    BrandLogoComponent,
    PageHeaderComponent,
    StatusBadgeComponent,
    AlertBoxComponent,
    KpiStatCardComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    TabsComponent,
    SegmentedControlComponent,
    DataTableComponent,
    ModalDialogComponent,
    AttendanceCardComponent,
    TimelineComponent,
    FormFieldComponent,
  ],
  template: `
    <div class="app">
      <header class="hdr">
        <div class="hdr-l flex items-center gap-2.5 min-w-0">
          <app-brand-logo variant="navbar" />
          <span class="hdr-div" aria-hidden="true"></span>
          <span class="hdr-title whitespace-nowrap">
            <span class="full">{{ env.appName }}</span>
            <span class="short">{{ env.shortName }}</span>
          </span>
          <span class="hdr-tag">Phase 3 · Design System</span>
        </div>
        <div class="hdr-r">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            (click)="openToast('info', 'Design system tokens loaded cleanly.')"
          >
            <app-icon name="bell" size="sm" />
            Test Toast
          </button>
        </div>
      </header>

      <main class="main" id="main">
        <div class="page">
          <app-page-header
            title="Design System & Reusable Components"
            subtitle="Exact reproduction of approved NUST HMS tokens, typography, 60+ prototype SVG icons, controls, tables, dialogs, and responsive states. Zero operational demonstration data."
            [crumbs]="crumbs"
          >
            <ng-container actions>
              <button
                type="button"
                class="btn btn-secondary"
                (click)="modalOpen.set(true)"
              >
                <app-icon name="layers" size="sm" />
                Open Modal Dialog
              </button>
              <button
                type="button"
                class="btn btn-primary"
                (click)="triggerConfirm(false)"
              >
                <app-icon name="check" size="sm" />
                Confirm Dialog
              </button>
            </ng-container>
          </app-page-header>

          <!-- 1. Palette & Typography -->
          <section class="card card-pad stack" aria-labelledby="sec-tokens">
            <div class="card-head">
              <div>
                <h2 id="sec-tokens">Brand Palette & Semantic Tokens</h2>
                <p class="sub">Light theme only · Stage 1 design tokens</p>
              </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              @for (token of brandTokens; track token.cssVar) {
                <div class="rounded-lg border border-[#DDE3EA] overflow-hidden bg-white">
                  <div
                    class="h-12 border-b border-[#EEF1F4]"
                    [style.background]="token.hex"
                  ></div>
                  <div class="p-2.5">
                    <div class="text-[13px] font-semibold text-[#142F50]">{{ token.name }}</div>
                    <div class="mono text-[#5B6675]">{{ token.hex }}</div>
                    <div class="help mt-0.5">{{ token.usage }}</div>
                  </div>
                </div>
              }
            </div>

            <div class="pt-3 border-t border-[#EEF1F4] grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="stack" style="gap: 6px">
                <h1>Heading 1 · 24px / 32px · 600</h1>
                <h2>Heading 2 · 18px / 26px · 600</h2>
                <h3>Heading 3 · 15px / 22px · 600</h3>
              </div>
              <div class="stack" style="gap: 6px">
                <p>Body text · 14px / 22px · Weight 400 · Aptos / Inter sans-serif.</p>
                <p class="muted">Muted secondary text · #5B6675.</p>
                <p class="help">Helper caption · 12px / 16px · #667085.</p>
                <p class="mono">Monospace reference · 12px · REF-0000</p>
              </div>
            </div>
          </section>

          <!-- 2. Buttons, Badges & Alerts -->
          <div class="two-col">
            <section class="card card-pad stack" aria-labelledby="sec-buttons">
              <h2 id="sec-buttons">Buttons & Variants</h2>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" class="btn btn-primary">
                  <app-icon name="plus" size="sm" />
                  Primary
                </button>
                <button type="button" class="btn btn-secondary">Secondary</button>
                <button type="button" class="btn btn-ghost">Ghost</button>
                <button type="button" class="btn btn-danger">Danger</button>
                <button type="button" class="btn btn-danger-outline">Danger Outline</button>
                <button type="button" class="btn btn-ghost-danger">Ghost Danger</button>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" class="btn btn-primary btn-sm">Small (34px)</button>
                <button type="button" class="btn btn-primary btn-lg">Large (48px)</button>
                <button type="button" class="btn btn-secondary btn-icon" aria-label="Refresh">
                  <app-icon name="refresh" />
                </button>
                <button type="button" class="btn btn-primary" disabled>Disabled</button>
                <button type="button" class="btn btn-primary" disabled>
                  <span class="spinner"></span>
                  Processing…
                </button>
              </div>

              <div class="pt-3 border-t border-[#EEF1F4] stack" style="gap: 8px">
                <h3>Status Badges (Unified Tone Map)</h3>
                <div class="flex flex-wrap gap-2">
                  <app-status-badge label="Approved" />
                  <app-status-badge label="Pending" />
                  <app-status-badge label="Rejected" />
                  <app-status-badge label="Forwarded" />
                  <app-status-badge label="Draft" />
                </div>
                <div class="flex flex-wrap gap-2">
                  <app-status-badge label="Verified" [small]="true" />
                  <app-status-badge label="Pending Verification" [small]="true" />
                  <app-status-badge label="Absent" [small]="true" />
                  <app-status-badge label="On Leave" [small]="true" />
                  <app-status-badge label="Not Marked" [small]="true" />
                </div>
              </div>
            </section>

            <section class="card card-pad stack" aria-labelledby="sec-alerts">
              <h2 id="sec-alerts">Inline Alerts & Toasts</h2>
              <app-alert-box
                tone="success"
                title="Success feedback"
                message="Operation completed and confirmed by the server."
              />
              <app-alert-box
                tone="warning"
                title="Attention needed"
                message="Review required before proceeding."
              />
              <app-alert-box
                tone="danger"
                title="Action failed"
                message="Validation error or server rejection message."
              />
              <app-alert-box
                tone="info"
                title="Informational notice"
                message="Contextual guidance for the current workflow."
              />
              <div class="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  (click)="openToast('success', 'Saved cleanly.', 'Success')"
                >
                  Success Toast
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  (click)="openToast('warning', 'Check required fields.', 'Notice')"
                >
                  Warning Toast
                </button>
                <button
                  type="button"
                  class="btn btn-danger-outline btn-sm"
                  (click)="triggerConfirm(true)"
                >
                  Danger Confirm
                </button>
              </div>
            </section>
          </div>

          <!-- 3. KPI Cards & Shared Attendance Card -->
          <section class="stack" aria-labelledby="sec-metrics">
            <h2 id="sec-metrics">KPI Stat Cards (Empty / Unavailable State — No Trend Arrows)</h2>
            <div class="hms-grid">
              <app-kpi-stat-card label="Metric A" value="—" subtext="Awaiting backend API data" />
              <app-kpi-stat-card label="Metric B" [value]="0" subtext="Empty count state" />
              <app-kpi-stat-card label="Metric C" value="—" subtext="No decorative trend arrows" />
              <app-kpi-stat-card
                label="Text Metric"
                value="Unavailable"
                [isTextValue]="true"
                subtext="Standard unavailable copy"
              />
            </div>
          </section>

          <div class="two-col">
            <div class="stack">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2>Shared Attendance Card (Container-Query Responsive)</h2>
                <app-segmented-control
                  ariaLabel="Preview session state"
                  [options]="sessionStateOptions"
                  [(value)]="sessionPreviewState"
                />
              </div>
              <app-attendance-card
                [sessionState]="sessionPreviewStateTyped()"
                context="API-ready empty state (zero fabricated attendance counts)"
                [stats]="{ present: 0, expected: 0, gps: 0, manual: 0 }"
              >
                <ng-container footer>
                  <span class="help">Connects to /api/v1 attendance endpoint</span>
                  <button type="button" class="btn btn-secondary btn-sm" disabled>
                    <app-icon name="pin" size="sm" />
                    Action Slot
                  </button>
                </ng-container>
              </app-attendance-card>
            </div>

            <section class="card card-pad stack" aria-labelledby="sec-timeline">
              <h2 id="sec-timeline">Vertical Timeline Component</h2>
              <app-timeline [entries]="abstractTimeline" />
            </section>
          </div>

          <!-- 4. Tabs, Segmented Control & Reusable Data Table -->
          <section class="stack" aria-labelledby="sec-table">
            <div class="card-head items-center">
              <div>
                <h2 id="sec-table">Tabs, Segmented Control & Reusable Data Table</h2>
                <p class="help">
                  Switch table modes to inspect Empty, Loading Skeleton, Error Retry, and Abstract Structure states (collapses to row cards below 768px).
                </p>
              </div>
              <app-segmented-control
                ariaLabel="Table state preview"
                [options]="tableModeOptions"
                [(value)]="tableMode"
              />
            </div>

            <app-tabs
              ariaLabel="Showcase tabs"
              [tabs]="showcaseTabs"
              [(activeKey)]="activeTab"
            />

            <app-data-table
              ariaLabel="Structural component table"
              noun="items"
              searchPlaceholder="Search structural items"
              [columns]="tableColumns"
              [filters]="tableFilters"
              [rows]="tableRows()"
              [loading]="tableMode() === 'loading'"
              [error]="tableMode() === 'error' ? 'Sample API error envelope message for retry UI verification.' : null"
              emptyTitle="No records available"
              emptyDescription="Data loads from /api/v1 once connected to the backend."
              [pageSize]="5"
              (retry)="openToast('info', 'Retry event emitted by ErrorStateComponent.')"
            />
          </section>

          <!-- 5. Form Controls & Reactive Validation -->
          <section class="card card-pad stack" aria-labelledby="sec-forms">
            <div class="card-head">
              <div>
                <h2 id="sec-forms">Form Controls & Validation States</h2>
                <p class="sub">Reactive Forms with accessible labels, focus ring (#079B8B), and inline errors</p>
              </div>
            </div>

            <form [formGroup]="sampleForm" (ngSubmit)="submitSampleForm()" novalidate class="stack">
              <div class="form-grid">
                <app-form-field
                  label="Required text field"
                  forId="sf-text"
                  [required]="true"
                  helpText="Standard 44px height control"
                  [error]="fieldError('textField', 'Enter a value')"
                >
                  <input
                    id="sf-text"
                    type="text"
                    class="control"
                    [class.is-invalid]="isInvalid('textField')"
                    formControlName="textField"
                    placeholder="Enter text"
                  />
                </app-form-field>

                <app-form-field
                  label="Select control"
                  forId="sf-select"
                  [required]="true"
                  [error]="fieldError('selectField', 'Select an option')"
                >
                  <select
                    id="sf-select"
                    class="control"
                    [class.is-invalid]="isInvalid('selectField')"
                    formControlName="selectField"
                  >
                    <option value="">Select an option</option>
                    <option value="opt-1">Option 1</option>
                    <option value="opt-2">Option 2</option>
                  </select>
                </app-form-field>

                <app-form-field label="Read-only field" forId="sf-ro">
                  <input
                    id="sf-ro"
                    type="text"
                    class="control"
                    value="Read-only value"
                    readonly
                  />
                </app-form-field>

                <app-form-field label="Disabled field" forId="sf-dis">
                  <input
                    id="sf-dis"
                    type="text"
                    class="control"
                    value="Disabled value"
                    disabled
                  />
                </app-form-field>

                <app-form-field label="Notes textarea" forId="sf-notes" [fullWidth]="true">
                  <textarea
                    id="sf-notes"
                    class="control"
                    rows="3"
                    formControlName="notes"
                    placeholder="Optional multi-line input"
                  ></textarea>
                </app-form-field>

                <div class="field full">
                  <label class="check">
                    <input type="checkbox" formControlName="confirmed" />
                    <span>Confirmation checkbox control</span>
                  </label>
                </div>
              </div>

              <div class="flex flex-wrap gap-2">
                <button type="submit" class="btn btn-primary">Validate Form</button>
                <button type="button" class="btn btn-secondary" (click)="resetSampleForm()">
                  Reset
                </button>
              </div>
            </form>
          </section>

          <!-- 6. Standalone Empty, Error & Loading States -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="card">
              <app-empty-state
                icon="inbox"
                title="Empty state"
                description="Shown when an API endpoint returns an empty collection."
              />
            </div>
            <div class="card">
              <app-error-state
                title="Error state"
                message="Shown when a backend request fails or times out."
                (retry)="openToast('info', 'Retry triggered.')"
              />
            </div>
            <app-loading-skeleton variant="list" [count]="3" />
          </div>

          <!-- 7. Complete Original Prototype SVG Icon Library -->
          <section class="card card-pad stack" aria-labelledby="sec-icons">
            <div class="card-head items-center">
              <div>
                <h2 id="sec-icons">Original Prototype SVG Icons ({{ allIcons.length }})</h2>
                <p class="sub">Preserved verbatim from prototype icons.js (24×24 grid, 1.75 stroke) via &lt;app-icon&gt;</p>
              </div>
              <div class="input-group" style="min-height: 38px; width: 220px">
                <app-icon name="search" size="sm" />
                <input
                  type="search"
                  name="iconSearch"
                  placeholder="Filter icons"
                  aria-label="Filter icons"
                  [value]="iconQuery()"
                  (input)="onIconFilter($event)"
                  style="min-height: 36px; font-size: 13px"
                />
              </div>
            </div>

            <div class="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-2">
              @for (iconName of filteredIcons(); track iconName) {
                <div
                  class="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-lg border border-[#EEF1F4] bg-[#FAFBFC] text-[#142F50]"
                >
                  <app-icon [name]="iconName" />
                  <span class="mono text-[11px] text-[#5B6675] truncate max-w-full">
                    {{ iconName }}
                  </span>
                </div>
              }
            </div>
          </section>
        </div>
      </main>
    </div>

    <app-modal-dialog
      [visible]="modalOpen()"
      title="Reusable Modal Dialog"
      subtitle="PrimeNG Dialog styled to match the approved NUST HMS prototype"
      tone="info"
      [wide]="true"
      (closed)="modalOpen.set(false)"
    >
      <p>
        This modal wraps PrimeNG <code>p-dialog</code> with keyboard focus trapping, Escape
        dismissal, and NUST HMS header/footer spacing.
      </p>
      <div class="proxy-note">
        <app-icon name="info" size="sm" />
        <span>
          <strong>Departmental attribution style:</strong> Used in Phase 7 for labelled
          departmental decisions without misrepresenting Admin as the decision-maker.
        </span>
      </div>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="modalOpen.set(false)">
          Close
        </button>
        <button type="button" class="btn btn-primary" (click)="modalOpen.set(false)">
          Done
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class DesignSystemComponent {
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  protected readonly env = environment;
  protected readonly allIcons = ALL_ICON_NAMES;
  protected readonly iconQuery = signal('');
  protected readonly modalOpen = signal(false);

  protected readonly crumbs: readonly BreadcrumbItem[] = [
    { label: 'NUST HMS', route: '/setup-verification' },
    { label: 'Design System & Components' },
  ];

  protected readonly brandTokens: readonly ColorToken[] = [
    { name: 'Header Blue', cssVar: '--c-header', hex: '#075580', usage: 'Top bar, primary CTA' },
    { name: 'Primary Navy', cssVar: '--c-navy', hex: '#142F50', usage: 'Headings, strong text' },
    { name: 'Secondary Blue', cssVar: '--c-blue', hex: '#1F497D', usage: 'Table headers, accents' },
    { name: 'Teal Accent', cssVar: '--c-teal', hex: '#079B8B', usage: 'Active rail, focus ring' },
    { name: 'Background', cssVar: '--c-bg', hex: '#F4F6F8', usage: 'Page canvas' },
    { name: 'Surface', cssVar: '--c-surface', hex: '#FFFFFF', usage: 'Cards, dialogs, tables' },
  ];

  protected readonly sessionStateOptions: readonly SegmentedOption[] = [
    { value: 'upcoming', label: 'Upcoming' },
    { value: 'inprogress', label: 'In Progress' },
    { value: 'completed', label: 'Completed' },
  ];
  protected readonly sessionPreviewState = signal<string>('upcoming');
  protected readonly sessionPreviewStateTyped = computed(
    () => this.sessionPreviewState() as AttendanceSessionState,
  );

  protected readonly showcaseTabs: readonly TabOption[] = [
    { key: 'tab-1', label: 'Primary Tab', icon: 'grid' },
    { key: 'tab-2', label: 'Secondary Tab', icon: 'list', count: 0 },
    { key: 'tab-3', label: 'Restricted Tab', icon: 'lock' },
  ];
  protected readonly activeTab = signal('tab-1');

  protected readonly tableModeOptions: readonly SegmentedOption[] = [
    { value: 'empty', label: 'Empty' },
    { value: 'loading', label: 'Loading' },
    { value: 'error', label: 'Error' },
    { value: 'structure', label: 'Structure Preview' },
  ];
  protected readonly tableMode = signal('empty');

  private readonly structuralPreviewRows: readonly StructuralRow[] = [
    { code: 'ITEM-001', label: 'Abstract Component Row A', category: 'Category A', count: 1, state: 'Pending' },
    { code: 'ITEM-002', label: 'Abstract Component Row B', category: 'Category B', count: 2, state: 'Approved' },
    { code: 'ITEM-003', label: 'Abstract Component Row C', category: 'Category A', count: 3, state: 'Forwarded' },
    { code: 'ITEM-004', label: 'Abstract Component Row D', category: 'Category B', count: 4, state: 'Rejected' },
    { code: 'ITEM-005', label: 'Abstract Component Row E', category: 'Category A', count: 5, state: 'Draft' },
    { code: 'ITEM-006', label: 'Abstract Component Row F', category: 'Category B', count: 6, state: 'Completed' },
  ];

  protected readonly tableRows = computed<readonly StructuralRow[]>(() =>
    this.tableMode() === 'structure' ? this.structuralPreviewRows : [],
  );

  protected readonly tableColumns: readonly TableColumn<StructuralRow>[] = [
    {
      key: 'label',
      label: 'Item',
      main: true,
      sortable: true,
      value: (r) => r.label,
      subtext: (r) => r.code,
    },
    { key: 'category', label: 'Category', sortable: true, value: (r) => r.category },
    { key: 'count', label: 'Order', numeric: true, sortable: true, sortValue: (r) => r.count, value: (r) => String(r.count) },
    { key: 'state', label: 'Status', sortable: true, value: (r) => r.state },
  ];

  protected readonly tableFilters: readonly TableFilter<StructuralRow>[] = [
    {
      key: 'category',
      label: 'Category',
      options: [
        { value: 'Category A', label: 'Category A' },
        { value: 'Category B', label: 'Category B' },
      ],
      predicate: (row, value) => row.category === value,
    },
  ];

  protected readonly abstractTimeline: readonly TimelineEntry[] = [
    { timestamp: 'Step 1', actor: 'Originating Actor', role: 'Role', text: 'Record submitted' },
    {
      timestamp: 'Step 2',
      actor: 'Reviewing Actor',
      role: 'Role',
      text: 'Forwarded for departmental decision',
      note: 'Optional remarks line displayed below the title.',
    },
    { timestamp: 'Step 3', actor: 'Finalizing Actor', text: 'Current latest status' },
  ];

  protected readonly sampleForm = this.fb.nonNullable.group({
    textField: ['', [Validators.required]],
    selectField: ['', [Validators.required]],
    notes: [''],
    confirmed: [false],
  });

  protected readonly filteredIcons = computed<readonly IconName[]>(() => {
    const q = this.iconQuery().trim().toLowerCase();
    return q ? this.allIcons.filter((name) => name.includes(q)) : this.allIcons;
  });

  protected onIconFilter(event: Event): void {
    this.iconQuery.set((event.target as HTMLInputElement).value);
  }

  protected openToast(tone: StatusTone, message: string, title = ''): void {
    this.toast.show(message, tone, title);
  }

  protected async triggerConfirm(danger: boolean): Promise<void> {
    const accepted = await this.confirmDialog.confirm({
      title: danger ? 'Confirm destructive action?' : 'Confirm action?',
      message: danger
        ? 'This previews the danger confirmation dialog tone and button styling.'
        : 'This previews the standard confirmation dialog tone and button styling.',
      confirmLabel: danger ? 'Proceed' : 'Confirm',
      cancelLabel: 'Cancel',
      danger,
    });
    if (accepted) {
      this.toast.show('Confirmation dialog resolved true.', 'info');
    }
  }

  protected isInvalid(controlName: 'textField' | 'selectField'): boolean {
    const control = this.sampleForm.controls[controlName];
    return control.invalid && (control.dirty || control.touched);
  }

  protected fieldError(controlName: 'textField' | 'selectField', message: string): string {
    return this.isInvalid(controlName) ? message : '';
  }

  protected submitSampleForm(): void {
    this.sampleForm.markAllAsTouched();
    if (this.sampleForm.valid) {
      this.toast.show('Client-side validation passed.', 'success');
    }
  }

  protected resetSampleForm(): void {
    this.sampleForm.reset({ textField: '', selectField: '', notes: '', confirmed: false });
  }
}
