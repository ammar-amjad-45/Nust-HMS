import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  ManagerRequestRecord,
  ManagerStudentDetail,
  ManagerStudentSummary,
} from '../../../core/models/manager.models';
import { breadcrumbsForModule } from '../../../core/models/navigation.models';
import { STUDENT_REQUEST_TYPE_LABEL } from '../../../core/models/student.models';
import { ManagerPortalService } from '../../../core/services/manager-portal.service';
import { ToastService } from '../../../core/services/toast.service';
import { AlertBoxComponent } from '../../../shared/components/alert-box/alert-box.component';
import {
  DataTableComponent,
  TableColumn,
  TableFilter,
} from '../../../shared/components/data-table/data-table.component';
import { DecisionModalComponent } from '../../../shared/components/decision-modal/decision-modal.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { TabOption, TabsComponent } from '../../../shared/components/tabs/tabs.component';
import { formatDisplayDate } from '../../../shared/utilities/date-format.util';

/**
 * Manager Student Management module (`/manager/students`).
 *
 * Privacy & authorization policies enforced:
 * - Student detail dialog shows Academic, permitted Contact (email/phone/emergency),
 *   and permitted Guardian info (name, relationship, contact number ONLY when supplied by backend).
 * - Date of Birth and permanent/present/guardian addresses are NEVER exposed to Managers.
 * - Confidential complaints never appear in a student's recent requests list.
 * - Profile corrections tab handles Ordinary Contact/Guardian corrections only;
 *   Sensitive academic/identity corrections are restricted to System Admin.
 */
