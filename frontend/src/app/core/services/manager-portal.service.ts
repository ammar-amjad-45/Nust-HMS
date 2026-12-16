import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import {
  Contract01StudentProfileDto,
  mapAnnouncementDtoToManaged,
  mapAttendanceToManagerOverview,
  mapContract01ProfileToUi,
  mapHostelStructureToOverview,
  mapMessInvoicesToManagerOverview,
  mapPendingAllocationsToOverview,
  toPktIsoTimestamp,
} from '../mappers/contract-mappers';
import {
  mapClearanceDtoToManagerRecord,
  mapComplaintDtoToManagerRecord,
  mapFreezeDtoToManagerRecord,
  mapLeaveDtoToManagerRecord,
  mapMaintenanceDtoToManagerRecord,
  mapManagerDashboardDto,
  mapManagerReportsDto,
  mapManagerRequestListByType,
  mapVehicleDtoToManagerRecord,
  mapVisitorDtoToManagerRecord,
} from '../mappers/portal-response-mappers';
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
  private readonly pendingExtensionIds = new Map<string, string>();
  private readonly resolvedHostelNameSignal = signal<string | null>(null);

  /** Informational UI scope chip label; backend enforces hostel-level authorization on every endpoint. */
  readonly hostelScopeLabel = computed<string>(() => {
    if (this.devPreview.isActive() && !this.auth.isAuthenticated()) {
      return 'Assigned Hostel (Preview)';
    }
    const user = this.auth.currentUser();
    if (user?.hostelName) {
      return user.hostelName;
    }
    if (this.resolvedHostelNameSignal()) {
      return this.resolvedHostelNameSignal()!;
    }
    return 'Assigned Hostel';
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
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<ManagerDashboardOverview>();
    }
    const [dashRes, annRes] = await Promise.all([
      this.runGet<Record<string, unknown>>('dashboard/manager'),
      this.runGet<readonly Record<string, unknown>[]>('announcements', { limit: 5 }),
    ]);
    if (!dashRes.ok || !dashRes.data) {
      return dashRes as unknown as ManagerServiceResult<ManagerDashboardOverview>;
    }
    const announcements = annRes.ok && Array.isArray(annRes.data) ? annRes.data : [];
    const mapped = mapManagerDashboardDto(dashRes.data, announcements);
    if (mapped.kpis.hostelName && mapped.kpis.hostelName !== 'Assigned Hostel') {
      this.resolvedHostelNameSignal.set(mapped.kpis.hostelName);
    }
    return {
      ...dashRes,
      data: {
        ...mapped,
        recentActivity: this.stripConfidentialActivity(mapped.recentActivity),
      },
    };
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
    const res = await this.runGet<Record<string, unknown>>(
      `students/${encodeURIComponent(studentId)}`,
    );
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerStudentDetail>;
    }
    if ('personal' in res.data) {
      const ui = mapContract01ProfileToUi(res.data as unknown as Contract01StudentProfileDto);
      return {
        ...res,
        data: {
          id: ui.id,
          cmsId: ui.cmsId,
          fullName: ui.fullName,
          school: ui.school ?? null,
          program: ui.program ?? null,
          semester: ui.semester ?? null,
          email: ui.email ?? null,
          phone: ui.phone ?? null,
          guardianName: ui.guardianName ?? null,
          guardianRelation: ui.guardianRelation ?? null,
          guardianPhone: ui.guardianPhone ?? null,
          floor: ui.floor ?? null,
          roomNumber: ui.roomNumber ?? null,
          bedLabel: ui.bedLabel ?? null,
          allocatedOn: ui.allocatedOn ?? null,
          residencyStatus: ui.residencyStatus,
          recentRequests: [],
        },
      };
    }
    const detail = res.data as unknown as ManagerStudentDetail;
    return {
      ...res,
      data: {
        ...detail,
        recentRequests: (detail.recentRequests ?? []).filter((r) => !isConfidentialComplaint(r)),
      },
    };
  }

  // -------------------------------------------------------------------------
  // Hostel & Room Management + Pending Allocations (Contract 02)
  // -------------------------------------------------------------------------

  // Contract 02: GET /api/v1/hostels/:hostelId/structure
  async getHostelStructure(): Promise<ManagerServiceResult<HostelStructureOverview>> {
    const hostelId = this.getAssignedHostelId();
    if (!hostelId && !this.isPreviewModeOnly()) {
      return {
        ok: false,
        data: null,
        error: 'Assigned hostel ID is unavailable for this account.',
        isPreviewUnavailable: false,
      };
    }
    const res = await this.runGet<Record<string, unknown>>(
      `hostels/${encodeURIComponent(hostelId ?? 'assigned')}/structure`,
    );
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<HostelStructureOverview>;
    }
    const mapped = mapHostelStructureToOverview(res.data);
    if (mapped.hostelName) {
      this.resolvedHostelNameSignal.set(mapped.hostelName);
    }
    return { ...res, data: mapped };
  }

  // Contract 02: GET /api/v1/hostels/:hostelId/pending-allocations
  async getPendingAllocations(): Promise<ManagerServiceResult<PendingAllocationsOverview>> {
    const hostelId = this.getAssignedHostelId();
    if (!hostelId && !this.isPreviewModeOnly()) {
      return {
        ok: false,
        data: null,
        error: 'Assigned hostel ID is unavailable for this account.',
        isPreviewUnavailable: false,
      };
    }
    const encodedId = encodeURIComponent(hostelId ?? 'assigned');
    const [pendingRes, structureRes, allocRes] = await Promise.all([
      this.runGet<readonly Record<string, unknown>[] | PendingAllocationsOverview>(
        `hostels/${encodedId}/pending-allocations`,
      ),
      this.runGet<Record<string, unknown>>(`hostels/${encodedId}/structure`),
      this.runGet<readonly Record<string, unknown>[]>('allocations', { limit: 20 }),
    ]);
    if (!pendingRes.ok || !pendingRes.data) {
      return pendingRes as unknown as ManagerServiceResult<PendingAllocationsOverview>;
    }
    if (!Array.isArray(pendingRes.data) && 'pendingStudents' in pendingRes.data) {
      return { ...pendingRes, data: pendingRes.data };
    }
    const structure =
      structureRes.ok && structureRes.data
        ? mapHostelStructureToOverview(structureRes.data)
        : null;
    const allocations = allocRes.ok && Array.isArray(allocRes.data) ? allocRes.data : [];
    return {
      ...pendingRes,
      data: mapPendingAllocationsToOverview(
        pendingRes.data as readonly Record<string, unknown>[],
        structure,
        allocations,
      ),
    };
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
  async getNightAttendance(
    date: string,
  ): Promise<ManagerServiceResult<ManagerNightAttendanceOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<ManagerNightAttendanceOverview>();
    }
    const [attRes, excRes, cfgRes] = await Promise.all([
      this.runGet<readonly Record<string, unknown>[] | ManagerNightAttendanceOverview>(
        'attendance',
        { date, limit: 100 },
      ),
      this.runGet<readonly Record<string, unknown>[]>('attendance/exceptions', {
        date,
        limit: 100,
      }),
      this.runGet<Record<string, unknown>>('system-config/attendance'),
    ]);
    if (!attRes.ok || !attRes.data) {
      return attRes as unknown as ManagerServiceResult<ManagerNightAttendanceOverview>;
    }
    if (!Array.isArray(attRes.data) && 'rows' in attRes.data) {
      return { ...attRes, data: attRes.data };
    }
    const exceptions = excRes.ok && Array.isArray(excRes.data) ? excRes.data : [];
    const cfg = cfgRes.ok && cfgRes.data ? cfgRes.data : null;
    return {
      ...attRes,
      data: mapAttendanceToManagerOverview(
        attRes.data as readonly Record<string, unknown>[],
        exceptions,
        date,
        cfg,
      ),
    };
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
    const res = await this.runGet<readonly Record<string, unknown>[]>(endpoint);
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<readonly ManagerRequestRecord[]>;
    }
    const mapped = mapManagerRequestListByType(type, res.data);
    for (const item of mapped) {
      if (item.pendingExtensionId) {
        this.pendingExtensionIds.set(item.id, item.pendingExtensionId);
      }
    }
    return {
      ...res,
      data: mapped.filter((r) => !isConfidentialComplaint(r)),
    };
  }

  // Contracts 04 & 06: PATCH /{leaves|visitors|vehicles}/:id/decision (profile corrections pending C09)
  async decideRequest(
    payload: StaffDecisionPayload,
    kind: 'leave' | 'visitor' | 'vehicle' | 'profile' = 'leave',
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (kind === 'profile') {
      if (this.isPreviewModeOnly()) {
        return this.previewBlocked<ManagerRequestRecord>();
      }
      return {
        ok: false,
        data: null,
        error: CONTRACT_09_PENDING_MESSAGE,
        isPreviewUnavailable: false,
      };
    }
    const resource = kind === 'leave' ? 'leaves' : kind === 'visitor' ? 'visitors' : 'vehicles';
    const res = await this.runPatch<
      Record<string, unknown>,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(`${resource}/${encodeURIComponent(payload.requestId)}/decision`, {
      decision: payload.decision === 'Approved' ? 'APPROVED' : 'REJECTED',
      remarks: payload.remarks?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return {
      ...res,
      data:
        kind === 'leave'
          ? mapLeaveDtoToManagerRecord(res.data)
          : kind === 'visitor'
            ? mapVisitorDtoToManagerRecord(res.data)
            : mapVehicleDtoToManagerRecord(res.data),
    };
  }

  // Contract 04: PATCH /api/v1/leaves/:id/cancellation-decision
  async decideLeaveCancellation(
    payload: LeaveCancellationDecisionPayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const res = await this.runPatch<
      Record<string, unknown>,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(`leaves/${encodeURIComponent(payload.requestId)}/cancellation-decision`, {
      decision: payload.approve ? 'APPROVED' : 'REJECTED',
      remarks: payload.remarks?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapLeaveDtoToManagerRecord(res.data) };
  }

  // Contract 04: PATCH /api/v1/leaves/:id/extensions/:extensionId/decision
  async decideLeaveExtension(
    payload: LeaveExtensionDecisionPayload,
    extensionId?: string,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const extId =
      extensionId || this.pendingExtensionIds.get(payload.requestId) || payload.requestId;
    const res = await this.runPatch<
      Record<string, unknown>,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(
      `leaves/${encodeURIComponent(payload.requestId)}/extensions/${encodeURIComponent(extId)}/decision`,
      {
        decision: payload.approve ? 'APPROVED' : 'REJECTED',
        remarks: payload.remarks?.trim() || undefined,
      },
    );
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    this.pendingExtensionIds.delete(payload.requestId);
    return { ...res, data: mapLeaveDtoToManagerRecord(res.data) };
  }

  // Contract 04: POST /api/v1/leaves/:id/return
  async recordActualReturn(
    payload: RecordActualReturnPayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const res = await this.runPost<
      Record<string, unknown>,
      { actualReturnAt: string; remarks?: string }
    >(`leaves/${encodeURIComponent(payload.requestId)}/return`, {
      actualReturnAt: toPktIsoTimestamp(payload.actualReturnDate, '14:00:00'),
      remarks: payload.note?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapLeaveDtoToManagerRecord(res.data) };
  }

  // Contract 06: PATCH /api/v1/maintenance/:id/assign
  async assignWork(payload: AssignWorkPayload): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const res = await this.runPatch<
      Record<string, unknown>,
      { assignedToName: string; remarks?: string }
    >(`maintenance/${encodeURIComponent(payload.requestId)}/assign`, {
      assignedToName: payload.assignee.trim(),
      remarks: payload.note?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapMaintenanceDtoToManagerRecord(res.data) };
  }

  // Contract 06 & 07: PATCH /maintenance/:id/status | PATCH /complaints/:id/status
  async setWorkInProgress(
    payload: UpdateWorkProgressPayload,
    kind: 'maintenance' | 'complaint' = 'maintenance',
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (kind === 'complaint') {
      const res = await this.runPatch<
        Record<string, unknown>,
        { status: 'UNDER_REVIEW'; resolutionRemarks?: string }
      >(`complaints/${encodeURIComponent(payload.requestId)}/status`, {
        status: 'UNDER_REVIEW',
        resolutionRemarks: payload.note?.trim() || undefined,
      });
      if (!res.ok || !res.data) {
        return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
      }
      return { ...res, data: mapComplaintDtoToManagerRecord(res.data) };
    }
    const res = await this.runPatch<
      Record<string, unknown>,
      { status: 'IN_PROGRESS'; completionRemarks?: string }
    >(`maintenance/${encodeURIComponent(payload.requestId)}/status`, {
      status: 'IN_PROGRESS',
      completionRemarks: payload.note?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapMaintenanceDtoToManagerRecord(res.data) };
  }

  // Contract 06 & 07: PATCH /maintenance/:id/status (COMPLETED) | PATCH /complaints/:id/status (RESOLVED)
  async resolveWork(
    payload: ResolveWorkPayload,
    kind: 'maintenance' | 'complaint' = 'maintenance',
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    if (kind === 'complaint') {
      const res = await this.runPatch<
        Record<string, unknown>,
        { status: 'RESOLVED'; resolutionRemarks: string }
      >(`complaints/${encodeURIComponent(payload.requestId)}/status`, {
        status: 'RESOLVED',
        resolutionRemarks: payload.resolution.trim(),
      });
      if (!res.ok || !res.data) {
        return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
      }
      return { ...res, data: mapComplaintDtoToManagerRecord(res.data) };
    }
    const res = await this.runPatch<
      Record<string, unknown>,
      { status: 'COMPLETED'; completionRemarks: string }
    >(`maintenance/${encodeURIComponent(payload.requestId)}/status`, {
      status: 'COMPLETED',
      completionRemarks: payload.resolution.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapMaintenanceDtoToManagerRecord(res.data) };
  }

  // Contract 08: PATCH /api/v1/semester-freezes/:id/manager-review
  // Finalized policy: Manager ONLY forwards to DD Hostels (never rejects; server removal pending Contract 09).
  async forwardSemesterFreeze(
    payload: ForwardFreezePayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const res = await this.runPatch<
      Record<string, unknown>,
      { action: 'FORWARD_TO_DD_HOSTELS'; remarks: string }
    >(`semester-freezes/${encodeURIComponent(payload.requestId)}/manager-review`, {
      action: 'FORWARD_TO_DD_HOSTELS',
      remarks: payload.remarks.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapFreezeDtoToManagerRecord(res.data) };
  }

  // Contract 08: PATCH /api/v1/clearance/:id/hostel-stage
  async approveManagerClearanceCheck(
    payload: ManagerClearanceCheckPayload,
  ): Promise<ManagerServiceResult<ManagerRequestRecord>> {
    const res = await this.runPatch<
      Record<string, unknown>,
      {
        decision: 'CLEARED';
        roomConditionOk: boolean;
        inventoryCheckedOk: boolean;
        keysAndCardReturned: boolean;
        remarks: string;
      }
    >(`clearance/${encodeURIComponent(payload.requestId)}/hostel-stage`, {
      decision: 'CLEARED',
      roomConditionOk: payload.roomInspected,
      inventoryCheckedOk: payload.vacatingConfirmed,
      keysAndCardReturned: payload.keysReturned,
      remarks: payload.note?.trim() || 'Room inspected and keys/card returned.',
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapClearanceDtoToManagerRecord(res.data) };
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
  async getMessBillingOverview(
    period?: string,
  ): Promise<ManagerServiceResult<ManagerMessBillingOverview>> {
    const res = await this.runGet<readonly Record<string, unknown>[] | ManagerMessBillingOverview>(
      'mess/invoices',
      period ? { billingMonth: period, limit: 100 } : { limit: 100 },
    );
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagerMessBillingOverview>;
    }
    if (!Array.isArray(res.data) && 'rows' in res.data) {
      return { ...res, data: res.data };
    }
    const rawList = res.data as readonly Record<string, unknown>[];
    const firstHostelName = (rawList[0]?.['hostel'] as Record<string, unknown> | undefined)?.[
      'name'
    ];
    if (typeof firstHostelName === 'string' && firstHostelName.trim()) {
      this.resolvedHostelNameSignal.set(firstHostelName.trim());
    } else if (!this.auth.currentUser()?.hostelName && !this.resolvedHostelNameSignal()) {
      const hostelsRes = await this.runGet<readonly Record<string, unknown>[]>('hostels');
      const assignedName = hostelsRes.ok ? hostelsRes.data?.[0]?.['name'] : null;
      if (typeof assignedName === 'string' && assignedName.trim()) {
        this.resolvedHostelNameSignal.set(assignedName.trim());
      }
    }
    return {
      ...res,
      data: mapMessInvoicesToManagerOverview(rawList, period),
    };
  }

  // -------------------------------------------------------------------------
  // Announcements (Contract 07 — Assigned hostel only; archive via PATCH isActive: false)
  // -------------------------------------------------------------------------

  // Contract 07: GET /api/v1/announcements
  async getAnnouncements(): Promise<ManagerServiceResult<readonly ManagedAnnouncement[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('announcements');
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<readonly ManagedAnnouncement[]>;
    }
    return {
      ...res,
      data: res.data.map((a) =>
        mapAnnouncementDtoToManaged(a, String(a['scope'] ?? '').toUpperCase() !== 'UNIVERSITY_WIDE'),
      ),
    };
  }

  // Contract 07: POST /api/v1/announcements | PATCH /api/v1/announcements/:id
  async saveAnnouncement(
    payload: SaveAnnouncementPayload,
  ): Promise<ManagerServiceResult<ManagedAnnouncement>> {
    const priority = payload.important ? ('IMPORTANT' as const) : ('NORMAL' as const);
    const expiresAt = payload.expiresAt ? toPktIsoTimestamp(payload.expiresAt, '23:59:59') : undefined;
    if (payload.id) {
      const res = await this.runPatch<
        Record<string, unknown>,
        { title: string; body: string; priority: 'IMPORTANT' | 'NORMAL'; expiresAt?: string }
      >(`announcements/${encodeURIComponent(payload.id)}`, {
        title: payload.title.trim(),
        body: payload.body.trim(),
        priority,
        expiresAt,
      });
      if (!res.ok || !res.data) {
        return res as unknown as ManagerServiceResult<ManagedAnnouncement>;
      }
      return { ...res, data: mapAnnouncementDtoToManaged(res.data, true) };
    }
    const res = await this.runPost<
      Record<string, unknown>,
      {
        title: string;
        body: string;
        scope: 'HOSTEL_SPECIFIC';
        hostelId?: string;
        priority: 'IMPORTANT' | 'NORMAL';
        expiresAt?: string;
      }
    >('announcements', {
      title: payload.title.trim(),
      body: payload.body.trim(),
      scope: 'HOSTEL_SPECIFIC',
      hostelId: payload.hostelId || this.getAssignedHostelId() || undefined,
      priority,
      expiresAt,
    });
    if (!res.ok || !res.data) {
      return res as unknown as ManagerServiceResult<ManagedAnnouncement>;
    }
    return { ...res, data: mapAnnouncementDtoToManaged(res.data, true) };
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
      data: mapManagerReportsDto({
        hostelName: this.hostelScopeLabel(),
        occupancy: occ.ok ? occ.data : null,
        attendance: att.ok ? att.data : null,
        messBilling: mess.ok ? mess.data : null,
        maintenance: maint.ok ? maint.data : null,
      }),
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
