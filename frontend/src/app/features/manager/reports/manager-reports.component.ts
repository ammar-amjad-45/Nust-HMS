import { Component, OnInit, inject, signal } from '@angular/core';
import {
  ManagerReportsOverview,
  ReportBarMetric,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

/**
 * Manager Reports module (`/manager/reports`).
 * Displays assigned-hostel operational summaries (attendance, floor occupancy, leave,
 * ordinary complaints & maintenance — never confidential complaints) and CSV summary copy.
 */
@Component({
  selector: 'app-manager-reports',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    AppIconComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoadingSkeletonComponent,
  ],
  template: `
    <app-page-header
      title="Reports"
      subtitle="Operational summaries for your assigned hostel."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    >
      <ng-container actions>
        <button type="button" class="btn btn-secondary btn-sm" (click)="copyCsvSummary()">
          <app-icon name="copy" size="sm" />
          Copy summary (CSV)
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 20px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live hostel operational reports and analytics are not loaded in Development Preview mode."
        />
      }

      @if (loading()) {
        <div class="card card-pad">
          <app-loading-skeleton variant="card" [count]="4" />
        </div>
      } @else if (error()) {
        <section class="card">
          <app-error-state
            title="Unable to load reports"
            [message]="error()!"
            (retry)="loadReports()"
          />
        </section>
      } @else if (reports(); as rep) {
        <div
          class="hms-grid"
          style="grid-template-columns: repeat(auto-fit, minmax(320px, 1fr))"
        >
          <section class="card card-pad stack">
            <h2>Attendance, last 7 nights</h2>
            <div class="bars">
              @for (item of rep.attendanceLast7Nights; track item.label) {
                <div class="bar-row">
                  <span>{{ item.label }}</span>
                  <span class="bar-track">
                    <span
                      [style.width.%]="percentWidth(item)"
                      [style.background]="barColor(item.tone || 'success')"
                    ></span>
                  </span>
                  <span class="text-right tabular-nums">{{ item.displayValue }}</span>
                </div>
              }
            </div>
          </section>

          <section class="card card-pad stack">
            <h2>Occupancy by floor</h2>
            <div class="bars">
              @for (item of rep.occupancyByFloor; track item.label) {
                <div class="bar-row">
                  <span>{{ item.label }}</span>
                  <span class="bar-track">
                    <span
                      [style.width.%]="percentWidth(item)"
                      [style.background]="barColor(item.tone || 'blue')"
                    ></span>
                  </span>
                  <span class="text-right tabular-nums">{{ item.displayValue }}</span>
                </div>
              }
            </div>
            @if (rep.occupancyCaption) {
              <p class="help m-0">{{ rep.occupancyCaption }}</p>
            }
          </section>

          <section class="card card-pad stack">
            <h2>Leave</h2>
            <div class="bars">
              @for (item of rep.leaveBreakdown; track item.label) {
                <div class="bar-row">
                  <span>{{ item.label }}</span>
                  <span class="bar-track">
                    <span
                      [style.width.%]="percentWidth(item)"
                      [style.background]="barColor(item.tone || 'blue')"
                    ></span>
                  </span>
                  <span class="text-right tabular-nums">{{ item.displayValue }}</span>
                </div>
              }
            </div>
          </section>

          <section class="card card-pad stack">
            <h2>Ordinary complaints &amp; maintenance</h2>
            <div class="bars">
              @for (item of rep.complaintsAndMaintenance; track item.label) {
                <div class="bar-row">
                  <span>{{ item.label }}</span>
                  <span class="bar-track">
                    <span
                      [style.width.%]="percentWidth(item)"
                      [style.background]="barColor(item.tone || 'blue')"
                    ></span>
                  </span>
                  <span class="text-right tabular-nums">{{ item.displayValue }}</span>
                </div>
              }
            </div>
          </section>
        </div>
      } @else {
        <div
          class="hms-grid"
          style="grid-template-columns: repeat(auto-fit, minmax(320px, 1fr))"
        >
          <section class="card">
            <app-empty-state
              icon="calcheck"
              title="Attendance, last 7 nights"
              description="7-night attendance trend for your assigned hostel loads from the backend."
            />
          </section>
          <section class="card">
            <app-empty-state
              icon="building"
              title="Occupancy by floor"
              description="Floor-level bed occupancy metrics load from the backend."
            />
          </section>
          <section class="card">
            <app-empty-state
              icon="door"
              title="Leave summary"
              description="Leave approval, on-leave, and overdue return counts load from the backend."
            />
          </section>
          <section class="card">
            <app-empty-state
              icon="wrench"
              title="Ordinary complaints & maintenance"
              description="Open and resolved operational counts (excluding confidential complaints) load from the backend."
            />
          </section>
        </div>
      }
    </div>
  `,
})
export class ManagerReportsComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/reports');

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);
  protected readonly reports = signal<ManagerReportsOverview | null>(null);

  ngOnInit(): void {
    void this.loadReports();
  }

  protected async loadReports(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const res = await this.managerApi.getReportsOverview();
    this.loading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.reports.set(null);
      return;
    }
    if (!res.ok) {
      this.error.set(res.error);
      return;
    }
    this.reports.set(res.data);
  }

  protected percentWidth(item: ReportBarMetric): number {
    if (item.max <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(100, (item.value / item.max) * 100));
  }

  protected barColor(tone: NonNullable<ReportBarMetric['tone']>): string {
    switch (tone) {
      case 'success':
        return 'var(--ok-fg)';
      case 'warning':
        return 'var(--warn-fg)';
      case 'danger':
        return 'var(--err-fg)';
      default:
        return 'var(--c-blue)';
    }
  }

  protected async copyCsvSummary(): Promise<void> {
    const rep = this.reports();
    if (!rep || rep.csvSummaryRows.length === 0) {
      this.toast.show(
        'No report data loaded to export.',
        this.previewUnavailable() ? 'warning' : 'info',
      );
      return;
    }
    const csv = [
      'Metric,Value',
      ...rep.csvSummaryRows.map((r) => `${r.metric},${r.value}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(csv);
      this.toast.show('Hostel summary (CSV) copied to clipboard.', 'success');
    } catch {
      this.toast.show('Clipboard copy is unavailable in this browser context.', 'info');
    }
  }
}
