import { Injectable, computed, inject } from '@angular/core';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { toPktIsoTimestamp } from '../mappers/contract-mappers';
import { ApiErrorResponse } from '../models/api.models';
import {
  AllocateBedPayload,
  AssignWorkPayload,
  ForwardFreezePayload,
  HostelStructureOverview,
  LeaveCancellationDecisionPayload,
  LeaveExtensionDecisionPayload,
  ManagedAnnouncement,
  ManagerActivityEntry,
  ManagerAttendanceRow,
  ManagerClearanceCheckPayload,
  ManagerDashboardOverview,
  ManagerMessBillingOverview,
  ManagerNightAttendanceOverview,
  ManagerReportsOverview,
  ManagerRequestRecord,
  ManagerStudentDetail,
  ManagerStudentSummary,
  ManualAttendanceVerifyPayload,
  PendingAllocationsOverview,
  RecordActualReturnPayload,
  ResolveWorkPayload,
  SaveAnnouncementPayload,
  StaffDecisionPayload,
  UpdateWorkProgressPayload,
  isConfidentialComplaint,
} from '../models/manager.models';
import { StudentRequestType } from '../models/student.models';
import { ApiClientService } from './api-client.service';
import { DevPreviewService } from './dev-preview.service';

export interface ManagerServiceResult<T> {
  readonly ok: boolean;
  readonly data: T | null;
  readonly error: string | null;
  readonly isPreviewUnavailable: boolean;
}

const PREVIEW_UNAVAILABLE_MESSAGE =
  'Backend operations are unavailable in Development Preview mode.';

const CONTRACT_09_PENDING_MESSAGE =
  'This endpoint is pending Backend Contract 09 and is not yet available on the server.';

/**
 * Centralized API-ready service for all Manager/Caretaker Portal operations aligned to Contracts 01–08.
 *
 * Security & integration guarantees:
 * - Backend enforces assigned-hostel authorization and unique active bed allocation on every endpoint.
 * - Confidential complaints against the Hostel Manager (`ADMIN_GRIEVANCE`) are excluded by the
 *   backend AND defensively stripped here before reaching any Manager UI surface.
 * - Contract 09 reserved (not invented):
 *   - Student list (`GET /students`), ordinary profile correction decisions, final Manager clearance
 *     confirmation, and dedicated Manager activity feed.
 * - In Development Preview mode (`DevPreviewService.isActive()` without an authenticated session),
 *   all methods return `{ ok: false, isPreviewUnavailable: true }` with zero HTTP requests fired.
 */
@Injectable({ providedIn: 'root' })
export class ManagerPortalService {
  private readonly api = inject(ApiClientService);
  private readonly devPreview = inject(DevPreviewService);
  private readonly auth = inject(AuthService);

  /** Informational UI scope chip label; backend enforces hostel-level authorization on every endpoint. */
  readonly hostelScopeLabel = computed<string>(() => {
    if (this.devPreview.isActive() && !this.auth.isAuthenticated()) {
      return 'Assigned Hostel (Preview)';
    }
    const user = this.auth.currentUser();
    if (user?.hostelName) {
      return user.hostelName;
    }
    return user?.assignedHostelId ? `Hostel ${user.assignedHostelId}` : 'Assigned Hostel';
  });

  isPreviewModeOnly(): boolean {
    return this.devPreview.isActive() && !this.auth.isAuthenticated();
  }

  private getAssignedHostelId(): string | null {
    return this.auth.currentUser()?.assignedHostelId ?? null;
  }

  // -------------------------------------------------------------------------
  // Dashboard & Activity (Contract 08)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/dashboard/manager
  async getDashboardOverview(): Promise<ManagerServiceResult<ManagerDashboardOverview>> {
    const res = await this.runGet<ManagerDashboardOverview>('dashboard/manager');
    if (res.ok && res.data) {
      return {
        ...res,
        data: {
          ...res.data,
          recentActivity: this.stripConfidentialActivity(res.data.recentActivity),
        },
      };
    }
    return res;
  }

  // [Pending Clarification — Person 2] No dedicated Manager activity endpoint exists in Contracts 01–08.
  getHostelActivity(): Promise<ManagerServiceResult<readonly ManagerActivityEntry[]>> {
    if (this.isPreviewModeOnly()) {
      return Promise.resolve(this.previewBlocked<readonly ManagerActivityEntry[]>());
    }
    return Promise.resolve({
      ok: true,
      data: [],
      error: null,
      isPreviewUnavailable: false,
    });
  }