@Component({
  selector: 'app-manager-students',
  imports: [
    PageHeaderComponent,
    TabsComponent,
    AlertBoxComponent,
    DataTableComponent,
    StatusBadgeComponent,
    ModalDialogComponent,
    LoadingSkeletonComponent,
    RequestDetailDialogComponent,
    DecisionModalComponent,
  ],
  template: `
    <app-page-header
      title="Student Management"
      subtitle="Residents assigned to your hostel and ordinary profile correction requests."
      [crumbs]="crumbs"
      [scopeLabel]="managerApi.hostelScopeLabel()"
    />

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live resident lists and profile correction requests are not loaded in Development Preview mode."
        />
      }

      <app-tabs
        [tabs]="tabs()"
        [activeKey]="activeTab()"
        (activeKeyChange)="onTabChange($event)"
      />

      <!-- Tab 1: Students List -->
      @if (activeTab() === 'list') {
        <app-data-table
          [rows]="students()"
          [columns]="studentColumns"
          [filters]="studentFilters()"
          [loading]="studentsLoading()"
          [error]="studentsError()"
          searchPlaceholder="Search by name, CMS ID, or programme"
          ariaLabel="Hostel students"
          noun="students"
          emptyIcon="users"
          emptyTitle="No students loaded"
          emptyDescription="Students assigned to your hostel by System Admin appear here."
          (retry)="loadStudents()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('name') {
                <button type="button" class="row-btn" (click)="openStudentDetail(row)">
                  {{ row.fullName }}
                </button>
                <span class="sub mono">CMS {{ row.cmsId }}</span>
              }
              @case ('program') {
                <span>{{ row.program || '—' }}</span>
                @if (row.semester != null) {
                  <span class="sub">Semester {{ row.semester }}</span>
                }
              }
              @case ('room') {
                <span>{{ bedDisplay(row) }}</span>
              }
              @case ('tonight') {
                <div class="flex flex-wrap items-center gap-1">
                  @if (row.tonightAttendanceStatus) {
                    <app-status-badge [label]="row.tonightAttendanceStatus" [small]="true" />
                  } @else {
                    <span class="help">—</span>
                  }
                  @if (row.tonightNeedsReview) {
                    <app-status-badge label="Needs Review" tone="warning" [small]="true" />
                  }
                </div>
              }
              @case ('status') {
                <app-status-badge [label]="row.residencyStatus" [small]="true" />
              }
            }
          </ng-template>
        </app-data-table>
      }

      <!-- Tab 2: Ordinary Profile Corrections -->
      @if (activeTab() === 'corr') {
        <div class="stack" style="gap: 12px">
          <app-alert-box
            tone="info"
            title="Ordinary profile corrections only"
            message="Hostel Managers review ordinary contact and guardian profile corrections. Sensitive academic and identity changes (Full name, Date of birth, CNIC, School, Programme, Semester) are routed directly to System Admin."
          />

          <app-data-table
            [rows]="ordinaryCorrections()"
            [columns]="correctionColumns"
            [filters]="correctionFilters"
            [loading]="correctionsLoading()"
            [error]="correctionsError()"
            searchPlaceholder="Search by student, CMS ID, or field"
            ariaLabel="Ordinary profile correction requests"
            noun="requests"
            emptyIcon="file"
            emptyTitle="No ordinary correction requests"
            emptyDescription="Pending and decided ordinary profile correction requests appear here."
            (retry)="loadCorrections()"
          >
            <ng-template #cell let-row let-col="column">
              @switch (col.key) {
                @case ('student') {
                  <span class="font-medium text-[#142F50]">{{ row.student.fullName }}</span>
                  <span class="sub mono">CMS {{ row.student.cmsId }}</span>
                }
                @case ('change') {
                  <button type="button" class="row-btn" (click)="selectedCorrection.set(row)">
                    {{ row.correctionMeta?.fieldLabel || row.summary }}
                  </button>
                  <span class="sub mono">{{ row.id }}</span>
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
      }
    </div>

    <!-- Student Detail Modal (NO DOB, NO permanent/present/guardian addresses) -->
    <app-modal-dialog
      [visible]="studentDetailOpen()"
      [title]="selectedStudentSummary()?.fullName ?? 'Student details'"
      [wide]="true"
      (closed)="studentDetailOpen.set(false)"
    >
      @if (studentDetailLoading()) {
        <app-loading-skeleton variant="card" [count]="2" />
      } @else if (studentDetail(); as stu) {
        <div class="flex flex-wrap items-center gap-2">
          <app-status-badge [label]="stu.residencyStatus" />
          <span class="help mono">CMS {{ stu.cmsId }}</span>
          <span class="help">· {{ bedDisplay(stu) }}</span>
        </div>

        <div class="stack" style="gap: 14px">
          <div>
            <h3 class="mb-1.5">Academic</h3>
            <div class="kv">
              <div>
                <div class="k">School</div>
                <div class="v">{{ stu.school || 'Not available' }}</div>
              </div>
              <div>
                <div class="k">Programme</div>
                <div class="v">{{ stu.program || 'Not available' }}</div>
              </div>
              <div>
                <div class="k">Semester</div>
                <div class="v">{{ stu.semester != null ? 'Semester ' + stu.semester : 'Not available' }}</div>
              </div>
              <div>
                <div class="k">Batch</div>
                <div class="v">{{ stu.batch || 'Not available' }}</div>
              </div>
            </div>
          </div>

          <div>
            <h3 class="mb-1.5">Contact</h3>
            <div class="kv">
              <div>
                <div class="k">Email</div>
                <div class="v">{{ stu.email || 'Not available' }}</div>
              </div>
              <div>
                <div class="k">Phone</div>
                <div class="v">{{ stu.phone || 'Not available' }}</div>
              </div>
              <div>
                <div class="k">Emergency contact</div>
                <div class="v">{{ stu.emergencyContactName || 'Not available' }}</div>
              </div>
              <div>
                <div class="k">Emergency phone</div>
                <div class="v">{{ stu.emergencyContactPhone || 'Not available' }}</div>
              </div>
            </div>
          </div>

          @if (stu.guardianName || stu.guardianPhone || stu.guardianRelation) {
            <div>
              <h3 class="mb-1.5">Guardian</h3>
              <div class="kv">
                <div>
                  <div class="k">Guardian name</div>
                  <div class="v">{{ stu.guardianName || 'Not available' }}</div>
                </div>
                <div>
                  <div class="k">Relationship</div>
                  <div class="v">{{ stu.guardianRelation || 'Not available' }}</div>
                </div>
                <div>
                  <div class="k">Contact number</div>
                  <div class="v">{{ stu.guardianPhone || 'Not available' }}</div>
                </div>
              </div>
            </div>
          }

          <div>
            <h3 class="mb-1.5">Recent requests</h3>
            @if (stu.recentRequests.length > 0) {
              <div>
                @for (req of stu.recentRequests.slice(0, 6); track req.id) {
                  <div class="list-row" style="padding: 6px 0">
                    <div class="flex-1 min-w-0">
                      <div class="font-medium text-[#142F50]">
                        {{ requestTypeLabel(req.type) }}: {{ req.summary }}
                      </div>
                      <div class="help mono">{{ req.id }}</div>
                    </div>
                    <app-status-badge [label]="req.status" [small]="true" />
                  </div>
                }
              </div>
            } @else {
              <p class="muted m-0">No recent requests.</p>
            }
          </div>
        </div>
      } @else {
        <p class="muted m-0">Student details are unavailable.</p>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="studentDetailOpen.set(false)">
          Close
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Ordinary Correction Detail Dialog -->
    <app-request-detail-dialog
      [request]="selectedCorrection()"
      [studentSummary]="selectedCorrection()?.student ?? null"
      (closed)="selectedCorrection.set(null)"
    >
      <ng-container actions>
        @if (selectedCorrection()?.status === 'Pending') {
          <button
            type="button"
            class="btn btn-danger-outline"
            (click)="openDecision(selectedCorrection()!, 'Rejected')"
          >
            Reject
          </button>
          <button
            type="button"
            class="btn btn-primary"
            (click)="openDecision(selectedCorrection()!, 'Approved')"
          >
            Approve
          </button>
        }
      </ng-container>
    </app-request-detail-dialog>

    <!-- Approve / Reject Remarks Modal -->
    <app-decision-modal
      [visible]="decisionTarget() !== null"
      [title]="
        (decisionAction() === 'Rejected' ? 'Reject ' : 'Approve ') +
        (decisionTarget()?.id ?? '') +
        '?'
      "
      [subtitle]="
        decisionTarget()
          ? decisionTarget()!.student.fullName + ' · ' + decisionTarget()!.summary
          : ''
      "
      [remarksLabel]="
        decisionAction() === 'Rejected' ? 'Reason for rejection' : 'Remarks (optional)'
      "
      [remarksRequired]="decisionAction() === 'Rejected'"
      [confirmLabel]="decisionAction() === 'Rejected' ? 'Reject' : 'Approve'"
      [danger]="decisionAction() === 'Rejected'"
      [submitting]="submittingDecision()"
      [errorMessage]="decisionError()"
      [isPreviewError]="decisionIsPreview()"
      (closed)="decisionTarget.set(null)"
      (submitted)="submitDecision($event)"
    />
  `,
})
export class ManagerStudentsComponent implements OnInit {
  protected readonly managerApi = inject(ManagerPortalService);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('manager', '/manager/students');
  protected readonly activeTab = signal<'list' | 'corr'>('list');
  protected readonly previewUnavailable = signal(false);

