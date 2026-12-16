import { Component, computed, input, output } from '@angular/core';
import { RequestStudentBanner } from '../../../core/models/manager.models';
import {
  STUDENT_REQUEST_TYPE_LABEL,
  StudentRequestRecord,
} from '../../../core/models/student.models';
import { formatDisplayDateTime } from '../../utilities/date-format.util';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { ModalDialogComponent } from '../modal-dialog/modal-dialog.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import { TimelineComponent, TimelineEntry } from '../timeline/timeline.component';

/**
 * Shared request detail modal matching `prototype-reference/js/shared/requests.js`.
 * Displays status badge, request metadata, structured key-value fields, attachments,
 * 3-check Hostel Clearance tracker (when applicable), audit timeline, and projected action buttons.
 */
@Component({
  selector: 'app-request-detail-dialog',
  imports: [AppIconComponent, ModalDialogComponent, StatusBadgeComponent, TimelineComponent],
  template: `
    <app-modal-dialog
      [visible]="request() !== null"
      [title]="request()?.id ?? 'Request details'"
      [wide]="true"
      (closed)="closed.emit()"
    >
      @if (request(); as r) {
        <div class="flex flex-wrap items-center gap-2">
          <app-status-badge [label]="r.status" />
          <span class="help mono">{{ r.id }}</span>
          <span class="help">
            · {{ typeLabel(r) }} · submitted {{ formatDateTime(r.createdAt) }}
          </span>
        </div>

        @if (studentSummary(); as stu) {
          <div class="card p-3" style="box-shadow: none; background: #fafbfc">
            <strong class="text-[#142F50]">{{ stu.fullName }}</strong>
            <span class="help">
              · CMS {{ stu.cmsId }}@if (stu.program) { · {{ stu.program }} }@if (stu.semester != null) {
                , Semester {{ stu.semester }}
              }@if (stu.hostelName) { · {{ stu.hostelName }} }@if (stu.bedDisplay) {
                , {{ stu.bedDisplay }}
              }
            </span>
          </div>
        }

        @if (r.fields.length > 0) {
          <div class="kv" style="grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))">
            @for (field of r.fields; track field.label) {
              <div>
                <div class="k">{{ field.label }}</div>
                <div class="v">
                  @if (field.attachments && field.attachments.length > 0) {
                    <div class="flex flex-wrap gap-1.5 mt-0.5">
                      @for (att of field.attachments; track att.name) {
                        <span class="badge badge-sm t-neutral">
                          <app-icon name="file" size="sm" />
                          {{ att.name }}
                        </span>
                      }
                    </div>
                  } @else {
                    {{ field.value }}
                  }
                </div>
              </div>
            }
          </div>
        }

        @if (r.type === 'clearance' && r.clearanceMeta; as clr) {
          <div class="stack" style="gap: 4px">
            <h3 class="m-0">Required departmental checks</h3>
            <div>
              @for (chk of clr.checks; track chk.department) {
                <div class="list-row">
                  <div class="min-w-0 flex-1">
                    <div class="font-semibold text-[#142F50]">{{ chk.label }}</div>
                    <div class="help">
                      @if (chk.decidedBy) {
                        {{ chk.decidedBy }}@if (chk.decidedAt) { · {{ formatDateTime(chk.decidedAt) }} }
                      } @else {
                        Waiting for departmental verification
                      }
                      @if (chk.note) {
                        · {{ chk.note }}
                      }
                    </div>
                  </div>
                  <app-status-badge [label]="chk.status" />
                </div>
              }
            </div>
          </div>
        }

        <div class="stack" style="gap: 8px">
          <h3 class="m-0">History</h3>
          <app-timeline [entries]="timelineEntries()" />
        </div>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="closed.emit()">Close</button>
        <ng-content select="[actions]" />
      </ng-container>
    </app-modal-dialog>
  `,
})
export class RequestDetailDialogComponent {
  readonly request = input<StudentRequestRecord | null>(null);
  readonly studentSummary = input<RequestStudentBanner | null>(null);
  readonly closed = output<void>();

  protected readonly timelineEntries = computed<readonly TimelineEntry[]>(() => {
    const r = this.request();
    if (!r) {
      return [];
    }
    return r.timeline.map((item) => ({
      timestamp: formatDisplayDateTime(item.timestamp),
      actor: item.actor,
      role: item.role,
      text: item.text,
      note: item.note,
    }));
  });

  protected typeLabel(r: StudentRequestRecord): string {
    return STUDENT_REQUEST_TYPE_LABEL[r.type];
  }

  protected formatDateTime(iso: string): string {
    return formatDisplayDateTime(iso);
  }
}
