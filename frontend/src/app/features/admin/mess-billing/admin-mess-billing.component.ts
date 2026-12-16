import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AdminMessBillingOverview,
  AdminMessInvoiceRow,
  PROXY_DEPARTMENT_LABELS,
} from '../../../core/models/admin.models';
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
import { TabOption, TabsComponent } from '../../../shared/components/tabs/tabs.component';
import { PkrCurrencyPipe } from '../../../shared/pipes/pkr-currency.pipe';
import {
  formatDisplayDate,
  formatMonthLabel,
  getCurrentPeriodPkt,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

/**
 * System Admin Mess & Billing Management module (`/admin/mess`).
 *
 * Finalized policy compliance:
 * - Tab 1: Invoice monitoring across all hostels.
 * - Tab 2: Payment verification — Accounts Department remains responsible; authorized Admin
 *   records the communicated decision using the exact approved label
 *   `Recorded on behalf of Accounts Department (Prototype)`, capturing the actual Accounts
 *   decision-maker, decision date, reference, and remarks.
 * - Tab 3: Rates & billing rules (Admin controls future mess rates & schedule; late fines unfinalized).
 */
@Component({
  selector: 'app-admin-mess-billing',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    TabsComponent,
    AlertBoxComponent,
    AppIconComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    FormFieldComponent,
    ProxyDecisionBannerComponent,
    PkrCurrencyPipe,
  ],
  template: `
    <app-page-header
      title="Mess & Billing Management"
      subtitle="Monitor university-wide invoices, record Accounts Department payment decisions, and manage mess rates."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live invoices, pending payment references, and mess rate configurations are not loaded in Development Preview mode."
        />
      }

      <app-tabs
        [tabs]="tabs()"
        [activeKey]="activeTab()"
        (activeKeyChange)="onTabChange($event)"
      />

      <!-- Tab 1 & 2: Invoice Monitoring / Payment Verification -->
      @if (activeTab() === 'inv' || activeTab() === 'ver') {
        <div class="flex flex-wrap items-end gap-3">
          <div class="field">
            <label class="label" for="adm-mess-period">Billing period</label>
            <select
              id="adm-mess-period"
              class="control w-auto"
              [value]="selectedPeriod()"
              (change)="onPeriodChange($event)"
            >
              @for (p of availablePeriods(); track p) {
                <option [value]="p">{{ formatMonth(p) }}</option>
              }
            </select>
          </div>

          <button type="button" class="btn btn-secondary btn-sm" (click)="copyCsv()">
            <app-icon name="copy" size="sm" />
            Copy export (CSV)
          </button>
        </div>

        @if (activeTab() === 'ver') {
          <app-proxy-decision-banner department="accounts" />
        }

        @if (activeTab() === 'inv') {
          <div class="hms-grid">
            <div class="card stat">
              <span class="k">Billed</span>
              <span class="v" style="font-size: 22px">
                {{ summary() ? (summary()!.billedTotalPkr | pkr) : '—' }}
              </span>
            </div>
            <div class="card stat">
              <span class="k">Paid</span>
              <span class="v" style="font-size: 22px">{{ summary() ? summary()!.paidCount : '—' }}</span>
            </div>
            <div class="card stat">
              <span class="k">Pending verification</span>
              <span class="v" style="font-size: 22px">
                {{ summary() ? summary()!.pendingVerificationCount : '—' }}
              </span>
            </div>
            <div class="card stat">
              <span class="k">Outstanding</span>
              <span class="v" style="font-size: 22px">
                {{ summary() ? (summary()!.outstandingTotalPkr | pkr) : '—' }}
              </span>
            </div>
          </div>
        }

        <app-data-table
          [rows]="displayedInvoices()"
          [columns]="invoiceColumns()"
          [filters]="invoiceFilters()"
          [loading]="loading()"
          [error]="error()"
          [pageSize]="12"
          searchPlaceholder="Search student, invoice ID, or payment reference"
          ariaLabel="Mess invoices"
          noun="invoices"
          emptyIcon="receipt"
          [emptyTitle]="activeTab() === 'ver' ? 'No payments awaiting Accounts verification' : 'No invoices loaded'"
          emptyDescription="Monthly mess invoices and submitted payment references appear here."
          (retry)="loadBilling()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('student') {
                <span class="font-medium text-[#142F50]">{{ row.fullName }}</span>
                <span class="sub mono">CMS {{ row.cmsId }} · {{ row.hostelName }}</span>
              }
              @case ('invoice') {
                <span class="mono text-[12px]">{{ row.invoiceId }}</span>
                <span class="sub">
                  {{ row.approvedMessOffDays }} mess-off day(s)@if (row.finesTotalPkr > 0) {
                    · fines {{ row.finesTotalPkr | pkr }}
                  }
                </span>
              }
              @case ('total') {
                <span>{{ row.totalPayablePkr | pkr }}</span>
              }
              @case ('payment') {
                @if (row.transactionReference) {
                  <span>{{ row.paymentChannel }} · <span class="mono text-[12px]">{{ row.transactionReference }}</span></span>
                  @if (row.paidOn) {
                    <span class="sub">Paid {{ formatDate(row.paidOn) }}</span>
                  }
                } @else {
                  <span class="help">None</span>
                }
              }
              @case ('status') {
                <app-status-badge [label]="row.status" [small]="true" />
              }
              @case ('action') {
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  (click)="openAccountsModal(row)"
                >
                  Record Accounts decision
                </button>
              }
            }
          </ng-template>
        </app-data-table>
      }

      <!-- Tab 3: Rates & Billing Rules -->
      @if (activeTab() === 'set') {
        <div class="hms-grid" style="grid-template-columns: repeat(auto-fit, minmax(300px, 1fr))">
          <section class="card card-pad stack">
            <h2>Mess rate</h2>
            <div class="kv">
              <div>
                <div class="k">Current rate</div>
                <div class="v">
                  @if (rules(); as r) {
                    {{ r.currentRateAmountPkr | pkr }} for {{ r.currentRateDays }} days
                  } @else {
                    Not loaded
                  }
                </div>
              </div>
              <div>
                <div class="k">Billing rule</div>
                <div class="v">Changes apply to future periods only</div>
              </div>
            </div>
            <div>
              <button type="button" class="btn btn-secondary" (click)="openRateModal()">
                <app-icon name="sliders" />
                Change mess rate
              </button>
            </div>
          </section>

          <section class="card card-pad stack">
            <h2>Billing periods &amp; invoice schedule</h2>
            <div class="kv">
              <div>
                <div class="k">Billing period</div>
                <div class="v">Calendar month</div>
              </div>
              <div>
                <div class="k">Issue day</div>
                <div class="v">{{ rules() ? 'Day ' + rules()!.invoiceIssueDay : 'Not loaded' }}</div>
              </div>
              <div>
                <div class="k">Due day</div>
                <div class="v">{{ rules() ? 'Day ' + rules()!.invoiceDueDay : 'Not loaded' }}</div>
              </div>
              <div>
                <div class="k">Mess-off limit</div>
                <div class="v">{{ rules() ? rules()!.maxMessOffDaysPerMonth + ' days / month' : '12 days / month' }}</div>
              </div>
            </div>
            <div>
              <button type="button" class="btn btn-secondary" (click)="openScheduleModal()">
                <app-icon name="sliders" />
                Edit generation settings
              </button>
            </div>
          </section>

          <section class="card card-pad stack">
            <h2>Late-fine rules</h2>
            @if ((rules()?.lateFineStages?.length ?? 0) > 0) {
              <div class="kv">
                <div>
                  <div class="k">Calculation mode</div>
                  <div class="v">{{ rules()!.lateFineMode || 'REPLACEMENT' }}</div>
                </div>
                <div>
                  <div class="k">Configured stages</div>
                  <div class="v">{{ rules()!.lateFineStages!.length }} stage(s)</div>
                </div>
              </div>
              <div class="overflow-x-auto">
                <table class="tbl w-full">
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Days after due date</th>
                      <th>Fine percentage</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (st of rules()!.lateFineStages!; track st.stage) {
                      <tr>
                        <td class="mono">Stage {{ st.stage }}</td>
                        <td class="mono">+{{ st.daysAfterDueDate }} day(s)</td>
                        <td class="mono">{{ st.percentage }}%</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <app-alert-box
                tone="info"
                title="Backend-configured late-fine policy"
                message="Late-fine mode and stage percentages are loaded from GET /api/v1/mess/config when connected to the backend. The frontend never invents or applies late fines independently."
              />
            }
          </section>
        </div>
      }
    </div>

    <!-- Record Accounts Department Payment Decision Modal -->
    <app-modal-dialog
      [visible]="accountsTarget() !== null"
      [title]="accountsTarget() ? 'Accounts decision · ' + accountsTarget()!.invoiceId : 'Accounts decision'"
      [wide]="true"
      (closed)="accountsTarget.set(null)"
    >
      @if (accountsTarget(); as inv) {
        <app-proxy-decision-banner department="accounts" />

        <div class="kv">
          <div>
            <div class="k">Student</div>
            <div class="v">{{ inv.fullName }} (CMS {{ inv.cmsId }})</div>
          </div>
          <div>
            <div class="k">Amount payable</div>
            <div class="v">{{ inv.totalPayablePkr | pkr }}</div>
          </div>
          <div>
            <div class="k">Channel &amp; reference</div>
            <div class="v">
              {{ inv.paymentChannel || '—' }} · <span class="mono">{{ inv.transactionReference || '—' }}</span>
            </div>
          </div>
          <div>
            <div class="k">Paid on</div>
            <div class="v">{{ inv.paidOn ? formatDate(inv.paidOn) : '—' }}</div>
          </div>
        </div>

        <form
          id="accountsDecisionForm"
          class="stack"
          style="gap: 14px"
          [formGroup]="accountsForm"
          (ngSubmit)="submitAccountsDecision()"
        >
          @if (actionError()) {
            <app-alert-box
              [tone]="actionIsPreview() ? 'warning' : 'danger'"
              [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Submission failed'"
              [message]="actionError()!"
            />
          }

          <div class="form-grid">
            <app-form-field
              label="Accounts Department decision-maker"
              forId="acc-maker"
              [required]="true"
              helpText="Name or designation of the Accounts official who communicated this decision."
            >
              <input id="acc-maker" type="text" class="control" formControlName="decisionMakerName" />
            </app-form-field>

            <app-form-field label="Decision date" forId="acc-date" [required]="true">
              <input id="acc-date" type="date" class="control" [max]="todayIso" formControlName="decisionDate" />
            </app-form-field>

            <app-form-field label="Accounts reference / memo (optional)" forId="acc-ref" [fullWidth]="true">
              <input id="acc-ref" type="text" class="control mono" formControlName="departmentReference" />
            </app-form-field>

            <app-form-field label="Accounts Department decision" [required]="true" [fullWidth]="true">
              <div class="stack" style="gap: 6px" role="radiogroup" aria-label="Accounts verification decision">
                <label class="flex items-center gap-2 text-[14px] text-[#142F50] cursor-pointer">
                  <input type="radio" name="decision" value="verified" formControlName="decision" />
                  <span><strong>Verified</strong> — Full amount received by Accounts Department</span>
                </label>
                <label class="flex items-center gap-2 text-[14px] text-[#142F50] cursor-pointer">
                  <input type="radio" name="decision" value="rejected" formControlName="decision" />
                  <span><strong>Not verified</strong> — Payment not found or amount mismatch</span>
                </label>
              </div>
            </app-form-field>

            <app-form-field
              label="Remarks (required if Not verified)"
              forId="acc-note"
              [required]="accountsForm.controls.decision.value === 'rejected'"
              [fullWidth]="true"
            >
              <textarea id="acc-note" class="control" rows="3" formControlName="remarks"></textarea>
            </app-form-field>
          </div>
        </form>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="accountsTarget.set(null)">
          Cancel
        </button>
        <button type="submit" form="accountsDecisionForm" class="btn btn-primary" [disabled]="submitting()">
          Record Accounts decision
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Change Mess Rate Modal -->
    <app-modal-dialog
      [visible]="rateModalOpen()"
      title="Change mess rate"
      subtitle="Applies from the next billing period; previously issued invoices never change."
      (closed)="rateModalOpen.set(false)"
    >
      <form id="messRateForm" class="stack" style="gap: 14px" [formGroup]="rateForm" (ngSubmit)="submitRate()">
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Save failed'"
            [message]="actionError()!"
          />
        }
        <div class="form-grid">
          <app-form-field label="Monthly amount (PKR)" forId="mr-amt" [required]="true">
            <input id="mr-amt" type="number" min="1" class="control" formControlName="monthlyAmountPkr" />
          </app-form-field>
          <app-form-field label="Days covered" forId="mr-days" [required]="true">
            <input id="mr-days" type="number" min="28" max="31" class="control" formControlName="daysCovered" />
          </app-form-field>
        </div>
      </form>
      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="rateModalOpen.set(false)">
          Cancel
        </button>
        <button type="submit" form="messRateForm" class="btn btn-primary" [disabled]="submitting()">
          Save rate
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Edit Invoice Generation Schedule Modal -->
    <app-modal-dialog
      [visible]="scheduleModalOpen()"
      title="Invoice generation settings"
      (closed)="scheduleModalOpen.set(false)"
    >
      <form id="scheduleForm" class="stack" style="gap: 14px" [formGroup]="scheduleForm" (ngSubmit)="submitSchedule()">
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Save failed'"
            [message]="actionError()!"
          />
        }
        <div class="form-grid">
          <app-form-field label="Issue day of month" forId="sc-iss" [required]="true">
            <input id="sc-iss" type="number" min="1" max="28" class="control" formControlName="invoiceIssueDay" />
          </app-form-field>
          <app-form-field label="Due day of month" forId="sc-due" [required]="true">
            <input id="sc-due" type="number" min="1" max="28" class="control" formControlName="invoiceDueDay" />
          </app-form-field>
        </div>
      </form>
      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="scheduleModalOpen.set(false)">
          Cancel
        </button>
        <button type="submit" form="scheduleForm" class="btn btn-primary" [disabled]="submitting()">
          Save settings
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class AdminMessBillingComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/mess');
  protected readonly todayIso = getTodayPktIso();

  protected readonly activeTab = signal<'inv' | 'ver' | 'set'>('inv');
  protected readonly selectedPeriod = signal(getCurrentPeriodPkt());
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<AdminMessBillingOverview | null>(null);

  protected readonly accountsTarget = signal<AdminMessInvoiceRow | null>(null);
  protected readonly rateModalOpen = signal(false);
  protected readonly scheduleModalOpen = signal(false);
  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);

  protected readonly accountsForm = this.fb.nonNullable.group({
    decisionMakerName: ['', [Validators.required, Validators.maxLength(120)]],
    decisionDate: [this.todayIso, Validators.required],
    departmentReference: ['', Validators.maxLength(80)],
    decision: ['verified' as 'verified' | 'rejected', Validators.required],
    remarks: ['', Validators.maxLength(400)],
  });

  protected readonly rateForm = this.fb.nonNullable.group({
    monthlyAmountPkr: [0, [Validators.required, Validators.min(1)]],
    daysCovered: [30, [Validators.required, Validators.min(28), Validators.max(31)]],
  });

  protected readonly scheduleForm = this.fb.nonNullable.group({
    invoiceIssueDay: [1, [Validators.required, Validators.min(1), Validators.max(28)]],
    invoiceDueDay: [10, [Validators.required, Validators.min(1), Validators.max(28)]],
  });

  protected readonly summary = computed(() => this.overview()?.summary ?? null);
  protected readonly rules = computed(() => this.overview()?.rules ?? null);
  protected readonly allInvoices = computed(() => this.overview()?.invoices ?? []);

  protected readonly availablePeriods = computed(() => {
    const list = this.overview()?.availablePeriods ?? [];
    return list.length > 0 ? list : [this.selectedPeriod()];
  });

  protected readonly pendingVerificationCount = computed(
    () => this.allInvoices().filter((i) => i.status === 'Pending Verification').length,
  );

  protected readonly tabs = computed<readonly TabOption[]>(() => [
    { key: 'inv', label: 'Invoice monitoring' },
    {
      key: 'ver',
      label: 'Payment verification',
      count: this.pendingVerificationCount() || undefined,
    },
    { key: 'set', label: 'Rates & billing rules' },
  ]);

  protected readonly displayedInvoices = computed(() =>
    this.activeTab() === 'ver'
      ? this.allInvoices().filter((i) => i.status === 'Pending Verification')
      : this.allInvoices(),
  );

  protected readonly invoiceColumns = computed<readonly TableColumn<AdminMessInvoiceRow>[]>(() => {
    const base: TableColumn<AdminMessInvoiceRow>[] = [
      { key: 'student', label: 'Student', main: true, sortable: true, value: (r) => `${r.fullName} ${r.cmsId}` },
      { key: 'invoice', label: 'Invoice', value: (r) => r.invoiceId },
      { key: 'total', label: 'Total', numeric: true, sortable: true, sortValue: (r) => r.totalPayablePkr, value: (r) => String(r.totalPayablePkr) },
      { key: 'payment', label: 'Payment', value: (r) => r.transactionReference || '' },
      { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
    ];
    if (this.activeTab() === 'ver') {
      base.push({ key: 'action', label: 'Accounts decision', value: () => '' });
    }
    return base;
  });

  protected readonly invoiceFilters = computed<readonly TableFilter<AdminMessInvoiceRow>[]>(() => {
    const hostelMap = new Map<string, string>();
    for (const inv of this.allInvoices()) {
      hostelMap.set(inv.hostelId, inv.hostelName);
    }
    const list: TableFilter<AdminMessInvoiceRow>[] = [
      {
        key: 'hostel',
        label: 'Hostel',
        options: Array.from(hostelMap.entries()).map(([value, label]) => ({ value, label })),
        predicate: (row, val) => row.hostelId === val,
      },
    ];
    if (this.activeTab() === 'inv') {
      list.push({
        key: 'status',
        label: 'Status',
        options: [
          { value: 'Paid', label: 'Paid' },
          { value: 'Pending Verification', label: 'Pending Verification' },
          { value: 'Unpaid', label: 'Unpaid' },
          { value: 'Overdue', label: 'Overdue' },
        ],
        predicate: (row, val) => row.status === val,
      });
    }
    return list;
  });

  ngOnInit(): void {
    void this.loadBilling();
  }

  protected async loadBilling(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);
    const res = await this.adminApi.getMessBillingManagement(this.selectedPeriod());
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.overview.set(null);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.overview.set(res.data);
  }

  protected onTabChange(key: string): void {
    this.activeTab.set(key === 'ver' ? 'ver' : key === 'set' ? 'set' : 'inv');
  }

  protected onPeriodChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value;
    if (!val) {
      return;
    }
    this.selectedPeriod.set(val);
    void this.loadBilling();
  }

  protected openAccountsModal(inv: AdminMessInvoiceRow): void {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.accountsForm.reset({
      decisionMakerName: '',
      decisionDate: this.todayIso,
      departmentReference: '',
      decision: 'verified',
      remarks: '',
    });
    this.accountsTarget.set(inv);
  }

  protected async submitAccountsDecision(): Promise<void> {
    const target = this.accountsTarget();
    if (!target) {
      return;
    }
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.accountsForm.markAllAsTouched();
    const isRejected = this.accountsForm.controls.decision.value === 'rejected';
    const remarks = this.accountsForm.controls.remarks.value.trim();

    if (isRejected && !remarks) {
      this.actionError.set('Please explain why the Accounts Department did not verify the payment.');
      return;
    }
    if (this.accountsForm.invalid) {
      this.actionError.set('Complete all required Accounts Department decision fields.');
      return;
    }

    this.submitting.set(true);
    const res = await this.adminApi.recordAccountsPaymentDecision({
      invoiceId: target.invoiceId,
      verified: !isRejected,
      departmentKey: 'accounts',
      attributionLabel: PROXY_DEPARTMENT_LABELS.accounts,
      decisionMakerName: this.accountsForm.controls.decisionMakerName.value.trim(),
      decisionDate: this.accountsForm.controls.decisionDate.value,
      departmentReference: this.accountsForm.controls.departmentReference.value.trim() || undefined,
      paymentChannel: target.paymentChannel === 'Askari Bank' ? 'ASKARI_BANK' : 'ONE_BILL',
      bankTransactionRef:
        this.accountsForm.controls.departmentReference.value.trim() ||
        target.transactionReference ||
        'VERIFIED',
      amountVerified: target.totalPayablePkr.toFixed(2),
      paidAt: target.paidOn || this.accountsForm.controls.decisionDate.value,
      remarks,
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
    this.accountsTarget.set(null);
    this.toast.show('Accounts Department decision recorded and audited.', 'success');
    void this.loadBilling();
  }

  protected openRateModal(): void {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.rateForm.reset({
      monthlyAmountPkr: this.rules()?.currentRateAmountPkr ?? 0,
      daysCovered: this.rules()?.currentRateDays ?? 30,
    });
    this.rateModalOpen.set(true);
  }

  protected async submitRate(): Promise<void> {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.rateForm.markAllAsTouched();
    if (this.rateForm.invalid) {
      return;
    }
    this.submitting.set(true);
    const res = await this.adminApi.updateMessRate({
      monthlyAmountPkr: Number(this.rateForm.controls.monthlyAmountPkr.value),
      daysCovered: Number(this.rateForm.controls.daysCovered.value),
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
    this.rateModalOpen.set(false);
    this.toast.show('Mess rate saved for future billing periods.', 'success');
    void this.loadBilling();
  }

  protected openScheduleModal(): void {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.scheduleForm.reset({
      invoiceIssueDay: this.rules()?.invoiceIssueDay ?? 1,
      invoiceDueDay: this.rules()?.invoiceDueDay ?? 10,
    });
    this.scheduleModalOpen.set(true);
  }

  protected async submitSchedule(): Promise<void> {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.scheduleForm.markAllAsTouched();
    const issue = Number(this.scheduleForm.controls.invoiceIssueDay.value);
    const due = Number(this.scheduleForm.controls.invoiceDueDay.value);
    if (due <= issue) {
      this.actionError.set('Due day must be after the issue day.');
      return;
    }
    if (this.scheduleForm.invalid) {
      return;
    }
    this.submitting.set(true);
    const res = await this.adminApi.updateBillingSchedule({
      invoiceIssueDay: issue,
      invoiceDueDay: due,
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
    this.scheduleModalOpen.set(false);
    this.toast.show('Billing schedule saved and audited.', 'success');
    void this.loadBilling();
  }

  protected async copyCsv(): Promise<void> {
    const list = this.displayedInvoices();
    if (list.length === 0) {
      this.toast.show('No invoices loaded to export.', this.previewUnavailable() ? 'warning' : 'info');
      return;
    }
    const csv = [
      'CMS,Name,Hostel,Invoice,Total,Status',
      ...list.map((i) =>
        [i.cmsId, i.fullName, i.hostelName, i.invoiceId, i.totalPayablePkr, i.status].join(','),
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      this.toast.show('Invoice export (CSV) copied to clipboard.', 'success');
    } catch {
      this.toast.show('Clipboard copy is unavailable in this browser context.', 'info');
    }
  }

  protected formatMonth(period: string): string {
    return formatMonthLabel(period);
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
