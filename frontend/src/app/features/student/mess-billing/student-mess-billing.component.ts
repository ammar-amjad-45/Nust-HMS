import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { MessBillingOverview, MessInvoice } from '../../../core/models/student.models';
import { StudentPortalService } from '../../../core/services/student-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { PkrCurrencyPipe } from '../../../shared/pipes/pkr-currency.pipe';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatMonthLabel,
  getTodayPktIso,
} from '../../../shared/utilities/date-format.util';

/**
 * Student Mess & Billing module (`/student/mess`).
 *
 * Finalized policy rules implemented:
 * - Consistent label: "Mess & Billing".
 * - Backend is strictly authoritative for all mess-off days, deductions, fines, and payable totals;
 *   frontend never runs independent billing math.
 * - Student payment submission accepts payment channel, transaction reference, payment date,
 *   and full payable amount only (no partial payments).
 * - Student proof or screenshot uploads are intentionally excluded per finalized policy.
 * - Accounts Department verifies submitted payments.
 */
@Component({
  selector: 'app-student-mess-billing',
  imports: [
    ReactiveFormsModule,
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    StatusBadgeComponent,
    DataTableComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
    ModalDialogComponent,
    FormFieldComponent,
    PkrCurrencyPipe,
  ],
  template: `
    <app-page-header
      title="Mess & Billing"
      subtitle="Monthly mess invoices, approved mess-off deductions, and payment reference submission."
      [crumbs]="crumbs"
    />

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live mess invoices and payment history are not loaded in Development Preview mode. Billing figures are always supplied by the NUST HMS backend."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="2" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load billing records"
            [message]="error()!"
            (retry)="loadBilling()"
          />
        </section>
      } @else {
        <!-- Current Invoice -->
        @if (currentInvoice(); as inv) {
          <section class="card card-pad stack" aria-labelledby="curr-inv-h">
            <div class="card-head">
              <div>
                <h2 id="curr-inv-h">Current invoice · {{ formatMonth(inv.period) }}</h2>
                <p class="help mono">
                  {{ inv.id }} · issued {{ formatDate(inv.issuedOn) }} · due
                  {{ formatDate(inv.dueOn) }}
                </p>
              </div>
              <app-status-badge [label]="inv.status" />
            </div>

            <div class="table-wrap">
              <table class="hms-table table-compact" aria-label="Current invoice breakdown">
                <tbody>
                  <tr>
                    <th scope="row">Billing period</th>
                    <td class="num">{{ inv.billingPeriodLabel }}</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      Monthly mess charges
                      <span class="help">({{ inv.billedDays }} billed days)</span>
                    </th>
                    <td class="num">{{ inv.baseMessChargesPkr | pkr }}</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      Mess-off deductions
                      <span class="help">
                        ({{ inv.approvedMessOffDays }} day{{
                          inv.approvedMessOffDays === 1 ? '' : 's'
                        }}
                        from approved leave)
                      </span>
                    </th>
                    <td class="num">− {{ inv.messOffDeductionPkr | pkr }}</td>
                  </tr>
                  @if (inv.fines.length > 0) {
                    @for (fine of inv.fines; track fine.label) {
                      <tr>
                        <th scope="row">{{ fine.label }}</th>
                        <td class="num">{{ fine.amountPkr | pkr }}</td>
                      </tr>
                    }
                  } @else {
                    <tr>
                      <th scope="row">Fines</th>
                      <td class="num">{{ 0 | pkr }}</td>
                    </tr>
                  }
                  <tr>
                    <th scope="row" class="font-semibold text-[#142F50]">Total payable</th>
                    <td class="num font-semibold text-[#142F50] text-[16px]">
                      {{ inv.totalPayablePkr | pkr }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p class="help">
              All mess-off deductions, fines, and payable totals are calculated authoritatively by
              the backend. Partial payments are not accepted.
            </p>

            @if (inv.rejectionNote) {
              <app-alert-box
                tone="danger"
                title="Previous payment reference could not be verified"
                [message]="inv.rejectionNote"
              />
            }

            @if (inv.status === 'Pending Verification' && inv.payment) {
              <app-alert-box
                tone="warning"
                title="Pending verification"
                [message]="
                  'Payment reference ' +
                  inv.payment.transactionReference +
                  ' (' +
                  inv.payment.channel +
                  ') was submitted' +
                  (inv.payment.submittedAt ? ' on ' + formatDateTime(inv.payment.submittedAt) : '') +
                  '. The Accounts Department verifies payments.'
                "
              />
            }

            @if (inv.status === 'Paid' && inv.payment) {
              <app-alert-box
                tone="success"
                title="Paid"
                [message]="
                  'Verified' +
                  (inv.payment.verifiedOn ? ' on ' + formatDate(inv.payment.verifiedOn) : '') +
                  ' · ' +
                  inv.payment.channel +
                  ' · ' +
                  inv.payment.transactionReference
                "
              />
            }

            @if (inv.status === 'Unpaid' || inv.status === 'Overdue') {
              <div
                class="card p-4"
                style="box-shadow: none; background: #fafbfc"
              >
                <h3 class="m-0">How to pay</h3>
                <ol class="mt-1.5 mb-0 pl-5 text-[13px] leading-[22px]">
                  <li>
                    Pay the full payable amount through 1BILL in your banking app, or at the
                    designated bank branch.
                  </li>
                  <li>
                    Use 1BILL reference
                    <strong class="mono text-[#142F50]">{{ inv.oneBillReference }}</strong>
                    <button
                      type="button"
                      class="link-btn ml-1"
                      (click)="copyReference(inv.oneBillReference)"
                    >
                      Copy
                    </button>
                  </li>
                  <li>
                    Submit your payment reference below so the Accounts Department can verify it.
                  </li>
                </ol>
              </div>

              <div>
                <button
                  type="button"
                  class="btn btn-primary"
                  (click)="openPaymentModal(inv)"
                >
                  <app-icon name="receipt" />
                  Submit payment details
                </button>
              </div>
            }
          </section>
        } @else {
          <section class="card">
            <app-empty-state
              icon="receipt"
              title="No current mess invoice"
              description="Mess invoices are issued by the backend after your room is allocated."
            />
          </section>
        }

        <!-- Finalized Mess-off Policy Reference -->
        <app-alert-box
          tone="info"
          title="Mess-off calculation policy"
          [message]="
            'Mess-off deductions are calculated automatically by the backend from approved leave. Only complete intervening days away count (departure and return dates are excluded), up to a maximum of ' +
            maxMessOffDays() +
            ' cumulative mess-off days per calendar month. Cross-month leave days are allocated to their respective calendar months, and early returns or approved extensions recalculate deductions.'
          "
        />

        <!-- Invoice History -->
        <section class="stack" style="gap: 8px" aria-labelledby="inv-hist-h">
          <h2 id="inv-hist-h">Invoice history</h2>
          <app-data-table
            [rows]="invoiceHistory()"
            [columns]="historyColumns"
            [searchable]="true"
            searchPlaceholder="Search invoices by period or ID"
            ariaLabel="Mess invoice history"
            noun="invoices"
            emptyIcon="receipt"
            emptyTitle="No invoice history yet"
            emptyDescription="Monthly mess invoices and payment verification records will appear here once available."
          >
            <ng-template #cell let-row let-col="column">
              @switch (col.key) {
                @case ('period') {
                  <span class="font-medium text-[#142F50]">{{ formatMonth(row.period) }}</span>
                  <span class="sub mono">{{ row.id }}</span>
                }
                @case ('messOff') {
                  <span>{{ row.approvedMessOffDays }}</span>
                }
                @case ('total') {
                  <span>{{ row.totalPayablePkr | pkr }}</span>
                }
                @case ('status') {
                  <app-status-badge [label]="row.status" [small]="true" />
                }
                @case ('payment') {
                  @if (row.payment; as pay) {
                    <span>{{ pay.channel }} · <span class="mono">{{ pay.transactionReference }}</span></span>
                  } @else {
                    <span class="help">None</span>
                  }
                }
              }
            </ng-template>
          </app-data-table>
        </section>
      }
    </div>

    <!-- Submit Payment Reference Modal (NO proof/screenshot upload per finalized policy) -->
    <app-modal-dialog
      [visible]="paymentModalOpen()"
      title="Submit payment details"
      subtitle="Submit your payment reference for Accounts Department verification. No receipt upload is required."
      (closed)="closePaymentModal()"
    >
      @if (activePaymentInvoice(); as inv) {
        <p class="text-[13px] text-[#475467] m-0">
          Invoice <span class="mono font-medium text-[#142F50]">{{ inv.id }}</span> · total payable
          <strong class="text-[#142F50]">{{ inv.totalPayablePkr | pkr }}</strong>.
        </p>
      }

      <form
        id="paymentReferenceForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="paymentForm"
        (ngSubmit)="submitPayment()"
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
            label="Payment channel"
            forId="pay-channel"
            [required]="true"
            [error]="fieldError('channel')"
          >
            <select
              id="pay-channel"
              class="control"
              formControlName="channel"
              [class.is-invalid]="!!fieldError('channel')"
            >
              <option value="1BILL">1BILL</option>
              <option value="Bank deposit">Bank deposit</option>
            </select>
          </app-form-field>

          <app-form-field
            label="Payment date"
            forId="pay-date"
            [required]="true"
            [error]="fieldError('paidOn')"
          >
            <input
              id="pay-date"
              type="date"
              class="control"
              [max]="todayIso"
              formControlName="paidOn"
              [class.is-invalid]="!!fieldError('paidOn')"
            />
          </app-form-field>

          <app-form-field
            label="Transaction reference"
            forId="pay-ref"
            [required]="true"
            [fullWidth]="true"
            helpText="Enter the transaction reference from your 1BILL or bank receipt."
            [error]="fieldError('transactionReference')"
          >
            <input
              id="pay-ref"
              type="text"
              class="control mono"
              formControlName="transactionReference"
              placeholder="e.g. 1BILL-2026-000123"
              [class.is-invalid]="!!fieldError('transactionReference')"
            />
          </app-form-field>

          <app-form-field
            label="Amount paid (PKR)"
            forId="pay-amount"
            [required]="true"
            [fullWidth]="true"
            helpText="Full payable invoice amount only; partial payments are not accepted."
            [error]="fieldError('amountPkr')"
          >
            <input
              id="pay-amount"
              type="number"
              class="control"
              min="1"
              formControlName="amountPkr"
              [class.is-invalid]="!!fieldError('amountPkr')"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closePaymentModal()">
          Cancel
        </button>
        <button
          type="submit"
          form="paymentReferenceForm"
          class="btn btn-primary"
          [disabled]="submitting()"
        >
          @if (submitting()) {
            <span class="spinner" aria-hidden="true"></span>
            Submitting…
          } @else {
            Submit for verification
          }
        </button>
      </ng-container>
    </app-modal-dialog>
  `,
})
export class StudentMessBillingComponent implements OnInit {
  private readonly studentApi = inject(StudentPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('student', '/student/mess');
  protected readonly todayIso = getTodayPktIso();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly overview = signal<MessBillingOverview | null>(null);

  protected readonly paymentModalOpen = signal(false);
  protected readonly activePaymentInvoice = signal<MessInvoice | null>(null);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly submitIsPreview = signal(false);

  protected readonly currentInvoice = computed(() => this.overview()?.currentInvoice ?? null);
  protected readonly invoiceHistory = computed(() => this.overview()?.invoiceHistory ?? []);
  protected readonly maxMessOffDays = computed(
    () => this.overview()?.maxMessOffDaysPerMonth ?? 12,
  );

  protected readonly paymentForm = this.fb.nonNullable.group({
    channel: ['1BILL' as '1BILL' | 'Bank deposit', Validators.required],
    transactionReference: ['', [Validators.required, Validators.maxLength(80)]],
    paidOn: [this.todayIso, Validators.required],
    amountPkr: [0, [Validators.required, Validators.min(1)]],
  });

  protected readonly historyColumns: readonly TableColumn<MessInvoice>[] = [
    {
      key: 'period',
      label: 'Period',
      main: true,
      sortable: true,
      sortValue: (i) => i.period,
      value: (i) => `${formatMonthLabel(i.period)} ${i.id}`,
    },
    {
      key: 'messOff',
      label: 'Mess-off days',
      numeric: true,
      sortable: true,
      sortValue: (i) => i.approvedMessOffDays,
      value: (i) => String(i.approvedMessOffDays),
    },
    {
      key: 'total',
      label: 'Total',
      numeric: true,
      sortable: true,
      sortValue: (i) => i.totalPayablePkr,
      value: (i) => String(i.totalPayablePkr),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      value: (i) => i.status,
    },
    {
      key: 'payment',
      label: 'Payment',
      value: (i) => (i.payment ? `${i.payment.channel} ${i.payment.transactionReference}` : 'None'),
    },
  ];

  ngOnInit(): void {
    void this.loadBilling();
  }

  protected async loadBilling(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.studentApi.getMessBilling();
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

  protected openPaymentModal(invoice: MessInvoice): void {
    this.activePaymentInvoice.set(invoice);
    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.paymentForm.reset({
      channel: '1BILL',
      transactionReference: '',
      paidOn: this.todayIso,
      amountPkr: invoice.totalPayablePkr,
    });
    this.paymentModalOpen.set(true);
  }

  protected closePaymentModal(): void {
    if (this.submitting()) {
      return;
    }
    this.paymentModalOpen.set(false);
  }

  protected fieldError(
    name: 'channel' | 'transactionReference' | 'paidOn' | 'amountPkr',
  ): string {
    const ctrl = this.paymentForm.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('partialNotAllowed')) {
      const expected = this.activePaymentInvoice()?.totalPayablePkr;
      return expected
        ? `Partial payments are not accepted. Enter the exact payable amount (${expected}).`
        : 'Partial payments are not accepted.';
    }
    if (ctrl.hasError('futureDate')) {
      return 'Payment date cannot be in the future.';
    }
    if (ctrl.hasError('min')) {
      return 'Enter a valid amount greater than 0.';
    }
    return '';
  }

  protected async submitPayment(): Promise<void> {
    const inv = this.activePaymentInvoice();
    if (!inv) {
      return;
    }

    this.submitError.set(null);
    this.submitIsPreview.set(false);
    this.paymentForm.markAllAsTouched();

    const paidAmount = Number(this.paymentForm.controls.amountPkr.value);
    if (paidAmount !== inv.totalPayablePkr) {
      this.paymentForm.controls.amountPkr.setErrors({ partialNotAllowed: true });
      return;
    }

    if (this.paymentForm.controls.paidOn.value > this.todayIso) {
      this.paymentForm.controls.paidOn.setErrors({ futureDate: true });
      return;
    }

    if (this.paymentForm.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.studentApi.submitPaymentReference({
      invoiceId: inv.id,
      channel: this.paymentForm.controls.channel.value,
      transactionReference: this.paymentForm.controls.transactionReference.value.trim(),
      paidOn: this.paymentForm.controls.paidOn.value,
      amountPkr: paidAmount,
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
      const updated = res.data;
      this.overview.update((cur) =>
        cur
          ? {
              ...cur,
              currentInvoice: updated,
              invoiceHistory: cur.invoiceHistory.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : cur,
      );
    }

    this.paymentModalOpen.set(false);
    this.toast.show(
      'Payment reference submitted for Accounts Department verification.',
      'success',
      'Pending Verification',
    );
  }

  protected async copyReference(reference: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(reference);
      this.toast.show('1BILL reference copied.', 'success');
    } catch {
      this.toast.show(`Copy unavailable. Reference: ${reference}`, 'info');
    }
  }

  protected formatMonth(period: string): string {
    return formatMonthLabel(period);
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