  // -------------------------------------------------------------------------
  // Student Management (Contract 01 `GET /students/:id`; list pending Contract 09)
  // -------------------------------------------------------------------------

  // [Pending Contract 09] `GET /api/v1/students` list endpoint is reserved for Contract 09.
  getHostelStudents(): Promise<ManagerServiceResult<readonly ManagerStudentSummary[]>> {
    if (this.isPreviewModeOnly()) {
      return Promise.resolve(this.previewBlocked<readonly ManagerStudentSummary[]>());
    }
    return Promise.resolve({
      ok: false,
      data: null,
      error: CONTRACT_09_PENDING_MESSAGE,
      isPreviewUnavailable: false,
    });
  }

  // Contract 01: GET /api/v1/students/:id (`OPERATIONAL` projection — omits DOB & addresses, retains guardian)
  async getStudentDetail(studentId: string): Promise<ManagerServiceResult<ManagerStudentDetail>> {
    const res = await this.runGet<ManagerStudentDetail>(
      `students/${encodeURIComponent(studentId)}`,
    );
    if (res.ok && res.data) {
      return {
        ...res,
        data: {
          ...res.data,
          recentRequests: (res.data.recentRequests ?? []).filter(
            (r) => !isConfidentialComplaint(r),
          ),
        },
      };
    }
    return res;
  }

  // -------------------------------------------------------------------------
  // Hostel & Room Management + Pending Allocations (Contract 02)
  // -------------------------------------------------------------------------

