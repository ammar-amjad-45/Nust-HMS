import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  ManagerMessBillingOverview,
  ManagerMessInvoiceRow,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { PkrCurrencyPipe } from '../../../shared/pipes/pkr-currency.pipe';
import { formatMonthLabel, getCurrentPeriodPkt } from '../../../shared/utilities/date-format.util';

/**
 * Manager Mess & Billing Operations module (`/manager/mess`).
 *
 * Finalized policy compliance:
 * - Strictly VIEW-ONLY for Hostel Manager / Caretaker.
 * - Manager cannot change mess rates, modify invoices, or verify payments
 *   (Accounts Department verifies payments; System Admin manages mess rates).
 * - All mess-off deductions and payable totals are supplied authoritatively by the backend.
 */
@Component({
  selector: 'app-manager-mess-billing',
  imports: [
    DecimalPipe,
    PageHeaderComponent,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
    PkrCurrencyPipe,
  ],
  template: `
    <app-page-header
      title="Mess & Billing Operations"
      subtitle="View-only monthly mess invoices, approved mess-off days, and payment statuses for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live student billing totals and monthly invoice records are not loaded in Development Preview mode."
        />
      }

      <app-alert-box
        tone="info"
        title="View-only operational access"
        message="Mess & Billing Operations is read-only for Hostel Managers and Caretakers. Mess rates are managed by System Admin, and payment verification is performed by the Accounts Department."
      />

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="2" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load billing overview"
            [message]="error()!"
            (retry)="loadBilling()"
          />
        </section>
      } @else {
        <!-- Current-period Summary KPIs -->
        <div class="stack" style="gap: 6px">
          <div class="hms-grid">
            <div class="card stat">
              <span class="k">Invoices</span>
              <span class="v">{{ overview() ? (overview()!.totalInvoices | number) : '—' }}</span>
            </div>
            <div class="card stat">
              <span class="k">Paid</span>
              <span class="v">{{ overview() ? (overview()!.paidCount | number) : '—' }}</span>
            </div>
            <div class="card stat">
              <span class="k">Pending verification</span>
              <span class="v">
                {{ overview() ? (overview()!.pendingVerificationCount | number) : '—' }}
              </span>
            </div>
            <div class="card stat">
              <span class="k">Unpaid or overdue</span>
              <span class="v">
                {{ overview() ? (overview()!.unpaidOrOverdueCount | number) : '—' }}
              </span>
            </div>
            <div class="card stat">
              <span class="k">Outstanding</span>
              <span class="v">
                {{ overview() ? (overview()!.outstandingTotalPkr | pkr) : '—' }}
              </span>
            </div>
          </div>
          <p class="help m-0">Billing period: {{ periodLabel() }}</p>
        </div>

        <!-- Read-only Student Billing Table -->
        <app-data-table
          [rows]="rows()"
          [columns]="columns"
          [filters]="filters"
          searchPlaceholder="Search student by name or CMS ID"
          ariaLabel="Hostel student billing"
          noun="students"
          emptyIcon="receipt"
          emptyTitle="No billing records loaded"
          emptyDescription="Monthly mess invoices and backend-calculated mess-off deductions for your assigned hostel appear here."
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('student') {
                <span class="font-medium text-[#142F50]">{{ row.fullName }}</span>
                <span class="sub mono">CMS {{ row.cmsId }}</span>
              }
              @case ('messOff') {
                <span>{{ row.approvedMessOffDays }}</span>
              }
              @case ('leave') {
                @if (row.approvedLeaveRanges.length > 0) {
                  <div class="stack" style="gap: 2px">
                    @for (range of row.approvedLeaveRanges; track range) {
                      <span>{{ range }}</span>
                    }
                  </div>
                } @else {
                  <span class="help">None</span>
                }
              }
              @case ('total') {
                <span>{{ row.totalPayablePkr | pkr }}</span>
              }
              @case ('status') {
                <app-status-badge [label]="row.status" [small]="true" />
              }
            }
          </ng-template>
        </app-data-table>
      }
    </div>
  `,
})
export class ManagerMessBillingComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/mess');
  private readonly defaultPeriod = getCurrentPeriodPkt();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<ManagerMessBillingOverview | null>(null);

  protected readonly rows = computed(() => this.overview()?.rows ?? []);
  protected readonly periodLabel = computed(() =>
    formatMonthLabel(this.overview()?.period ?? this.defaultPeriod),
  );

  protected readonly columns: readonly TableColumn<ManagerMessInvoiceRow>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.fullName} ${r.cmsId}`,
    },
    {
      key: 'messOff',
      label: 'Mess-off days',
      numeric: true,
      sortable: true,
      sortValue: (r) => r.approvedMessOffDays,
      value: (r) => String(r.approvedMessOffDays),
    },
    {
      key: 'leave',
      label: 'Approved leave',
      value: (r) => r.approvedLeaveRanges.join(', '),
    },
    {
      key: 'total',
      label: 'Total',
      numeric: true,
      sortable: true,
      sortValue: (r) => r.totalPayablePkr,
      value: (r) => String(r.totalPayablePkr),
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
  ];

  protected readonly filters: readonly TableFilter<ManagerMessInvoiceRow>[] = [
    {
      key: 'status',
      label: 'Invoice status',
      options: [
        { value: 'Paid', label: 'Paid' },
        { value: 'Pending Verification', label: 'Pending Verification' },
        { value: 'Unpaid', label: 'Unpaid' },
        { value: 'Overdue', label: 'Overdue' },
      ],
      predicate: (row, selected) => row.status === selected,
    },
    {
      key: 'messOff',
      label: 'Mess-off',
      options: [{ value: 'yes', label: 'Has mess-off days' }],
      predicate: (row, selected) => (selected === 'yes' ? row.approvedMessOffDays > 0 : true),
    },
  ];

  ngOnInit(): void {
    void this.loadBilling();
  }

  protected async loadBilling(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getMessBillingOverview(this.defaultPeriod);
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
}
