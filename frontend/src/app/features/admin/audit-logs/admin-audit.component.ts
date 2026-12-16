import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { AdminAuditLogEntry, isConfidentialAuditEntry } from '../../../core/models/admin.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { AdminPortalService } from '../../../core/services/admin-portal.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import { AppIconComponent } from '../../../shared/components/app-icon/app-icon.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

@Component({
  selector: 'app-admin-audit',
  imports: [
    PageHeaderComponent,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    AppIconComponent,
  ],
  template: `
    <app-page-header
      title="Audit Logs"
      subtitle="Read-only, append-only system audit trail across all portals and departmental proxy actions."
      [crumbs]="breadcrumbs"
    >
      <button actions type="button" class="btn btn-secondary btn-sm" (click)="loadLogs()">
        <app-icon name="refresh" size="sm" />
        Refresh
      </button>
    </app-page-header>

    @if (isPreviewMode()) {
      <app-alert-box
        tone="info"
        title="Development Preview Mode"
        message="Backend audit log endpoints are disabled in Development Preview mode."
        class="block mb-4"
      />
    }

    <app-alert-box
      tone="info"
      message="Audit logs are strictly read-only and immutable. Confidential complaint audit records are excluded unless your account holds backend-granted confidential complaint access."
      class="block mb-4"
    />

    <app-data-table
      [rows]="visibleLogs()"
      [columns]="columns"
      [filters]="filters()"
      [pageSize]="15"
      [loading]="loading()"
      [error]="error()"
      searchPlaceholder="Search by actor, action, record reference, or value"
      ariaLabel="System audit logs"
      noun="entries"
      emptyIcon="history"
      emptyTitle="No audit log entries loaded"
      [emptyDescription]="
        isPreviewMode()
          ? 'Connect to the HMS backend to inspect system audit trails.'
          : 'No audit log entries match the current filters.'
      "
      (retry)="loadLogs()"
    >
      <ng-template #cell let-row let-col="column">
        @switch (col.key) {
          @case ('timestamp') {
            <span class="mono text-xs">{{ formatDateTime(row.timestamp) }}</span>
          }
          @case ('actor') {
            <div class="font-medium text-ink">{{ row.actorName }}</div>
            <div class="sub">{{ row.actorRole }}</div>
          }
          @case ('action') {
            <span>{{ row.action }}</span>
            @if (row.hostelName) {
              <div class="sub">{{ row.hostelName }}</div>
            }
          }
          @case ('record') {
            <span class="mono text-xs">{{ row.recordRef }}</span>
          }
          @case ('previous') {
            <span class="text-xs text-muted">{{ row.previousValue || '—' }}</span>
          }
          @case ('next') {
            <span class="text-xs text-ink">{{ row.newValue || '—' }}</span>
          }
          @case ('result') {
            <app-status-badge [label]="row.result" [small]="true" />
          }
        }
      </ng-template>
    </app-data-table>
  `,
})
export class AdminAuditComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly auth = inject(AuthService);

  protected readonly breadcrumbs = breadcrumbsForModule('admin', '/admin/audit');
  protected readonly isPreviewMode = computed(() => this.adminApi.isPreviewModeOnly());
  protected readonly hasConfidentialAccess = computed(() => this.auth.hasConfidentialAccess());
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly logs = signal<readonly AdminAuditLogEntry[]>([]);

  /**
   * Defensive client-side strip in addition to mandatory backend exclusion.
   */
  protected readonly visibleLogs = computed(() => {
    const items = this.logs();
    if (!this.hasConfidentialAccess()) {
      return items.filter((entry) => !isConfidentialAuditEntry(entry));
    }
    return items;
  });

  protected readonly columns: readonly TableColumn<AdminAuditLogEntry>[] = [
    { key: 'timestamp', label: 'Timestamp', value: (r) => r.timestamp },
    { key: 'actor', label: 'User', main: true, value: (r) => `${r.actorName} ${r.actorRole}` },
    { key: 'action', label: 'Action', value: (r) => `${r.action} ${r.hostelName ?? ''}` },
    { key: 'record', label: 'Record', value: (r) => r.recordRef },
    { key: 'previous', label: 'Previous', value: (r) => r.previousValue ?? '' },
    { key: 'next', label: 'New', value: (r) => r.newValue ?? '' },
    { key: 'result', label: 'Result', value: (r) => r.result },
  ];

  protected readonly filters = computed<readonly TableFilter<AdminAuditLogEntry>[]>(() => {
    const roles = Array.from(new Set(this.visibleLogs().map((l) => l.actorRole))).sort();
    const hostels = Array.from(
      new Set(this.visibleLogs().map((l) => l.hostelName).filter((h): h is string => !!h)),
    ).sort();
    return [
      {
        key: 'role',
        label: 'Role',
        options: roles.map((r) => ({ value: r, label: r })),
        predicate: (r, v) => r.actorRole === v,
      },
      {
        key: 'hostel',
        label: 'Hostel',
        options: hostels.map((h) => ({ value: h, label: h })),
        predicate: (r, v) => r.hostelName === v,
      },
    ];
  });

  ngOnInit(): void {
    void this.loadLogs();
  }

  protected async loadLogs(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.adminApi.getAuditLogs();
    this.loading.set(false);
    if (res.ok && res.data) {
      this.logs.set(res.data);
    } else if (res.isPreviewUnavailable) {
      this.logs.set([]);
    } else {
      this.error.set(res.error || 'Unable to load audit logs.');
    }
  }

  protected formatDateTime(value?: string | null): string {
    return formatDisplayDateTime(value);
  }
}