  protected readonly studentsLoading = signal(false);
  protected readonly studentsError = signal<string | null>(null);
  protected readonly students = signal<readonly ManagerStudentSummary[]>([]);

  protected readonly correctionsLoading = signal(false);
  protected readonly correctionsError = signal<string | null>(null);
  protected readonly corrections = signal<readonly ManagerRequestRecord[]>([]);

  protected readonly studentDetailOpen = signal(false);
  protected readonly studentDetailLoading = signal(false);
  protected readonly selectedStudentSummary = signal<ManagerStudentSummary | null>(null);
  protected readonly studentDetail = signal<ManagerStudentDetail | null>(null);

  protected readonly selectedCorrection = signal<ManagerRequestRecord | null>(null);
  protected readonly decisionTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly decisionAction = signal<'Approved' | 'Rejected'>('Approved');
  protected readonly submittingDecision = signal(false);
  protected readonly decisionError = signal<string | null>(null);
  protected readonly decisionIsPreview = signal(false);

  /** Defensive filter: Manager only reviews Ordinary corrections (never Sensitive Admin corrections). */
  protected readonly ordinaryCorrections = computed(() =>
    this.corrections().filter(
      (r) => r.correctionMeta?.correctionCategory !== 'sensitive',
    ),
  );

  protected readonly tabs = computed<readonly TabOption[]>(() => [
    { key: 'list', label: 'Students', count: this.students().length || undefined },
    {
      key: 'corr',
      label: 'Profile corrections',
      count: this.ordinaryCorrections().filter((r) => r.status === 'Pending').length || undefined,
    },
  ]);

  protected readonly studentColumns: readonly TableColumn<ManagerStudentSummary>[] = [
    { key: 'name', label: 'Student', main: true, sortable: true, value: (s) => `${s.fullName} ${s.cmsId}` },
    { key: 'program', label: 'Programme', sortable: true, value: (s) => s.program || '' },
    { key: 'room', label: 'Room and bed', sortable: true, value: (s) => this.bedDisplay(s) },
    {
      key: 'tonight',
      label: 'Tonight',
      value: (s) => s.tonightAttendanceStatus || '',
    },
    { key: 'status', label: 'Status', sortable: true, value: (s) => s.residencyStatus },
  ];

