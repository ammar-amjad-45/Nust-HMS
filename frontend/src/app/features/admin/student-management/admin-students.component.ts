import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AdminHostelRecord,
  AdminStudentRecord,
  BulkStudentCsvRow,
  StaffAccountStatus,
} from '../../../core/models/admin.models';
import { ManagerRequestRecord } from '../../../core/models/manager.models';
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
import { DecisionModalComponent } from '../../../shared/components/decision-modal/decision-modal.component';
import { FormFieldComponent } from '../../../shared/components/form-field/form-field.component';
import { ModalDialogComponent } from '../../../shared/components/modal-dialog/modal-dialog.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { RequestDetailDialogComponent } from '../../../shared/components/request-detail-dialog/request-detail-dialog.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { TabOption, TabsComponent } from '../../../shared/components/tabs/tabs.component';
import { TimelineComponent, TimelineEntry } from '../../../shared/components/timeline/timeline.component';
import { formatDisplayDate, formatDisplayDateTime } from '../../../shared/utilities/date-format.util';

const PROGRAMS = [
  'BS Computer Science',
  'BS Software Engineering',
  'BS Data Science',
  'BE Electrical Engineering',
  'BE Mechanical Engineering',
  'BE Civil Engineering',
  'BE Chemical Engineering',
  'BS Accounting and Finance',
  'BBA',
  'BS Economics',
  'BS Psychology',
  'BS Mathematics',
  'BS Physics',
  'BS Biotechnology',
  'BS Mass Communication',
  'B.Arch',
] as const;

/**
 * Pure CSV validator for Admin Bulk Student Import:
 * - Zero prefilled/fabricated student records.
 * - Checks required fields, CMS ID format, duplicate CMS IDs (in-batch & existing),
 *   semester bounds, gender (`F`/`M`), and gender-matched active hostel validation.
 */
export function parseAndValidateBulkStudentsCsv(
  csvText: string,
  existingCmsIds: ReadonlySet<string>,
  hostels: readonly AdminHostelRecord[],
): readonly BulkStudentCsvRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const seenInBatch = new Set<string>();
  const hostelByCode = new Map(hostels.map((h) => [h.code.toUpperCase(), h]));

  return lines
    .filter((line, idx) => !(idx === 0 && /^cms/i.test(line)))
    .map((line, idx) => {
      const cols = line.split(',').map((c) => c.trim());
      const cmsId = cols[0] ?? '';
      const fullName = cols[1] ?? '';
      const gender = (cols[2] ?? '').toUpperCase();
      const program = cols[3] ?? '';
      const semRaw = cols[4] ?? '';
      const hostelCode = (cols[5] ?? '').toUpperCase() || undefined;
      const semNum = semRaw ? Number(semRaw) : Number.NaN;
      const errors: string[] = [];

      if (!cmsId) {
        errors.push('CMS ID is required');
      } else if (!/^\d{6}$/.test(cmsId)) {
        errors.push('CMS ID must be 6 digits');
      } else {
        if (seenInBatch.has(cmsId)) {
          errors.push('Duplicate CMS ID in CSV');
        }
        if (existingCmsIds.has(cmsId)) {
          errors.push('CMS ID already exists');
        }
        seenInBatch.add(cmsId);
      }

      if (!fullName) {
        errors.push('Full name is required');
      }
      if (gender !== 'F' && gender !== 'M') {
        errors.push('Gender must be F or M');
      }
      if (!program) {
        errors.push('Programme is required');
      }
      if (!Number.isInteger(semNum) || semNum < 1 || semNum > 10) {
        errors.push('Semester must be an integer 1–10');
      }

      if (hostelCode) {
        const hostel = hostelByCode.get(hostelCode);
        if (!hostel) {
          errors.push(`Unknown hostel code "${hostelCode}"`);
        } else if (!hostel.active) {
          errors.push(`Hostel "${hostel.name}" is inactive`);
        } else if (
          (gender === 'F' && hostel.gender !== 'Girls') ||
          (gender === 'M' && hostel.gender !== 'Boys')
        ) {
          errors.push(`Hostel "${hostel.name}" (${hostel.gender}) does not match gender ${gender}`);
        }
      }

      return {
        rowNumber: idx + 1,
        cmsId,
        fullName,
        gender,
        program,
        semester: Number.isInteger(semNum) ? semNum : null,
        hostelCode,
        valid: errors.length === 0,
        errors,
      };
    });
}