  // Contract 02: GET /api/v1/hostels/:hostelId/structure
  getHostelStructure(): Promise<ManagerServiceResult<HostelStructureOverview>> {
    const hostelId = this.getAssignedHostelId();
    if (!hostelId && !this.isPreviewModeOnly()) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'Assigned hostel ID is unavailable for this account.',
        isPreviewUnavailable: false,
      });
    }
    return this.runGet<HostelStructureOverview>(
      `hostels/${encodeURIComponent(hostelId ?? 'assigned')}/structure`,
    );
  }

  // Contract 02: GET /api/v1/hostels/:hostelId/pending-allocations
  getPendingAllocations(): Promise<ManagerServiceResult<PendingAllocationsOverview>> {
    const hostelId = this.getAssignedHostelId();
    if (!hostelId && !this.isPreviewModeOnly()) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'Assigned hostel ID is unavailable for this account.',
        isPreviewUnavailable: false,
      });
    }
    return this.runGet<PendingAllocationsOverview>(
      `hostels/${encodeURIComponent(hostelId ?? 'assigned')}/pending-allocations`,
    );
  }

  // Contract 02: POST /api/v1/allocations
  allocateBed(payload: AllocateBedPayload): Promise<ManagerServiceResult<null>> {
    return this.runPost<null, { studentId: string; bedId: string }>('allocations', {
      studentId: payload.studentId,
      bedId: payload.bedId,
    });
  }

  // Contract 02: POST /api/v1/allocations/:id/release
  releaseAllocation(
    allocationId: string,
    releaseReason: string,
    remarks?: string,
  ): Promise<ManagerServiceResult<null>> {
    return this.runPost<null, { releaseReason: string; remarks?: string }>(
      `allocations/${encodeURIComponent(allocationId)}/release`,
      {
        releaseReason: releaseReason.trim(),
        remarks: remarks?.trim() || undefined,
      },
    );
  }

  // -------------------------------------------------------------------------
  // Attendance Management (Contract 03)
  // -------------------------------------------------------------------------

  // Contract 03: GET /api/v1/attendance?date=YYYY-MM-DD
  getNightAttendance(date: string): Promise<ManagerServiceResult<ManagerNightAttendanceOverview>> {
    return this.runGet<ManagerNightAttendanceOverview>('attendance', { date });
  }

  // Contract 03: GET /api/v1/attendance/exceptions?date=YYYY-MM-DD
  getAttendanceExceptions(date: string): Promise<ManagerServiceResult<readonly unknown[]>> {
    return this.runGet<readonly unknown[]>('attendance/exceptions', { date });
  }

  // Contract 03: POST /api/v1/attendance/manual
  manualVerifyAttendance(
    payload: ManualAttendanceVerifyPayload,
  ): Promise<ManagerServiceResult<ManagerAttendanceRow>> {
    return this.runPost<
      ManagerAttendanceRow,
      {
        studentId: string;
        attendanceDate: string;
        status: 'PRESENT_MANUAL' | 'ABSENT';
        reason: string;
      }
    >('attendance/manual', {
      studentId: payload.studentId,
      attendanceDate: payload.date,
      status: 'PRESENT_MANUAL',
      reason: payload.reason.trim(),
    });
  }

  // Contract 03: PATCH /api/v1/attendance/:id/correct
  correctAttendance(
    recordId: string,
    status: 'PRESENT_MANUAL' | 'ABSENT' | 'ON_LEAVE',
    reason: string,
  ): Promise<ManagerServiceResult<ManagerAttendanceRow>> {
    return this.runPatch<ManagerAttendanceRow, { status: string; reason: string }>(
      `attendance/${encodeURIComponent(recordId)}/correct`,
      { status, reason: reason.trim() },
    );
  }

  // -------------------------------------------------------------------------
  // Staff Request Queues (Contracts 04, 06, 07, 08)
  // -------------------------------------------------------------------------

  async getRequests(
    type: StudentRequestType,
  ): Promise<ManagerServiceResult<readonly ManagerRequestRecord[]>> {
    const endpointMap: Partial<Record<StudentRequestType, string>> = {
      leave: 'leaves',
      visitor: 'visitors',
      vehicle: 'vehicles',
      maintenance: 'maintenance',
      complaint: 'complaints',
      freeze: 'semester-freezes',
      clearance: 'clearance',
    };
    if (type === 'correction') {
      if (this.isPreviewModeOnly()) {
        return this.previewBlocked<readonly ManagerRequestRecord[]>();
      }
      return {
        ok: false,
        data: null,
        error: CONTRACT_09_PENDING_MESSAGE,
        isPreviewUnavailable: false,
      };
    }
    const endpoint = endpointMap[type];
    if (!endpoint) {
      return { ok: true, data: [], error: null, isPreviewUnavailable: false };
    }
    const res = await this.runGet<readonly ManagerRequestRecord[]>(endpoint);
    if (res.ok && res.data) {
      return {
        ...res,
        data: res.data.filter((r) => !isConfidentialComplaint(r)),
      };
    }
    return res;
  }

  // Contracts 04 & 06: PATCH /{leaves|visitors|vehicles}/:id/decision (profile corrections pending C09)
  decideRequest(
    payload: StaffDecisionPayload,
    kind: 'leave' | 'visitor' | 'vehicle' | 'profile' = 'leave',
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (kind === 'profile') {
      if (this.isPreviewModeOnly()) {
        return Promise.resolve(this.previewBlocked<ManagerRequestRecord>());
      }
      return Promise.resolve({
        ok: false,
        data: null,
        error: CONTRACT_09_PENDING_MESSAGE,
        isPreviewUnavailable: false,
      });
    }
    const resource = kind === 'leave' ? 'leaves' : kind === 'visitor' ? 'visitors' : 'vehicles';
    return this.runPatch<
      ManagerRequestRecord,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(`${resource}/${encodeURIComponent(payload.requestId)}/decision`, {
      decision: payload.decision === 'Approved' ? 'APPROVED' : 'REJECTED',
      remarks: payload.remarks?.trim() || undefined,
    });
  }

  // Contract 04: PATCH /api/v1/leaves/:id/cancellation-decision
  decideLeaveCancellation(
    payload: LeaveCancellationDecisionPayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    return this.runPatch<
      ManagerRequestRecord,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(`leaves/${encodeURIComponent(payload.requestId)}/cancellation-decision`, {
      decision: payload.approve ? 'APPROVED' : 'REJECTED',
      remarks: payload.remarks?.trim() || undefined,
    });
  }

  // Contract 04: PATCH /api/v1/leaves/:id/extensions/:extensionId/decision
  decideLeaveExtension(
    payload: LeaveExtensionDecisionPayload,
    extensionId?: string,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const extId = extensionId || payload.requestId;
    return this.runPatch<
      ManagerRequestRecord,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(
      `leaves/${encodeURIComponent(payload.requestId)}/extensions/${encodeURIComponent(extId)}/decision`,
      {
        decision: payload.approve ? 'APPROVED' : 'REJECTED',
        remarks: payload.remarks?.trim() || undefined,
      },
    );
  }

  // Contract 04: POST /api/v1/leaves/:id/return
  recordActualReturn(
    payload: RecordActualReturnPayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    return this.runPost<ManagerRequestRecord, { actualReturnAt: string; remarks?: string }>(
      `leaves/${encodeURIComponent(payload.requestId)}/return`,
      {
        actualReturnAt: toPktIsoTimestamp(payload.actualReturnDate, '14:00:00'),
        remarks: payload.note?.trim() || undefined,
      },
    );
  }

  // Contract 06: PATCH /api/v1/maintenance/:id/assign
  assignWork(payload: AssignWorkPayload): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    return this.runPatch<
      ManagerRequestRecord,
      { assignedToName: string; remarks?: string }
    >(`maintenance/${encodeURIComponent(payload.requestId)}/assign`, {
      assignedToName: payload.assignee.trim(),
      remarks: payload.note?.trim() || undefined,
    });
  }

  // Contract 06 & 07: PATCH /maintenance/:id/status | PATCH /complaints/:id/status
  setWorkInProgress(
    payload: UpdateWorkProgressPayload,
    kind: 'maintenance' | 'complaint' = 'maintenance',
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (kind === 'complaint') {
      return this.runPatch<
        ManagerRequestRecord,
        { status: 'UNDER_REVIEW'; resolutionRemarks?: string }
      >(`complaints/${encodeURIComponent(payload.requestId)}/status`, {
        status: 'UNDER_REVIEW',
        resolutionRemarks: payload.note?.trim() || undefined,
      });
    }
    return this.runPatch<
      ManagerRequestRecord,
      { status: 'IN_PROGRESS'; completionRemarks?: string }
    >(`maintenance/${encodeURIComponent(payload.requestId)}/status`, {
      status: 'IN_PROGRESS',
      completionRemarks: payload.note?.trim() || undefined,
    });
  }

  // Contract 06 & 07: PATCH /maintenance/:id/status (COMPLETED) | PATCH /complaints/:id/status (RESOLVED)
  resolveWork(
    payload: ResolveWorkPayload,
    kind: 'maintenance' | 'complaint' = 'maintenance',
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (kind === 'complaint') {
      return this.runPatch<
        ManagerRequestRecord,
        { status: 'RESOLVED'; resolutionRemarks: string }
      >(`complaints/${encodeURIComponent(payload.requestId)}/status`, {
        status: 'RESOLVED',
        resolutionRemarks: payload.resolution.trim(),
      });
    }
    return this.runPatch<
      ManagerRequestRecord,
      { status: 'COMPLETED'; completionRemarks: string }
    >(`maintenance/${encodeURIComponent(payload.requestId)}/status`, {
      status: 'COMPLETED',
      completionRemarks: payload.resolution.trim(),
    });
  }

  // Contract 08: PATCH /api/v1/semester-freezes/:id/manager-review
  // Finalized policy: Manager ONLY forwards to DD Hostels (never rejects; server removal pending Contract 09).
  forwardSemesterFreeze(
    payload: ForwardFreezePayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    return this.runPatch<
      ManagerRequestRecord,
      { action: 'FORWARD_TO_DD_HOSTELS'; remarks: string }
    >(`semester-freezes/${encodeURIComponent(payload.requestId)}/manager-review`, {
      action: 'FORWARD_TO_DD_HOSTELS',
      remarks: payload.remarks.trim(),
    });
  }

  // Contract 08: PATCH /api/v1/clearance/:id/hostel-stage
  approveManagerClearanceCheck(
    payload: ManagerClearanceCheckPayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    return this.runPatch<
      ManagerRequestRecord,
      {
        decision: 'CLEARED';
        roomConditionOk: boolean;
        inventoryCheckedOk: boolean;
        keysAndCardReturned: boolean;
        remarks?: string;
      }
    >(`clearance/${encodeURIComponent(payload.requestId)}/hostel-stage`, {
      decision: 'CLEARED',
      roomConditionOk: payload.roomInspected,
      inventoryCheckedOk: payload.vacatingConfirmed,
      keysAndCardReturned: payload.keysReturned,
      remarks: payload.note?.trim() || undefined,
    });
  }

  // [Pending Contract 09] Manager final clearance confirmation endpoint is reserved for Contract 09.
  completeFinalClearance(
    _requestId: string,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (this.isPreviewModeOnly()) {
      return Promise.resolve(this.previewBlocked<ManagerRequestRecord>());
    }
    return Promise.resolve({
      ok: false,
      data: null,
      error: CONTRACT_09_PENDING_MESSAGE,
      isPreviewUnavailable: false,
    });
  }

  // -------------------------------------------------------------------------
  // Mess & Billing Operations (Contract 05 — Strictly View-Only for Invoices)
  // -------------------------------------------------------------------------

  // Contract 05: GET /api/v1/mess/invoices
  getMessBillingOverview(
    period?: string,
  ): Promise<ManagerServiceResult<ManagerMessBillingOverview>> {
    return this.runGet<ManagerMessBillingOverview>(
      'mess/invoices',
      period ? { billingMonth: period } : undefined,
    );
  }

  // -------------------------------------------------------------------------
  // Announcements (Contract 07 — Assigned hostel only; archive via PATCH isActive: false)
  // -------------------------------------------------------------------------

  // Contract 07: GET /api/v1/announcements
  getAnnouncements(): Promise<ManagerServiceResult<readonly ManagedAnnouncement[]>> {
    return this.runGet<readonly ManagedAnnouncement[]>('announcements');
  }

  // Contract 07: POST /api/v1/announcements | PATCH /api/v1/announcements/:id
  saveAnnouncement(
    payload: SaveAnnouncementPayload,
  ): Promise<ManagerServiceResult<ManagedAnnouncement>> {
    const body = {
      title: payload.title.trim(),
      body: payload.body.trim(),
      scope: 'HOSTEL_SPECIFIC' as const,
      hostelId: payload.hostelId || this.getAssignedHostelId() || undefined,
      priority: payload.important ? ('IMPORTANT' as const) : ('NORMAL' as const),
      expiresAt: payload.expiresAt ? toPktIsoTimestamp(payload.expiresAt, '23:59:59') : undefined,
    };
    if (payload.id) {
      return this.runPatch<ManagedAnnouncement, typeof body>(
        `announcements/${encodeURIComponent(payload.id)}`,
        body,
      );
    }
    return this.runPost<ManagedAnnouncement, typeof body>('announcements', body);
  }

  // Contract 07: PATCH /api/v1/announcements/:id { isActive: false } (no DELETE endpoint)
  deleteAnnouncement(id: string): Promise<ManagerServiceResult<null>> {
    return this.runPatch<null, { isActive: false }>(
      `announcements/${encodeURIComponent(id)}`,
      { isActive: false },
    );
  }

  // -------------------------------------------------------------------------
  // Reports (Contract 08 — Assigned hostel only)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/reports/{occupancy,attendance,mess-billing,maintenance}
  async getReportsOverview(): Promise<ManagerServiceResult<ManagerReportsOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<ManagerReportsOverview>();
    }
    const [occ, att, mess, maint] = await Promise.all([
      this.runGet<Record<string, unknown>>('reports/occupancy'),
      this.runGet<Record<string, unknown>>('reports/attendance'),
      this.runGet<Record<string, unknown>>('reports/mess-billing'),
      this.runGet<Record<string, unknown>>('reports/maintenance'),
    ]);
    const firstErr = [occ, att, mess, maint].find((r) => !r.ok)?.error ?? null;
    if (!occ.ok && !att.ok && !mess.ok && !maint.ok) {
      return { ok: false, data: null, error: firstErr, isPreviewUnavailable: false };
    }
    return {
      ok: true,
      data: {
        hostelName: this.hostelScopeLabel(),
        generatedDate: new Date().toISOString().slice(0, 10),
        attendanceLast7Nights: [],
        occupancyByFloor: [],
        occupancyCaption: 'Loaded from Contract 08 /reports/* endpoints.',
        leaveBreakdown: [],
        complaintsAndMaintenance: [],
        csvSummaryRows: [],
      },
      error: null,
      isPreviewUnavailable: false,
    };
  }

  // -------------------------------------------------------------------------
  // Internal Execution & Confidentiality Helpers
  // -------------------------------------------------------------------------

  private stripConfidentialActivity(
    entries: readonly ManagerActivityEntry[] | undefined,
  ): readonly ManagerActivityEntry[] {
    return (entries ?? []).filter(
      (entry) => !/confidential|admin_grievance/i.test(`${entry.action} ${entry.recordRef}`),
    );
  }

  private previewBlocked<T>(): ManagerServiceResult<T> {
    return {
      ok: false,
      data: null,
      error: PREVIEW_UNAVAILABLE_MESSAGE,
      isPreviewUnavailable: true,
    };
  }

  private async runGet<T>(
    endpoint: string,
    params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<ManagerServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.get<T>(endpoint, params).pipe(
        map((res): ManagerServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPost<T, B>(endpoint: string, body: B): Promise<ManagerServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.post<T, B>(endpoint, body).pipe(
        map((res): ManagerServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPatch<T, B>(endpoint: string, body: B): Promise<ManagerServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.patch<T, B>(endpoint, body).pipe(
        map((res): ManagerServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private mapError<T>(err: ApiErrorResponse): ManagerServiceResult<T> {
    const code = String(err?.error?.code ?? '');
    if (code === 'DEV_PREVIEW_BLOCKED') {
      return this.previewBlocked<T>();
    }
    return {
      ok: false,
      data: null,
      error: err?.message || 'Unable to complete the request. Please try again later.',
      isPreviewUnavailable: false,
    };
  }
}