  protected readonly studentFilters = computed<readonly TableFilter<ManagerStudentSummary>[]>(() => {
    const floorSet = Array.from(
      new Set(this.students().map((s) => s.floor).filter((f): f is string => Boolean(f))),
    ).sort();
    return [
      {
        key: 'floor',
        label: 'Floor',
        options: floorSet.map((f) => ({ value: f, label: `Floor ${f}` })),
        predicate: (row, val) => row.floor === val,
      },
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'Active', label: 'Active' },
          { value: 'Pending allocation', label: 'Pending allocation' },
          { value: 'Cleared', label: 'Cleared' },
        ],
        predicate: (row, val) => row.residencyStatus === val,
      },
      {
        key: 'semester',
        label: 'Semester',
        options: Array.from({ length: 8 }, (_, i) => ({
          value: String(i + 1),
          label: `Semester ${i + 1}`,
        })),
        predicate: (row, val) => String(row.semester ?? '') === val,
      },
    ];
  });

  protected readonly correctionColumns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    {
      key: 'change',
      label: 'Change',
      value: (r) => `${r.correctionMeta?.fieldLabel || r.summary} ${r.id}`,
    },
    {
      key: 'submitted',
      label: 'Submitted',
      sortable: true,
      sortValue: (r) => r.createdAt,
      value: (r) => formatDisplayDate(r.createdAt),
    },
    { key: 'status', label: 'Status', sortable: true, value: (r) => r.status },
  ];

  protected readonly correctionFilters: readonly TableFilter<ManagerRequestRecord>[] = [
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'Pending', label: 'Pending' },
        { value: 'Approved', label: 'Approved' },
        { value: 'Rejected', label: 'Rejected' },
      ],
      predicate: (row, val) => row.status === val,
    },
  ];

  ngOnInit(): void {
    void this.loadStudents();
    void this.loadCorrections();
  }

  protected async loadStudents(): Promise<void> {
    this.studentsLoading.set(true);
    this.studentsError.set(null);
    const res = await this.managerApi.getHostelStudents();
    this.studentsLoading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.students.set([]);
      return;
    }
    if (!res.ok) {
      this.studentsError.set(res.error);
      return;
    }
    this.students.set(res.data ?? []);
  }

  protected async loadCorrections(): Promise<void> {
    this.correctionsLoading.set(true);
    this.correctionsError.set(null);
    const res = await this.managerApi.getRequests('correction');
    this.correctionsLoading.set(false);

    if (res.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.corrections.set([]);
      return;
    }
    if (!res.ok) {
      this.correctionsError.set(res.error);
      return;
    }
    this.corrections.set(res.data ?? []);
  }

  protected onTabChange(key: string): void {
    this.activeTab.set(key === 'corr' ? 'corr' : 'list');
  }

  protected async openStudentDetail(student: ManagerStudentSummary): Promise<void> {
    this.selectedStudentSummary.set(student);
    this.studentDetail.set(null);
    this.studentDetailOpen.set(true);
    this.studentDetailLoading.set(true);

    const res = await this.managerApi.getStudentDetail(student.id);
    this.studentDetailLoading.set(false);
    if (res.ok && res.data) {
      this.studentDetail.set(res.data);
    }
  }

  protected openDecision(req: ManagerRequestRecord, action: 'Approved' | 'Rejected'): void {
    this.selectedCorrection.set(null);
    this.decisionAction.set(action);
    this.decisionError.set(null);
    this.decisionIsPreview.set(false);
    this.decisionTarget.set(req);
  }

  protected async submitDecision(remarks: string): Promise<void> {
    const target = this.decisionTarget();
    if (!target) {
      return;
    }
    this.submittingDecision.set(true);
    this.decisionError.set(null);
    this.decisionIsPreview.set(false);

    const res = await this.managerApi.decideRequest(
      {
        requestId: target.id,
        decision: this.decisionAction(),
        remarks: remarks || undefined,
      },
      'profile',
    );
    this.submittingDecision.set(false);

    if (res.isPreviewUnavailable) {
      this.decisionIsPreview.set(true);
      this.decisionError.set(res.error);
      return;
    }
    if (!res.ok) {
      this.decisionError.set(res.error);
      return;
    }
    if (res.data) {
      this.corrections.update((list) => list.map((r) => (r.id === res.data!.id ? res.data! : r)));
    }
    this.decisionTarget.set(null);
    this.toast.show(
      `${target.id} ${this.decisionAction().toLowerCase()}. The student has been notified.`,
      'success',
    );
  }

  protected bedDisplay(s: ManagerStudentSummary): string {
    if (s.floor && s.roomNumber && s.bedLabel) {
      return `Floor ${s.floor} · Room ${s.roomNumber} · Bed ${s.bedLabel}`;
    }
    return s.roomNumber ? `Room ${s.roomNumber}` : 'Pending allocation';
  }

  protected requestTypeLabel(type: ManagerRequestRecord['type']): string {
    return STUDENT_REQUEST_TYPE_LABEL[type];
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