/**
 * System Admin Student Management module (`/admin/students`).
 * Manages student records, bulk CSV import (validated preview, zero prefilled data),
 * gender-matched hostel assignments/transfers, status changes, and Sensitive Profile Corrections.
 */
@Component({
  selector: 'app-admin-students',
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
    TimelineComponent,
    RequestDetailDialogComponent,
    DecisionModalComponent,
  ],
  template: `
    <app-page-header
      title="Student Management"
      subtitle="Manage student records, bulk CSV imports, hostel assignments/transfers, and sensitive profile corrections."
      [crumbs]="crumbs"
    >
      <ng-container actions>
        <button type="button" class="btn btn-secondary" (click)="openBulkImport()">
          <app-icon name="upload" />
          Bulk import
        </button>
        <button type="button" class="btn btn-primary" (click)="openStudentForm(null)">
          <app-icon name="plus" />
          Add student
        </button>
      </ng-container>
    </app-page-header>

    <div class="stack" style="gap: 16px">
      @if (previewUnavailable()) {
        <app-alert-box
          tone="info"
          title="Development Preview mode"
          message="Live student records and sensitive profile correction queues are not loaded in Development Preview mode. You can still inspect form validation and the Bulk CSV import validator."
        />
      }

      @if (issuedCredentialNotice()) {
        <app-alert-box
          tone="success"
          title="Temporary credential issued"
          [message]="issuedCredentialNotice()!"
        />
      }

      <app-tabs
        [tabs]="tabs()"
        [activeKey]="activeTab()"
        (activeKeyChange)="activeTab.set($event === 'corr' ? 'corr' : 'list')"
      />

      <!-- Tab 1: All Students -->
      @if (activeTab() === 'list') {
        <app-data-table
          [rows]="students()"
          [columns]="columns"
          [filters]="filters()"
          [loading]="loading()"
          [error]="error()"
          [pageSize]="12"
          searchPlaceholder="Search by name, CMS ID, or programme"
          ariaLabel="All students"
          noun="students"
          emptyIcon="users"
          emptyTitle="No students loaded"
          emptyDescription="Add a student or run a validated Bulk CSV import once connected to the backend."
          (retry)="loadData()"
        >
          <ng-template #cell let-row let-col="column">
            @switch (col.key) {
              @case ('name') {
                <button type="button" class="row-btn" (click)="selectedStudent.set(row)">
                  {{ row.fullName }}
                </button>
                <span class="sub mono">CMS {{ row.cmsId }}</span>
              }
              @case ('program') {
                <span>{{ row.program }}</span>
                <span class="sub">Semester {{ row.semester }}</span>
              }
              @case ('hostel') {
                <span>{{ row.hostelName || 'Not assigned' }}</span>
                <span class="sub">{{ bedDisplay(row) }}</span>
              }
              @case ('status') {
                <app-status-badge [label]="row.residencyStatus" [small]="true" />
              }
              @case ('action') {
                @if (!row.hostelId && row.residencyStatus !== 'Suspended') {
                  <button type="button" class="btn btn-primary btn-sm" (click)="openAssignModal(row)">
                    Assign hostel
                  </button>
                } @else {
                  <button type="button" class="btn btn-ghost btn-sm" (click)="selectedStudent.set(row)">
                    Manage
                  </button>
                }
              }
            }
          </ng-template>
        </app-data-table>
      }

      <!-- Tab 2: Sensitive Academic / Identity Profile Corrections -->
      @if (activeTab() === 'corr') {
        <div class="stack" style="gap: 12px">
          <app-alert-box
            tone="warning"
            title="Sensitive academic &amp; identity corrections"
            message="Full name, Date of birth, School, Department, Programme, and Semester corrections are restricted to System Admin review. Ordinary contact and guardian corrections are handled by Hostel Managers."
          />

          <app-data-table
            [rows]="sensitiveCorrections()"
            [columns]="corrColumns"
            searchPlaceholder="Search by student, CMS ID, or field"
            ariaLabel="Sensitive profile corrections"
            noun="requests"
            emptyIcon="file"
            emptyTitle="No sensitive profile corrections"
            emptyDescription="Pending and decided sensitive academic/identity correction requests appear here."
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

    <!-- Add / Edit Student Modal -->
    <app-modal-dialog
      [visible]="studentFormOpen()"
      [title]="editingStudent() ? 'Edit ' + editingStudent()!.fullName : 'Add student'"
      (closed)="studentFormOpen.set(false)"
    >
      <form
        id="adminStudentForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="studentForm"
        (ngSubmit)="submitStudent()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Save failed'"
            [message]="actionError()!"
          />
        }

        <div class="form-grid">
          <app-form-field
            label="CMS ID"
            forId="as-cms"
            [required]="true"
            [helpText]="editingStudent() ? 'CMS ID cannot be changed.' : '6-digit student CMS ID'"
            [error]="studentFieldError('cmsId')"
          >
            <input
              id="as-cms"
              type="text"
              class="control mono"
              formControlName="cmsId"
              [readonly]="!!editingStudent()"
              placeholder="e.g. 412345"
              [class.is-invalid]="!!studentFieldError('cmsId')"
            />
          </app-form-field>

          <app-form-field label="Gender" forId="as-gen" [required]="true">
            <select id="as-gen" class="control" formControlName="gender">
              <option value="F">Female</option>
              <option value="M">Male</option>
            </select>
          </app-form-field>

          <app-form-field
            label="Full name"
            forId="as-name"
            [required]="true"
            [fullWidth]="true"
            [error]="studentFieldError('fullName')"
          >
            <input
              id="as-name"
              type="text"
              class="control"
              formControlName="fullName"
              [class.is-invalid]="!!studentFieldError('fullName')"
            />
          </app-form-field>

          <app-form-field label="Programme" forId="as-prog" [required]="true">
            <select id="as-prog" class="control" formControlName="program">
              @for (p of programOptions(); track p) {
                <option [value]="p">{{ p }}</option>
              }
            </select>
          </app-form-field>

          <app-form-field
            label="Semester"
            forId="as-sem"
            [required]="true"
            [error]="studentFieldError('semester')"
          >
            <input
              id="as-sem"
              type="number"
              min="1"
              max="10"
              class="control"
              formControlName="semester"
              [class.is-invalid]="!!studentFieldError('semester')"
            />
          </app-form-field>
        </div>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="studentFormOpen.set(false)">
          Cancel
        </button>
        <button type="submit" form="adminStudentForm" class="btn btn-primary" [disabled]="submitting()">
          {{ editingStudent() ? 'Save' : 'Add student' }}
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Bulk Student CSV Import Modal (Zero prefilled records; live Valid/Invalid preview) -->
    <app-modal-dialog
      [visible]="bulkModalOpen()"
      title="Bulk import students (CSV)"
      subtitle="Upload or paste CSV rows to validate required fields, duplicate CMS IDs, and gender-matched hostels before importing."
      [wide]="true"
      (closed)="bulkModalOpen.set(false)"
    >
      <div class="stack" style="gap: 12px">
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Import failed'"
            [message]="actionError()!"
          />
        }

        <p class="help m-0">
          Expected columns:
          <span class="mono">cmsId,fullName,gender(F/M),program,semester[,hostelCode]</span>
        </p>

        <div class="flex flex-wrap items-center gap-2">
          <label class="btn btn-secondary btn-sm cursor-pointer">
            <app-icon name="upload" size="sm" />
            Choose CSV file
            <input type="file" accept=".csv,text/csv" class="sr-only" (change)="onCsvFilePicked($event)" />
          </label>
          <span class="help">Or paste CSV rows below (starts empty — no sample data prefilled).</span>
        </div>

        <app-form-field label="CSV rows" forId="bulk-csv-text" [fullWidth]="true">
          <textarea
            id="bulk-csv-text"
            class="control mono"
            rows="5"
            [value]="bulkCsvText()"
            placeholder="cmsId,fullName,gender(F/M),program,semester,hostelCode"
            (input)="onCsvTextInput($event)"
          ></textarea>
        </app-form-field>

        @if (bulkPreviewRows().length > 0) {
          <div class="flex flex-wrap items-center gap-2">
            <app-status-badge [label]="validBulkRows().length + ' valid'" tone="success" [small]="true" />
            <app-status-badge
              [label]="invalidBulkRows().length + ' invalid'"
              [tone]="invalidBulkRows().length > 0 ? 'danger' : 'neutral'"
              [small]="true"
            />
          </div>

          <div class="table-wrap max-h-[220px] overflow-auto">
            <table class="hms-table table-compact" aria-label="CSV validation preview">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">CMS ID</th>
                  <th scope="col">Full name</th>
                  <th scope="col">Gender</th>
                  <th scope="col">Hostel</th>
                  <th scope="col">Validation</th>
                </tr>
              </thead>
              <tbody>
                @for (row of bulkPreviewRows(); track row.rowNumber) {
                  <tr>
                    <td>{{ row.rowNumber }}</td>
                    <td class="mono">{{ row.cmsId || '—' }}</td>
                    <td>{{ row.fullName || '—' }}</td>
                    <td>{{ row.gender || '—' }}</td>
                    <td class="mono">{{ row.hostelCode || 'Unassigned' }}</td>
                    <td>
                      @if (row.valid) {
                        <app-status-badge label="Valid" tone="success" [small]="true" />
                      } @else {
                        <span class="text-[12px] text-[#C62828]">{{ row.errors.join('; ') }}</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="bulkModalOpen.set(false)">
          Cancel
        </button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="submitting() || validBulkRows().length === 0"
          (click)="submitBulkImport()"
        >
          Import {{ validBulkRows().length }} valid row{{ validBulkRows().length === 1 ? '' : 's' }}
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Student Detail & Actions Modal -->
    <app-modal-dialog
      [visible]="selectedStudent() !== null"
      [title]="selectedStudent()?.fullName ?? 'Student details'"
      [wide]="true"
      (closed)="selectedStudent.set(null)"
    >
      @if (selectedStudent(); as s) {
        <div class="flex flex-wrap items-center gap-2">
          <app-status-badge [label]="s.residencyStatus" />
          <span class="help mono">CMS {{ s.cmsId }} · {{ s.program }} · Semester {{ s.semester }}</span>
        </div>

        <div class="kv">
          <div>
            <div class="k">Hostel</div>
            <div class="v">{{ s.hostelName || 'Not assigned' }}</div>
          </div>
          <div>
            <div class="k">Room and bed</div>
            <div class="v">
              {{ bedDisplay(s) }} <span class="help">(allocated by Hostel Manager)</span>
            </div>
          </div>
          <div>
            <div class="k">Assigned on</div>
            <div class="v">{{ s.assignedOn ? formatDate(s.assignedOn) : 'Not assigned' }}</div>
          </div>
        </div>

        <div class="stack" style="gap: 6px">
          <h3 class="m-0">Allocation history</h3>
          <app-timeline [entries]="studentHistoryTimeline()" emptyText="No allocation history recorded." />
        </div>
      }

      <ng-container footer>
        <button type="button" class="btn btn-secondary" (click)="selectedStudent.set(null)">Close</button>
        @if (selectedStudent(); as s) {
          <button type="button" class="btn btn-secondary" (click)="openStatusModal(s)">Account status</button>
          <button type="button" class="btn btn-secondary" (click)="openStudentForm(s)">Edit</button>
          @if (!s.hostelId) {
            <button type="button" class="btn btn-primary" (click)="openAssignModal(s)">
              Assign to hostel
            </button>
          } @else {
            <button type="button" class="btn btn-secondary" (click)="openTransferModal(s)">
              Transfer hostel
            </button>
          }
        }
      </ng-container>
    </app-modal-dialog>

    <!-- Student Account Status Modal -->
    <app-modal-dialog
      [visible]="statusTarget() !== null"
      [title]="statusTarget() ? 'Account status: ' + statusTarget()!.fullName : 'Account status'"
      (closed)="statusTarget.set(null)"
    >
      <form
        id="studentStatusForm"
        class="stack"
        style="gap: 12px"
        [formGroup]="statusForm"
        (ngSubmit)="submitStudentStatus()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Status update failed'"
            [message]="actionError()!"
          />
        }

        <app-form-field label="Login account status" forId="stu-acc-status" [required]="true" [fullWidth]="true">
          <select id="stu-acc-status" class="control" formControlName="status">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
          </select>
        </app-form-field>

        <app-form-field label="Reason (optional)" forId="stu-acc-reason" [fullWidth]="true">
          <textarea id="stu-acc-reason" class="control" rows="2" formControlName="reason"></textarea>
        </app-form-field>
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="statusTarget.set(null)">
          Cancel
        </button>
        <button type="submit" form="studentStatusForm" class="btn btn-primary" [disabled]="submitting()">
          Save status
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Assign / Transfer Hostel Modal -->
    <app-modal-dialog
      [visible]="hostelOpTarget() !== null"
      [title]="hostelOpMode() === 'assign' ? 'Assign student to hostel' : 'Transfer student hostel'"
      [subtitle]="
        hostelOpMode() === 'assign'
          ? 'The Hostel Manager allocates the specific room and bed. Admin assigns hostels only.'
          : 'Transferring releases the current bed; the new Hostel Manager allocates a bed.'
      "
      (closed)="hostelOpTarget.set(null)"
    >
      <form
        id="hostelOpForm"
        class="stack"
        style="gap: 14px"
        [formGroup]="hostelOpForm"
        (ngSubmit)="submitHostelOp()"
      >
        @if (actionError()) {
          <app-alert-box
            [tone]="actionIsPreview() ? 'warning' : 'danger'"
            [title]="actionIsPreview() ? 'Action unavailable in Development Preview' : 'Operation failed'"
            [message]="actionError()!"
          />
        }

        <app-form-field
          [label]="hostelOpMode() === 'assign' ? 'Hostel (gender-matched active hostels)' : 'New hostel'"
          forId="ho-hostel"
          [required]="true"
          [fullWidth]="true"
        >
          <select id="ho-hostel" class="control" formControlName="hostelId">
            <option value="">Select hostel</option>
            @for (h of eligibleHostelsForOp(); track h.id) {
              <option [value]="h.id">
                {{ h.name }} ({{ h.totalBeds - h.occupiedBeds }} beds available)
              </option>
            }
          </select>
        </app-form-field>

        @if (hostelOpMode() === 'transfer') {
          <app-form-field label="Reason for transfer" forId="ho-reason" [required]="true" [fullWidth]="true">
            <textarea id="ho-reason" class="control" rows="3" formControlName="reason"></textarea>
          </app-form-field>
        }
      </form>

      <ng-container footer>
        <button type="button" class="btn btn-secondary" [disabled]="submitting()" (click)="hostelOpTarget.set(null)">
          Cancel
        </button>
        <button type="submit" form="hostelOpForm" class="btn btn-primary" [disabled]="submitting()">
          {{ hostelOpMode() === 'assign' ? 'Assign hostel' : 'Transfer student' }}
        </button>
      </ng-container>
    </app-modal-dialog>

    <!-- Sensitive Correction Detail & Decision Modals -->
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
            (click)="openCorrectionDecision(selectedCorrection()!, 'Rejected')"
          >
            Reject
          </button>
          <button
            type="button"
            class="btn btn-primary"
            (click)="openCorrectionDecision(selectedCorrection()!, 'Approved')"
          >
            Approve
          </button>
        }
      </ng-container>
    </app-request-detail-dialog>

    <app-decision-modal
      [visible]="corrDecisionTarget() !== null"
      [title]="(corrDecisionAction() === 'Rejected' ? 'Reject ' : 'Approve ') + (corrDecisionTarget()?.id ?? '') + '?'"
      [subtitle]="corrDecisionTarget() ? corrDecisionTarget()!.student.fullName + ' · ' + corrDecisionTarget()!.summary : ''"
      [remarksLabel]="corrDecisionAction() === 'Rejected' ? 'Reason for rejection' : 'Remarks (optional)'"
      [remarksRequired]="corrDecisionAction() === 'Rejected'"
      [confirmLabel]="corrDecisionAction() === 'Rejected' ? 'Reject' : 'Approve'"
      [danger]="corrDecisionAction() === 'Rejected'"
      [submitting]="submitting()"
      [errorMessage]="actionError()"
      [isPreviewError]="actionIsPreview()"
      (closed)="corrDecisionTarget.set(null)"
      (submitted)="submitCorrectionDecision($event)"
    />
  `,
})
export class AdminStudentsComponent implements OnInit {
  private readonly adminApi = inject(AdminPortalService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly crumbs = breadcrumbsForModule('admin', '/admin/students');
  protected readonly programs = PROGRAMS;

  protected readonly activeTab = signal<'list' | 'corr'>('list');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly previewUnavailable = signal(false);

  protected readonly students = signal<readonly AdminStudentRecord[]>([]);
  protected readonly hostels = signal<readonly AdminHostelRecord[]>([]);
  protected readonly sensitiveCorrections = signal<readonly ManagerRequestRecord[]>([]);

  protected readonly selectedStudent = signal<AdminStudentRecord | null>(null);
  protected readonly studentFormOpen = signal(false);
  protected readonly editingStudent = signal<AdminStudentRecord | null>(null);

  protected readonly bulkModalOpen = signal(false);
  protected readonly bulkCsvText = signal('');

  protected readonly hostelOpTarget = signal<AdminStudentRecord | null>(null);
  protected readonly hostelOpMode = signal<'assign' | 'transfer'>('assign');
  protected readonly statusTarget = signal<AdminStudentRecord | null>(null);

  protected readonly selectedCorrection = signal<ManagerRequestRecord | null>(null);
  protected readonly corrDecisionTarget = signal<ManagerRequestRecord | null>(null);
  protected readonly corrDecisionAction = signal<'Approved' | 'Rejected'>('Approved');

  protected readonly submitting = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly actionIsPreview = signal(false);
  protected readonly issuedCredentialNotice = signal<string | null>(null);

  protected readonly programOptions = computed<readonly string[]>(() => {
    const current = this.editingStudent()?.program?.trim();
    if (!current || (PROGRAMS as readonly string[]).includes(current)) {
      return PROGRAMS;
    }
    return [current, ...PROGRAMS];
  });

  protected readonly statusForm = this.fb.nonNullable.group({
    status: ['active' as StaffAccountStatus, Validators.required],
    reason: ['', Validators.maxLength(500)],
  });

  protected readonly studentForm = this.fb.nonNullable.group({
    cmsId: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    fullName: ['', [Validators.required, Validators.maxLength(120)]],
    gender: ['F' as 'F' | 'M', Validators.required],
    program: [PROGRAMS[0] as string, Validators.required],
    semester: [1, [Validators.required, Validators.min(1), Validators.max(10)]],
  });

  protected readonly hostelOpForm = this.fb.nonNullable.group({
    hostelId: ['', Validators.required],
    reason: [''],
  });

  protected readonly tabs = computed<readonly TabOption[]>(() => [
    { key: 'list', label: 'Students', count: this.students().length || undefined },
    {
      key: 'corr',
      label: 'Sensitive profile corrections',
      count: this.sensitiveCorrections().filter((r) => r.status === 'Pending').length || undefined,
    },
  ]);

  protected readonly existingCmsSet = computed(
    () => new Set(this.students().map((s) => s.cmsId)),
  );

  protected readonly bulkPreviewRows = computed<readonly BulkStudentCsvRow[]>(() =>
    parseAndValidateBulkStudentsCsv(
      this.bulkCsvText(),
      this.existingCmsSet(),
      this.hostels(),
    ),
  );

  protected readonly validBulkRows = computed(() =>
    this.bulkPreviewRows().filter((r) => r.valid),
  );

  protected readonly invalidBulkRows = computed(() =>
    this.bulkPreviewRows().filter((r) => !r.valid),
  );

  protected readonly eligibleHostelsForOp = computed(() => {
    const stu = this.hostelOpTarget();
    if (!stu) {
      return [];
    }
    const wantGender = stu.gender === 'F' ? 'Girls' : 'Boys';
    return this.hostels().filter(
      (h) =>
        h.active &&
        h.gender === wantGender &&
        (this.hostelOpMode() === 'assign' || h.id !== stu.hostelId),
    );
  });

  protected readonly studentHistoryTimeline = computed<readonly TimelineEntry[]>(() =>
    (this.selectedStudent()?.allocationHistory ?? []).map((x) => ({
      timestamp: formatDisplayDateTime(x.timestamp),
      actor: x.actor,
      role: x.role,
      text: x.action,
      note: [x.fromBed ? `From ${x.fromBed}` : null, x.toBed ? `To ${x.toBed}` : null, x.note ?? null]
        .filter(Boolean)
        .join(' · '),
    })),
  );

  protected readonly columns: readonly TableColumn<AdminStudentRecord>[] = [
    { key: 'name', label: 'Student', main: true, sortable: true, value: (s) => `${s.fullName} ${s.cmsId}` },
    { key: 'program', label: 'Programme', sortable: true, value: (s) => s.program },
    { key: 'hostel', label: 'Hostel', sortable: true, value: (s) => s.hostelName || 'Not assigned' },
    { key: 'status', label: 'Status', sortable: true, value: (s) => s.residencyStatus },
    { key: 'action', label: 'Action', value: () => '' },
  ];

  protected readonly filters = computed<readonly TableFilter<AdminStudentRecord>[]>(() => [
    {
      key: 'hostel',
      label: 'Hostel',
      options: this.hostels().map((h) => ({ value: h.id, label: h.name })),
      predicate: (row, val) => row.hostelId === val,
    },
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'Not assigned', label: 'Not assigned' },
        { value: 'Pending allocation', label: 'Pending allocation' },
        { value: 'Active', label: 'Active' },
        { value: 'Cleared', label: 'Cleared' },
      ],
      predicate: (row, val) => row.residencyStatus === val,
    },
    {
      key: 'gender',
      label: 'Gender',
      options: [
        { value: 'F', label: 'Female' },
        { value: 'M', label: 'Male' },
      ],
      predicate: (row, val) => row.gender === val,
    },
  ]);

  protected readonly corrColumns: readonly TableColumn<ManagerRequestRecord>[] = [
    {
      key: 'student',
      label: 'Student',
      main: true,
      sortable: true,
      value: (r) => `${r.student.fullName} ${r.student.cmsId}`,
    },
    {
      key: 'change',
      label: 'Sensitive field',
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

  ngOnInit(): void {
    void this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.previewUnavailable.set(false);

    const [stuRes, hosRes, corrRes] = await Promise.all([
      this.adminApi.getStudents(),
      this.adminApi.getHostels(),
      this.adminApi.getSensitiveProfileCorrections(),
    ]);
    this.loading.set(false);

    if (stuRes.isPreviewUnavailable) {
      this.previewUnavailable.set(true);
      this.students.set([]);
      this.hostels.set([]);
      this.sensitiveCorrections.set([]);
      return;
    }
    if (!stuRes.ok) {
      this.error.set(stuRes.error);
      return;
    }
    this.students.set(stuRes.data ?? []);
    this.hostels.set(hosRes.ok && hosRes.data ? hosRes.data : []);
    this.sensitiveCorrections.set(corrRes.ok && corrRes.data ? corrRes.data : []);
  }

  protected openStudentForm(student: AdminStudentRecord | null): void {
    this.selectedStudent.set(null);
    this.editingStudent.set(student);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.studentForm.reset({
      cmsId: student?.cmsId ?? '',
      fullName: student?.fullName ?? '',
      gender: student?.gender ?? 'F',
      program: student?.program ?? PROGRAMS[0],
      semester: student?.semester ?? 1,
    });
    this.studentFormOpen.set(true);
  }

  protected studentFieldError(name: 'cmsId' | 'fullName' | 'semester'): string {
    const ctrl = this.studentForm.controls[name];
    if (!ctrl.touched && !ctrl.dirty) {
      return '';
    }
    if (ctrl.hasError('required')) {
      return 'This field is required.';
    }
    if (ctrl.hasError('pattern')) {
      return 'CMS ID must be 6 digits.';
    }
    if (ctrl.hasError('min') || ctrl.hasError('max')) {
      return 'Semester must be between 1 and 10.';
    }
    return '';
  }

  protected async submitStudent(): Promise<void> {
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.studentForm.markAllAsTouched();
    if (this.studentForm.invalid) {
      return;
    }

    this.submitting.set(true);
    const res = await this.adminApi.saveStudent({
      id: this.editingStudent()?.id,
      cmsId: this.studentForm.controls.cmsId.value.trim(),
      fullName: this.studentForm.controls.fullName.value.trim(),
      gender: this.studentForm.controls.gender.value,
      program: this.studentForm.controls.program.value,
      semester: Number(this.studentForm.controls.semester.value),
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
    this.studentFormOpen.set(false);
    if (res.data?.temporaryPassword) {
      this.issuedCredentialNotice.set(
        `Student "${res.data.cmsId}" (${res.data.fullName}) created. One-time temporary password: ${res.data.temporaryPassword}`,
      );
    }
    this.toast.show('Student record saved.', 'success');
    void this.loadData();
  }

  protected openStatusModal(student: AdminStudentRecord): void {
    this.selectedStudent.set(null);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.statusForm.reset({
      status: student.accountStatus ?? 'active',
      reason: '',
    });
    this.statusTarget.set(student);
  }

  protected async submitStudentStatus(): Promise<void> {
    const target = this.statusTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const res = await this.adminApi.changeStudentStatus({
      studentId: target.id,
      status: this.statusForm.controls.status.value,
      reason: this.statusForm.controls.reason.value.trim(),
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
    this.statusTarget.set(null);
    this.toast.show('Student account status updated.', 'success');
    void this.loadData();
  }

  protected openBulkImport(): void {
    this.bulkCsvText.set('');
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.bulkModalOpen.set(true);
  }

  protected onCsvTextInput(event: Event): void {
    this.bulkCsvText.set((event.target as HTMLTextAreaElement).value);
  }

  protected async onCsvFilePicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    this.bulkCsvText.set(text);
    input.value = '';
  }

  protected async submitBulkImport(): Promise<void> {
    const valid = this.validBulkRows();
    if (valid.length === 0) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const res = await this.adminApi.bulkImportStudents({
      rows: valid.map((r) => ({
        cmsId: r.cmsId,
        fullName: r.fullName,
        gender: r.gender as 'F' | 'M',
        program: r.program,
        semester: r.semester!,
        hostelCode: r.hostelCode,
      })),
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
    this.bulkModalOpen.set(false);
    this.toast.show(`${res.data?.importedCount ?? valid.length} student(s) imported.`, 'success');
    void this.loadData();
  }

  protected openAssignModal(student: AdminStudentRecord): void {
    this.selectedStudent.set(null);
    this.hostelOpMode.set('assign');
    this.hostelOpForm.reset({ hostelId: '', reason: '' });
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.hostelOpTarget.set(student);
  }

  protected openTransferModal(student: AdminStudentRecord): void {
    this.selectedStudent.set(null);
    this.hostelOpMode.set('transfer');
    this.hostelOpForm.reset({ hostelId: '', reason: '' });
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.hostelOpTarget.set(student);
  }

  protected async submitHostelOp(): Promise<void> {
    const target = this.hostelOpTarget();
    if (!target) {
      return;
    }
    this.hostelOpForm.markAllAsTouched();
    const hostelId = this.hostelOpForm.controls.hostelId.value;
    const reason = this.hostelOpForm.controls.reason.value.trim();
    if (!hostelId || (this.hostelOpMode() === 'transfer' && !reason)) {
      this.actionError.set('Please complete all required fields.');
      return;
    }

    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const res =
      this.hostelOpMode() === 'assign'
        ? await this.adminApi.assignStudentHostel({ studentId: target.id, hostelId })
        : await this.adminApi.transferStudentHostel({
            studentId: target.id,
            newHostelId: hostelId,
            reason,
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
    this.hostelOpTarget.set(null);
    this.toast.show(
      this.hostelOpMode() === 'assign'
        ? 'Student assigned to hostel.'
        : 'Transfer recorded and hostels notified.',
      'success',
    );
    void this.loadData();
  }

  protected openCorrectionDecision(
    req: ManagerRequestRecord,
    action: 'Approved' | 'Rejected',
  ): void {
    this.selectedCorrection.set(null);
    this.corrDecisionAction.set(action);
    this.actionError.set(null);
    this.actionIsPreview.set(false);
    this.corrDecisionTarget.set(req);
  }

  protected async submitCorrectionDecision(remarks: string): Promise<void> {
    const target = this.corrDecisionTarget();
    if (!target) {
      return;
    }
    this.submitting.set(true);
    this.actionError.set(null);
    this.actionIsPreview.set(false);

    const res = await this.adminApi.decideSensitiveCorrection({
      requestId: target.id,
      decision: this.corrDecisionAction(),
      remarks: remarks || undefined,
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
    this.corrDecisionTarget.set(null);
    this.toast.show(`Sensitive correction ${this.corrDecisionAction().toLowerCase()}.`, 'success');
    void this.loadData();
  }

  protected bedDisplay(s: AdminStudentRecord): string {
    if (s.floor && s.roomNumber && s.bedLabel) {
      return `Floor ${s.floor} · Room ${s.roomNumber} · Bed ${s.bedLabel}`;
    }
    return s.hostelId ? 'Pending allocation' : 'Not assigned';
  }

  protected formatDate(iso: string): string {
    return formatDisplayDate(iso);
  }
}
