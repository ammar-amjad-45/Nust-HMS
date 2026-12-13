import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import {
  AdminHostelRecord,
  AdminReportKind,
  AdminReportResponse,
} from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

interface ReportKindOption {
  readonly key: AdminReportKind;
  readonly label: string;
}

const REPORT_KINDS: readonly ReportKindOption[] = [
  { key: 'students', label: 'Student roster' },
  { key: 'attendance', label: 'Attendance summary' },
  { key: 'occupancy', label: 'Hostel occupancy' },
  { key: 'leave', label: 'Leave & mess-off' },
  { key: 'finance', label: 'Mess & billing' },
  { key: 'complaints', label: 'Complaints' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'clearance', label: 'Hostel clearance' },
];

@Component({
  selector: 'app-admin-reports',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    EmptyStateComponent,
    LoadingSkeletonComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="Reports & Analytics"
      subtitle="University-wide and per-hostel operational reports."
      [crumbs]="breadcrumbs"
    >
      <button
        actions
        type="button"
        class="btn btn-secondary btn-sm"
        [disabled]="!sanitizedReport() || sanitizedReport()!.rows.length === 0"
        (click)="copyCsv()"
      >
        <app-icon name="copy" size="sm" />
        Copy CSV
      </button>
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadReport()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend reporting endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <!-- Report kind selector & hostel filter -->
    <div class="card card-pad mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div class="flex flex-wrap gap-1.5" role="tablist" aria-label="Report type">
        @for (opt of reportKinds; track opt.key) {
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeKind() === opt.key"
            class="btn btn-sm"
            [class.btn-primary]="activeKind() === opt.key"
            [class.btn-secondary]="activeKind() !== opt.key"
            (click)="selectKind(opt.key)"
          >
            {{ opt.label }}
          </button>
        }
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <label for="admin-report-hostel" class="text-xs font-medium text-muted">Hostel:</label>
        <select
          id="admin-report-hostel"
          class="input py-1.5 text-sm w-48"
          [value]="selectedHostelId()"
          (change)="onHostelChange($event)"
        >
          <option value="">All hostels</option>
          @for (h of hostels(); track h.id) {
            <option [value]="h.id">{{ h.name }}</option>
          }
        </select>
      </div>
    </div>

    @if (activeKind() === 'complaints' && !hasConfidentialAccess()) {
      <app-alert-box
        tone="info"
        message="Confidential complaint metrics are excluded from this report because your account does not hold confidential complaint access permission."
        class="block mb-4"
      />
    }

    @if (!isContract08SupportedReport()) {
      <app-alert-box
        tone="warning"
        title="Pending backend report endpoint"
        message="Contracts 01–08 currently provide Occupancy, Attendance, Mess & Billing, and Maintenance reports. This report category is pending future backend contract delivery."
        class="block mb-4"
      />
    }

    @if (loading()) {
      <app-loading-skeleton variant="table" />
    } @else if (error()) {
      <div class="card card-pad">
        <app-alert-box tone="danger" [message]="error()!" />
      </div>
    } @else if (sanitizedReport(); as report) {
      @if (report.rows.length === 0) {
        <div class="card card-pad">
          <app-empty-state
            icon="chart"
            title="No report data available"
            description="No operational metrics matched the selected report and hostel filter."
          />
        </div>
      } @else {
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div class="card card-pad xl:col-span-5">
            <h3 class="text-sm font-semibold text-ink mb-1">Hostel comparison</h3>
            <p class="text-xs text-muted mb-4">{{ report.subtitle }}</p>
            <div class="bars space-y-3">
              @for (row of report.rows; track row.hostelId) {
                <div>
                  <div class="flex justify-between text-xs mb-1">
                    <span class="font-medium text-ink">{{ row.barMetric.label }}</span>
                    <span class="mono text-muted">{{ row.barMetric.displayValue }}</span>
                  </div>
                  <div class="h-2 rounded bg-surface-muted overflow-hidden">
                    <div
                      class="h-full rounded bg-primary transition-all"
                      [style.width.%]="barPercent(row.barMetric.value, row.barMetric.max)"
                    ></div>
                  </div>
                </div>
              }
            </div>
          </div>

          <div class="card card-pad xl:col-span-7 overflow-x-auto">
            <h3 class="text-sm font-semibold text-ink mb-3">Detailed breakdown</h3>
            <table class="tbl w-full">
              <thead>
                <tr>
                  <th>Hostel</th>
                  @for (col of report.columns; track col) {
                    <th>{{ col }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of report.rows; track row.hostelId) {
                  <tr>
                    <td class="font-medium text-ink">{{ row.hostelName }}</td>
                    @for (metric of row.metrics; track $index) {
                      <td class="mono">{{ metric }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    } @else {
      <div class="card card-pad">
        <app-empty-state
          icon="chart"
          title="No report loaded"
          [description]="
            isPreviewMode()
              ? 'Connect to the HMS backend to generate university-wide reports.'
              : 'Select a report category above to load analytics.'
          "
        />
      </div>
    }
  `,
})
export class AdminReportsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/reports');
  protected readonly reportKinds = REPORT_KINDS;
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly hasConfidentialAccess = computed(() => this.auth.hasConfidentialAccess());

  protected readonly activeKind = signal<AdminReportKind>('students');
  protected readonly isContract08SupportedReport = computed(() =>
    ['occupancy', 'attendance', 'finance', 'maintenance'].includes(this.activeKind()),
  );
  protected readonly selectedHostelId = signal<string>('');
  protected readonly hostels = signal<readonly AdminHostelRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly rawReport = signal<AdminReportResponse | null>(null);

  /**
   * Defensively omit any Confidential column/metric when `!auth.hasConfidentialAccess()`.
   * Backend exclusion remains mandatory and authoritative.
   */
  protected readonly sanitizedReport = computed<AdminReportResponse | null>(() => {
    const report = this.rawReport();
    if (!report) return null;
    if (this.hasConfidentialAccess() || report.kind !== 'complaints') {
      return report;
    }
    const allowedIndices: number[] = [];
    const filteredColumns: string[] = [];
    report.columns.forEach((col, idx) => {
      if (!/confidential/i.test(col)) {
        allowedIndices.push(idx);
        filteredColumns.push(col);
      }
    });
    return {
      ...report,
      columns: filteredColumns,
      rows: report.rows.map((r) => ({
        ...r,
        metrics: allowedIndices.map((i) => r.metrics[i]),
      })),
    };
  });

  ngOnInit(): void {
    void this.loadHostels();
    void this.loadReport();
  }

  protected selectKind(kind: AdminReportKind): void {
    this.activeKind.set(kind);
    void this.loadReport();
  }

  protected onHostelChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedHostelId.set(value);
    void this.loadReport();
  }

  protected async loadReport(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.adminApi.getReport(
      this.activeKind(),
      this.selectedHostelId() || undefined,
    );
    this.loading.set(false);
    if (res.ok && res.data) {
      this.rawReport.set(res.data);
    } else if (res.isPreviewUnavailable) {
      this.rawReport.set(null);
    } else {
      this.error.set(res.error || 'Unable to load report.');
    }
  }

  protected async copyCsv(): Promise<void> {
    const report = this.sanitizedReport();
    if (!report || report.rows.length === 0) return;
    const header = ['Hostel', ...report.columns].join(',');
    const lines = report.rows.map((r) =>
      [r.hostelName, ...r.metrics].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','),
    );
    const csv = [header, ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      this.toast.show('Report CSV copied to clipboard.', 'success');
    } catch {
      this.toast.show('Clipboard access unavailable in this browser.', 'danger');
    }
  }

  protected barPercent(val: number, max: number): number {
    if (!max || max <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((val / max) * 100)));
  }

  private async loadHostels(): Promise<void> {
    const res = await this.adminApi.getHostels();
    if (res.ok && res.data) {
      this.hostels.set(res.data);
    }
  }
}
