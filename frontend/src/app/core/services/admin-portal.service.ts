import { Injectable, inject } from '@angular/core';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import {
  formatPkrDecimal,
  mapAllocationsToMonitoringOverview,
  mapAnnouncementDtoToManaged,
  mapAttendanceToAdminOverview,
  mapAuditLogDtoToEntry,
  mapFullSystemConfigToOverview,
  mapGeofenceDtoToSummary,
  mapHostelSummaryToAdminRecord,
  mapMessInvoicesToAdminOverview,
  mapStaffDtoToAdminRecord,
  mapStudentDtoToAdminRecord,
  mapSystemConfigDtoToOverview,
  toContractPaymentChannel,
  toPktIsoTimestamp,
} from '../mappers/contract-mappers';
import {
  mapAdminDashboardDto,
  mapAdminReportDto,
  mapClearanceDtoToAdminRow,
  mapComplaintOrMaintToAdminRow,
  mapFreezeDtoToManagerRecord,
  mapLeaveDtoToAdminRow,
  mapProfileCorrectionDtoToManagerRecord,
} from '../mappers/portal-response-mappers';
import {
  AdminAllocationMonitoringOverview,
  AdminAttendanceMonitoringOverview,
  AdminAuditLogEntry,
  AdminClearanceRow,
  AdminComplaintRow,
  AdminDashboardOverview,
  AdminHostelRecord,
  AdminLeaveMonitoringRow,
  AdminMessBillingOverview,
  AdminReportKind,
  AdminReportResponse,
  AdminStaffRecord,
  AdminStudentRecord,
  AdminSystemConfigOverview,
  AssignStudentHostelPayload,
  BulkImportStudentsPayload,
  ChangeStaffStatusPayload,
  ChangeStudentStatusPayload,
  ConfidentialInvestigationNotePayload,
  RecordAccountsPaymentDecisionPayload,
  RecordClearanceDeptDecisionPayload,
  RecordFreezeDecisionPayload,
  SaveAdminStudentPayload,
  SaveGeofencePayload,
  SaveHostelPayload,
  SaveStaffPayload,
  TransferStudentHostelPayload,
  UpdateBillingSchedulePayload,
  UpdateMessRatePayload,
  isConfidentialAuditEntry,
  isConfidentialComplaint,
} from '../models/admin.models';
import { ApiErrorResponse } from '../models/api.models';
import {
  ManagedAnnouncement,
  ManagerRequestRecord,
  SaveAnnouncementPayload,
  StaffDecisionPayload,
} from '../models/manager.models';
import { ApiClientService } from './api-client.service';
import { DevPreviewService } from './dev-preview.service';

export interface AdminServiceResult<T> {
  readonly ok: boolean;
  readonly data: T | null;
  readonly error: string | null;
  readonly isPreviewUnavailable: boolean;
}

const PREVIEW_UNAVAILABLE_MESSAGE =
  'Backend operations are unavailable in Development Preview mode.';

const REPORT_PATHS: Record<AdminReportKind, string> = {
  occupancy: 'reports/occupancy',
  attendance: 'reports/attendance',
  finance: 'reports/mess-billing',
  maintenance: 'reports/maintenance',
  students: 'reports/students',
  leave: 'reports/leave',
  complaints: 'reports/complaints',
  clearance: 'reports/clearance',
};

/**
 * Centralized API-ready service for all System Admin Portal operations aligned to Contracts 02–09.
 *
 * Security & contract guarantees:
 * - Backend authorization is mandatory and authoritative on every endpoint.
 * - Defensively strips confidential complaints & confidential audit entries whenever
 *   `!AuthService.hasConfidentialAccess()`, and blocks self-granting confidential permissions.
 * - In Development Preview mode, all methods return `{ ok: false, isPreviewUnavailable: true }`
 *   with zero HTTP requests fired.
 */
@Injectable({ providedIn: 'root' })
export class AdminPortalService {
  private readonly api = inject(ApiClientService);
  private readonly devPreview = inject(DevPreviewService);
  private readonly auth = inject(AuthService);

  isPreviewModeOnly(): boolean {
    return this.devPreview.isActive() && !this.auth.isAuthenticated();
  }

  // -------------------------------------------------------------------------
  // Dashboard (Contract 08)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/dashboard/admin
  async getDashboardOverview(
    period?: string,
  ): Promise<AdminServiceResult<AdminDashboardOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<AdminDashboardOverview>();
    }
    const [dashRes, hostelsRes, annRes] = await Promise.all([
      this.runGet<Record<string, unknown>>(
        'dashboard/admin',
        period ? { period } : undefined,
      ),
      this.runGet<readonly Record<string, unknown>[]>('hostels'),
      this.runGet<readonly Record<string, unknown>[]>('announcements', { limit: 5 }),
    ]);
    if (!dashRes.ok || !dashRes.data) {
      return dashRes as unknown as AdminServiceResult<AdminDashboardOverview>;
    }
    const hostelsRaw = hostelsRes.ok && Array.isArray(hostelsRes.data) ? hostelsRes.data : [];
    const annRaw = annRes.ok && Array.isArray(annRes.data) ? annRes.data : [];
    const mapped = mapAdminDashboardDto(dashRes.data, hostelsRaw, annRaw);
    if (!this.auth.hasConfidentialAccess()) {
      return {
        ...dashRes,
        data: {
          ...mapped,
          recentAuditEntries: (mapped.recentAuditEntries ?? []).filter(
            (e) => !isConfidentialAuditEntry(e),
          ),
        },
      };
    }
    return { ...dashRes, data: mapped };
  }

  // -------------------------------------------------------------------------
  // Hostel Management & Geofences (Contract 02 & Contract 03)
  // -------------------------------------------------------------------------

  // Contract 02: GET /api/v1/hostels (+ Contract 03 geofence summary)
  async getHostels(): Promise<AdminServiceResult<readonly AdminHostelRecord[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('hostels');
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminHostelRecord[]>;
    }
    const mapped = res.data.map(mapHostelSummaryToAdminRecord);
    const enriched = await Promise.all(
      mapped.map(async (hostel) => {
        const geoRes = await this.runGet<Record<string, unknown>>(
          `hostels/${encodeURIComponent(hostel.id)}/geofence`,
        );
        if (geoRes.ok && geoRes.data) {
          return { ...hostel, geofence: mapGeofenceDtoToSummary(geoRes.data) };
        }
        return hostel;
      }),
    );
    return { ...res, data: enriched };
  }

  // Contract 02: POST /api/v1/hostels | PATCH /api/v1/hostels/:hostelId
  async saveHostel(payload: SaveHostelPayload): Promise<AdminServiceResult<AdminHostelRecord>> {
    const dto = {
      name: payload.name.trim(),
      code: payload.code.trim().toUpperCase(),
      genderType: (payload.gender === 'Girls' ? 'FEMALE' : 'MALE') as 'MALE' | 'FEMALE',
    };
    const res = payload.id
      ? await this.runPatch<Record<string, unknown>, typeof dto>(
          `hostels/${encodeURIComponent(payload.id)}`,
          dto,
        )
      : await this.runPost<Record<string, unknown>, typeof dto>('hostels', dto);
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminHostelRecord>;
    }
    return { ...res, data: mapHostelSummaryToAdminRecord(res.data) };
  }

  // Contract 03: PUT /api/v1/hostels/:hostelId/geofence (GeoJSON Polygon — Decision P2)
  saveGeofence(payload: SaveGeofencePayload): Promise<AdminServiceResult<AdminHostelRecord>> {
    return this.runPut<
      AdminHostelRecord,
      { boundary: SaveGeofencePayload['boundary']; isActive: boolean; reason: string }
    >(`hostels/${encodeURIComponent(payload.hostelId)}/geofence`, {
      boundary: payload.boundary,
      isActive: payload.isActive,
      reason: payload.reason.trim(),
    });
  }

  // Contract 02: PATCH /api/v1/rooms/:roomId
  toggleRoomOutOfService(
    _hostelId: string,
    roomId: string,
    outOfService: boolean,
  ): Promise<AdminServiceResult<AdminHostelRecord>> {
    return this.runPatch<AdminHostelRecord, { status: 'MAINTENANCE' | 'AVAILABLE' }>(
      `rooms/${encodeURIComponent(roomId)}`,
      { status: outOfService ? 'MAINTENANCE' : 'AVAILABLE' },
    );
  }

  // Contract 02: PATCH /api/v1/hostels/:hostelId
  async setHostelActive(
    hostelId: string,
    active: boolean,
  ): Promise<AdminServiceResult<AdminHostelRecord>> {
    const res = await this.runPatch<Record<string, unknown>, { isActive: boolean }>(
      `hostels/${encodeURIComponent(hostelId)}`,
      { isActive: active },
    );
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminHostelRecord>;
    }
    return { ...res, data: mapHostelSummaryToAdminRecord(res.data) };
  }

  // -------------------------------------------------------------------------
  // Student Management, Bulk CSV Import & Sensitive Profile Corrections (Contracts 02 & 09)
  // -------------------------------------------------------------------------

  // Contract 09: GET /api/v1/students
  async getStudents(params?: {
    search?: string;
    hostelId?: string;
    residencyStatus?: string;
    gender?: 'MALE' | 'FEMALE';
  }): Promise<AdminServiceResult<readonly AdminStudentRecord[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('students', {
      limit: 100,
      search: params?.search || undefined,
      hostelId: params?.hostelId || undefined,
      residencyStatus: params?.residencyStatus || undefined,
      gender: params?.gender || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminStudentRecord[]>;
    }
    return { ...res, data: res.data.map(mapStudentDtoToAdminRecord) };
  }

  // Contract 09: POST /api/v1/students | PATCH /api/v1/students/:id (never send cmsId on PATCH)
  async saveStudent(
    payload: SaveAdminStudentPayload,
  ): Promise<AdminServiceResult<AdminStudentRecord & { readonly temporaryPassword?: string }>> {
    const gender = (payload.gender === 'F' ? 'FEMALE' : 'MALE') as 'MALE' | 'FEMALE';
    if (payload.id) {
      const updateDto = {
        fullName: payload.fullName.trim(),
        gender,
        degree: payload.program.trim(),
        semester: Number(payload.semester),
      };
      const res = await this.runPatch<Record<string, unknown>, typeof updateDto>(
        `students/${encodeURIComponent(payload.id)}`,
        updateDto,
      );
      if (!res.ok || !res.data) {
        return res as unknown as AdminServiceResult<AdminStudentRecord>;
      }
      return { ...res, data: mapStudentDtoToAdminRecord(res.data) };
    }

    const createDto = {
      cmsId: payload.cmsId.trim(),
      fullName: payload.fullName.trim(),
      gender,
      degree: payload.program.trim(),
      semester: Number(payload.semester),
    };
    const res = await this.runPost<Record<string, unknown>, typeof createDto>('students', createDto);
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminStudentRecord>;
    }
    const tempPwd =
      typeof res.data['temporaryPassword'] === 'string'
        ? res.data['temporaryPassword']
        : undefined;
    return {
      ...res,
      data: {
        ...mapStudentDtoToAdminRecord(res.data),
        ...(tempPwd ? { temporaryPassword: tempPwd } : {}),
      },
    };
  }

  // Contract 09: POST /api/v1/students/bulk-import
  async bulkImportStudents(
    payload: BulkImportStudentsPayload,
  ): Promise<AdminServiceResult<{ importedCount: number }>> {
    const dto = {
      rows: payload.rows.map((r) => ({
        cmsId: r.cmsId.trim(),
        fullName: r.fullName.trim(),
        gender: r.gender,
        degree: r.program.trim(),
        semester: Number(r.semester),
        hostelCode: r.hostelCode?.trim() ? r.hostelCode.trim().toUpperCase() : undefined,
      })),
    };
    return this.runPost<{ importedCount: number }, typeof dto>('students/bulk-import', dto);
  }

  // Contract 02: POST /api/v1/hostels/:hostelId/assign-student
  assignStudentHostel(
    payload: AssignStudentHostelPayload,
  ): Promise<AdminServiceResult<AdminStudentRecord>> {
    return this.runPost<AdminStudentRecord, { studentId: string }>(
      `hostels/${encodeURIComponent(payload.hostelId)}/assign-student`,
      { studentId: payload.studentId },
    );
  }

  // Contract 02: POST /api/v1/hostels/:hostelId/assign-student (auto-releases prior allocation on transfer)
  transferStudentHostel(
    payload: TransferStudentHostelPayload,
  ): Promise<AdminServiceResult<AdminStudentRecord>> {
    return this.runPost<AdminStudentRecord, { studentId: string; reason: string }>(
      `hostels/${encodeURIComponent(payload.newHostelId)}/assign-student`,
      { studentId: payload.studentId, reason: payload.reason.trim() },
    );
  }

  // Contract 09: PATCH /api/v1/students/:id/status
  async changeStudentStatus(
    payload: ChangeStudentStatusPayload,
  ): Promise<AdminServiceResult<AdminStudentRecord>> {
    const raw = String(payload.status).toUpperCase();
    const status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' =
      raw === 'SUSPENDED' ? 'SUSPENDED' : raw === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await this.runPatch<
      Record<string, unknown>,
      { status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED'; reason?: string }
    >(`students/${encodeURIComponent(payload.studentId)}/status`, {
      status,
      reason: payload.reason?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminStudentRecord>;
    }
    return { ...res, data: mapStudentDtoToAdminRecord(res.data) };
  }

  // Contract 09: GET /api/v1/profile-corrections?fieldCategory=SENSITIVE
  async getSensitiveProfileCorrections(): Promise<
    AdminServiceResult<readonly ManagerRequestRecord[]>
  > {
    const res = await this.runGet<readonly Record<string, unknown>[]>('profile-corrections', {
      fieldCategory: 'SENSITIVE',
      limit: 100,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly ManagerRequestRecord[]>;
    }
    return { ...res, data: res.data.map(mapProfileCorrectionDtoToManagerRecord) };
  }

  // Contract 09: PATCH /api/v1/profile-corrections/:id/decision
  async decideSensitiveCorrection(
    payload: StaffDecisionPayload,
  ): Promise<AdminServiceResult<ManagerRequestRecord>> {
    const res = await this.runPatch<
      Record<string, unknown>,
      { decision: 'APPROVED' | 'REJECTED'; remarks?: string }
    >(`profile-corrections/${encodeURIComponent(payload.requestId)}/decision`, {
      decision: payload.decision === 'Approved' ? 'APPROVED' : 'REJECTED',
      remarks: payload.remarks?.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapProfileCorrectionDtoToManagerRecord(res.data) };
  }

  // -------------------------------------------------------------------------
  // Staff & User Management (Contract 09)
  // -------------------------------------------------------------------------

  // Contract 09: GET /api/v1/users/staff?role=HOSTEL_MANAGER
  async getStaffAccounts(): Promise<AdminServiceResult<readonly AdminStaffRecord[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('users/staff', {
      role: 'HOSTEL_MANAGER',
      limit: 100,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminStaffRecord[]>;
    }
    return { ...res, data: res.data.map(mapStaffDtoToAdminRecord) };
  }

  // Contract 09: POST /api/v1/users/staff | PATCH /api/v1/users/staff/:id
  async saveStaffAccount(
    payload: SaveStaffPayload,
  ): Promise<AdminServiceResult<AdminStaffRecord & { readonly temporaryPassword?: string }>> {
    const staffTitle = payload.role === 'caretaker' ? 'CARETAKER' : 'MANAGER';
    if (payload.id) {
      const updateDto = {
        fullName: payload.fullName.trim(),
        staffTitle,
        assignedHostelId: payload.assignedHostelId,
      };
      const res = await this.runPatch<Record<string, unknown>, typeof updateDto>(
        `users/staff/${encodeURIComponent(payload.id)}`,
        updateDto,
      );
      if (!res.ok || !res.data) {
        return res as unknown as AdminServiceResult<AdminStaffRecord>;
      }
      return { ...res, data: mapStaffDtoToAdminRecord(res.data) };
    }

    const createDto = {
      identifier: payload.username.trim().toLowerCase(),
      fullName: payload.fullName.trim(),
      role: 'HOSTEL_MANAGER' as const,
      staffTitle,
      assignedHostelId: payload.assignedHostelId,
    };
    const res = await this.runPost<Record<string, unknown>, typeof createDto>(
      'users/staff',
      createDto,
    );
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminStaffRecord>;
    }
    const staffRaw = (res.data['staff'] as Record<string, unknown> | undefined) ?? res.data;
    const tempPwd =
      typeof res.data['temporaryPassword'] === 'string'
        ? res.data['temporaryPassword']
        : undefined;
    return {
      ...res,
      data: {
        ...mapStaffDtoToAdminRecord(staffRaw),
        ...(tempPwd ? { temporaryPassword: tempPwd } : {}),
      },
    };
  }

  // Contract 09: PATCH /api/v1/users/staff/:id/status
  async changeStaffStatus(
    payload: ChangeStaffStatusPayload,
  ): Promise<AdminServiceResult<AdminStaffRecord>> {
    if (this.auth.currentUser()?.id === payload.staffId) {
      return {
        ok: false,
        data: null,
        error: 'You cannot change your own account status.',
        isPreviewUnavailable: false,
      };
    }
    const res = await this.runPatch<
      Record<string, unknown>,
      { status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' }
    >(`users/staff/${encodeURIComponent(payload.staffId)}/status`, {
      status: payload.status.toUpperCase() as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED',
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminStaffRecord>;
    }
    return { ...res, data: mapStaffDtoToAdminRecord(res.data) };
  }

  // Contract 09: POST /api/v1/users/staff/:id/reset-password
  requestStaffPasswordReset(
    staffId: string,
  ): Promise<AdminServiceResult<{ temporaryPassword?: string } | null>> {
    return this.runPost<{ temporaryPassword?: string } | null, Record<string, never>>(
      `users/staff/${encodeURIComponent(staffId)}/reset-password`,
      {},
    );
  }

  // -------------------------------------------------------------------------
  // Read-Only Monitoring (Contracts 02, 03, 04)
  // -------------------------------------------------------------------------

  // Contract 03: GET /api/v1/attendance?date=YYYY-MM-DD
  async getAttendanceMonitoring(
    date: string,
  ): Promise<AdminServiceResult<AdminAttendanceMonitoringOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<AdminAttendanceMonitoringOverview>();
    }
    const [attRes, excRes, cfgRes] = await Promise.all([
      this.runGet<readonly Record<string, unknown>[] | AdminAttendanceMonitoringOverview>(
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
      return attRes as unknown as AdminServiceResult<AdminAttendanceMonitoringOverview>;
    }
    if (!Array.isArray(attRes.data) && 'byHostel' in attRes.data) {
      return { ...attRes, data: attRes.data };
    }
    const exceptions = excRes.ok && Array.isArray(excRes.data) ? excRes.data : [];
    const cfg = cfgRes.ok && cfgRes.data ? cfgRes.data : null;
    return {
      ...attRes,
      data: mapAttendanceToAdminOverview(
        attRes.data as readonly Record<string, unknown>[],
        exceptions,
        date,
        cfg,
      ),
    };
  }

  // Contract 02: GET /api/v1/allocations
  async getAllocationMonitoring(): Promise<AdminServiceResult<AdminAllocationMonitoringOverview>> {
    const res = await this.runGet<
      readonly Record<string, unknown>[] | AdminAllocationMonitoringOverview
    >('allocations', { limit: 100 });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminAllocationMonitoringOverview>;
    }
    if (!Array.isArray(res.data) && 'currentAllocations' in res.data) {
      return { ...res, data: res.data };
    }
    return {
      ...res,
      data: mapAllocationsToMonitoringOverview(res.data as readonly Record<string, unknown>[]),
    };
  }

  // Contract 04: GET /api/v1/leaves
  async getLeaveMonitoring(): Promise<AdminServiceResult<readonly AdminLeaveMonitoringRow[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('leaves', { limit: 100 });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminLeaveMonitoringRow[]>;
    }
    return { ...res, data: res.data.map(mapLeaveDtoToAdminRow) };
  }

  // -------------------------------------------------------------------------
  // Mess & Billing Management (Contract 05 — Accounts Proxy + Rates & Config)
  // -------------------------------------------------------------------------

  // Contract 05: GET /api/v1/mess/invoices + GET /api/v1/mess/config
  async getMessBillingManagement(
    period?: string,
  ): Promise<AdminServiceResult<AdminMessBillingOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<AdminMessBillingOverview>();
    }
    const [invRes, cfgRes] = await Promise.all([
      this.runGet<readonly Record<string, unknown>[] | AdminMessBillingOverview>(
        'mess/invoices',
        period ? { billingMonth: period, limit: 100 } : { limit: 100 },
      ),
      this.runGet<Record<string, unknown>>('mess/config'),
    ]);
    if (invRes.isPreviewUnavailable || cfgRes.isPreviewUnavailable) {
      return this.previewBlocked<AdminMessBillingOverview>();
    }
    if (!invRes.ok || !invRes.data) {
      return invRes as unknown as AdminServiceResult<AdminMessBillingOverview>;
    }
    if (!Array.isArray(invRes.data) && 'rules' in invRes.data) {
      return { ...invRes, data: invRes.data };
    }
    const cfg = cfgRes.ok && cfgRes.data ? cfgRes.data : null;
    return {
      ...invRes,
      data: mapMessInvoicesToAdminOverview(
        invRes.data as readonly Record<string, unknown>[],
        cfg,
        period,
      ),
    };
  }

  // Contract 05: POST /api/v1/mess/invoices/:id/verify-payment (Accounts Department proxy)
  recordAccountsPaymentDecision(
    payload: RecordAccountsPaymentDecisionPayload,
  ): Promise<AdminServiceResult<null>> {
    return this.runPost<
      null,
      {
        authorizedByName: string;
        paymentChannel: 'ASKARI_BANK' | 'ONE_BILL' | 'OTHER_BANK';
        bankTransactionRef: string;
        amountVerified: string;
        paidAt: string;
        remarks?: string;
      }
    >(`mess/invoices/${encodeURIComponent(payload.invoiceId)}/verify-payment`, {
      authorizedByName: payload.decisionMakerName.trim(),
      paymentChannel: toContractPaymentChannel(payload.paymentChannel),
      bankTransactionRef: (payload.bankTransactionRef || payload.departmentReference || 'VERIFIED').trim(),
      amountVerified: formatPkrDecimal(payload.amountVerified ?? '0.00'),
      paidAt: toPktIsoTimestamp(payload.paidAt || payload.decisionDate, '12:00:00'),
      remarks: payload.remarks.trim() || undefined,
    });
  }

  // Contract 05: PATCH /api/v1/mess/config (monthlyRatePkr as fixed 2-decimal PKR string)
  updateMessRate(payload: UpdateMessRatePayload): Promise<AdminServiceResult<null>> {
    return this.runPatch<
      null,
      { monthlyRatePkr: string; referenceDaysPerMonth: number; reason: string }
    >('mess/config', {
      monthlyRatePkr: formatPkrDecimal(payload.monthlyAmountPkr),
      referenceDaysPerMonth: payload.daysCovered,
      reason: 'Updated monthly mess rate via Admin portal',
    });
  }

  // Contract 05: PATCH /api/v1/mess/config
  updateBillingSchedule(payload: UpdateBillingSchedulePayload): Promise<AdminServiceResult<null>> {
    return this.runPatch<null, { defaultDueDayOfMonth: number; reason: string }>('mess/config', {
      defaultDueDayOfMonth: payload.invoiceDueDay,
      reason: 'Updated invoice due day via Admin portal',
    });
  }

  // Contract 05: POST /api/v1/mess/invoices/generate
  generateMonthlyInvoices(billingMonth: string, hostelId?: string): Promise<AdminServiceResult<unknown>> {
    return this.runPost<unknown, { billingMonth: string; hostelId?: string }>(
      'mess/invoices/generate',
      { billingMonth, hostelId: hostelId || undefined },
    );
  }

  // Contract 05: POST /api/v1/mess/invoices/:id/adjustments
  createInvoiceAdjustment(
    invoiceId: string,
    amountDeltaPkr: number | string,
    reason: string,
  ): Promise<AdminServiceResult<unknown>> {
    return this.runPost<unknown, { amountDelta: string; reason: string }>(
      `mess/invoices/${encodeURIComponent(invoiceId)}/adjustments`,
      { amountDelta: formatPkrDecimal(amountDeltaPkr), reason: reason.trim() },
    );
  }

  // -------------------------------------------------------------------------
  // Complaints & Maintenance Monitoring (Contracts 06 & 07)
  // -------------------------------------------------------------------------

  // Contracts 06 & 07: GET /api/v1/complaints | GET /api/v1/maintenance
  async getComplaintsAndMaintenance(
    tab: 'ordinary' | 'maintenance' | 'confidential',
  ): Promise<AdminServiceResult<readonly AdminComplaintRow[]>> {
    if (tab === 'confidential' && !this.auth.hasConfidentialAccess()) {
      return {
        ok: false,
        data: null,
        error: 'Confidential complaints are restricted to authorized System Admin accounts.',
        isPreviewUnavailable: false,
      };
    }

    if (tab === 'maintenance') {
      const res = await this.runGet<readonly Record<string, unknown>[]>('maintenance');
      if (!res.ok || !res.data) {
        return res as unknown as AdminServiceResult<readonly AdminComplaintRow[]>;
      }
      return {
        ...res,
        data: res.data.map((r) => mapComplaintOrMaintToAdminRow(r, true)),
      };
    }

    const res = await this.runGet<readonly Record<string, unknown>[]>(
      'complaints',
      tab === 'confidential' ? { category: 'ADMIN_GRIEVANCE' } : undefined,
    );
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminComplaintRow[]>;
    }
    const mapped = res.data.map((r) => mapComplaintOrMaintToAdminRow(r, false));
    if (tab === 'ordinary' || !this.auth.hasConfidentialAccess()) {
      return {
        ...res,
        data: mapped.filter((r) => !isConfidentialComplaint(r)),
      };
    }
    return { ...res, data: mapped };
  }

  // Contract 07: PATCH /api/v1/complaints/:id/status (`UNDER_REVIEW`)
  async addConfidentialInvestigationNote(
    payload: ConfidentialInvestigationNotePayload,
  ): Promise<AdminServiceResult<AdminComplaintRow>> {
    if (!this.auth.hasConfidentialAccess()) {
      return {
        ok: false,
        data: null,
        error: 'Unauthorized to access confidential complaints.',
        isPreviewUnavailable: false,
      };
    }
    const res = await this.runPatch<
      Record<string, unknown>,
      { status: 'UNDER_REVIEW'; resolutionRemarks: string }
    >(`complaints/${encodeURIComponent(payload.requestId)}/status`, {
      status: 'UNDER_REVIEW',
      resolutionRemarks: payload.note.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminComplaintRow>;
    }
    return { ...res, data: mapComplaintOrMaintToAdminRow(res.data, false) };
  }

  // Contract 07: PATCH /api/v1/complaints/:id/status (`RESOLVED`)
  async resolveConfidentialComplaint(
    requestId: string,
    resolution: string,
  ): Promise<AdminServiceResult<AdminComplaintRow>> {
    if (!this.auth.hasConfidentialAccess()) {
      return {
        ok: false,
        data: null,
        error: 'Unauthorized to resolve confidential complaints.',
        isPreviewUnavailable: false,
      };
    }
    const res = await this.runPatch<
      Record<string, unknown>,
      { status: 'RESOLVED'; resolutionRemarks: string }
    >(`complaints/${encodeURIComponent(requestId)}/status`, {
      status: 'RESOLVED',
      resolutionRemarks: resolution.trim(),
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminComplaintRow>;
    }
    return { ...res, data: mapComplaintOrMaintToAdminRow(res.data, false) };
  }

  // -------------------------------------------------------------------------
  // Semester Freeze Decisions (Contract 08 — DD Hostels Proxy)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/semester-freezes
  async getSemesterFreezeApplications(): Promise<AdminServiceResult<readonly ManagerRequestRecord[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('semester-freezes');
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly ManagerRequestRecord[]>;
    }
    return { ...res, data: res.data.map(mapFreezeDtoToManagerRecord) };
  }

  // Contract 08: PATCH /api/v1/semester-freezes/:id/final-decision
  async recordFreezeDecision(
    payload: RecordFreezeDecisionPayload,
  ): Promise<AdminServiceResult<ManagerRequestRecord>> {
    const res = await this.runPatch<
      Record<string, unknown>,
      { decision: 'APPROVED' | 'REJECTED'; authorizedByName: string; remarks?: string }
    >(`semester-freezes/${encodeURIComponent(payload.requestId)}/final-decision`, {
      decision: payload.decision === 'Approved' ? 'APPROVED' : 'REJECTED',
      authorizedByName: payload.decisionMakerName.trim(),
      remarks: payload.remarks.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<ManagerRequestRecord>;
    }
    return { ...res, data: mapFreezeDtoToManagerRecord(res.data) };
  }

  // -------------------------------------------------------------------------
  // Hostel Clearance Monitoring (Contract 08 — Mess & Accounts Proxy Decisions)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/clearance
  async getClearanceMonitoring(): Promise<AdminServiceResult<readonly AdminClearanceRow[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('clearance');
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminClearanceRow[]>;
    }
    return { ...res, data: res.data.map(mapClearanceDtoToAdminRow) };
  }

  // Contract 08: PATCH /api/v1/clearance/:id/mess-stage | PATCH /api/v1/clearance/:id/fee-stage
  async recordClearanceDepartmentDecision(
    payload: RecordClearanceDeptDecisionPayload,
  ): Promise<AdminServiceResult<AdminClearanceRow>> {
    const stageSegment = payload.department === 'mess' ? 'mess-stage' : 'fee-stage';
    const res = await this.runPatch<
      Record<string, unknown>,
      { decision: 'CLEARED' | 'HOLD'; authorizedByName: string; remarks?: string }
    >(`clearance/${encodeURIComponent(payload.requestId)}/${stageSegment}`, {
      decision: payload.cleared ? 'CLEARED' : 'HOLD',
      authorizedByName: payload.decisionMakerName.trim(),
      remarks: payload.remarks.trim() || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminClearanceRow>;
    }
    return { ...res, data: mapClearanceDtoToAdminRow(res.data) };
  }

  // -------------------------------------------------------------------------
  // Reports, Announcements, System Configuration & Audit Logs (Contracts 02, 03, 07, 08)
  // -------------------------------------------------------------------------

  // Contracts 08 & 09: GET /api/v1/reports/{occupancy,attendance,mess-billing,maintenance,students,leave,complaints,clearance}
  async getReport(
    kind: AdminReportKind,
    hostelId?: string,
  ): Promise<AdminServiceResult<AdminReportResponse>> {
    const endpoint = REPORT_PATHS[kind];
    const res = await this.runGet<Record<string, unknown>>(endpoint, {
      hostelId: hostelId || undefined,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminReportResponse>;
    }
    return { ...res, data: mapAdminReportDto(kind, res.data) };
  }

  // Contract 07: GET /api/v1/announcements
  async getAnnouncements(): Promise<AdminServiceResult<readonly ManagedAnnouncement[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('announcements');
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly ManagedAnnouncement[]>;
    }
    return {
      ...res,
      data: res.data.map((a) => mapAnnouncementDtoToManaged(a, true)),
    };
  }

  // Contract 07: POST /api/v1/announcements | PATCH /api/v1/announcements/:id
  async saveAnnouncement(
    payload: SaveAnnouncementPayload,
  ): Promise<AdminServiceResult<ManagedAnnouncement>> {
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
        return res as unknown as AdminServiceResult<ManagedAnnouncement>;
      }
      return { ...res, data: mapAnnouncementDtoToManaged(res.data, true) };
    }
    const scope = payload.scope === 'university' ? 'UNIVERSITY_WIDE' : 'HOSTEL_SPECIFIC';
    const res = await this.runPost<
      Record<string, unknown>,
      {
        title: string;
        body: string;
        scope: 'UNIVERSITY_WIDE' | 'HOSTEL_SPECIFIC';
        hostelId?: string;
        priority: 'IMPORTANT' | 'NORMAL';
        expiresAt?: string;
      }
    >('announcements', {
      title: payload.title.trim(),
      body: payload.body.trim(),
      scope,
      hostelId: scope === 'HOSTEL_SPECIFIC' ? payload.hostelId || undefined : undefined,
      priority,
      expiresAt,
    });
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<ManagedAnnouncement>;
    }
    return { ...res, data: mapAnnouncementDtoToManaged(res.data, true) };
  }

  // Contract 07: PATCH /api/v1/announcements/:id { isActive: false } (no DELETE endpoint)
  deleteAnnouncement(id: string): Promise<AdminServiceResult<null>> {
    return this.runPatch<null, { isActive: false }>(
      `announcements/${encodeURIComponent(id)}`,
      { isActive: false },
    );
  }

  // Contracts 03, 05 & 09: System Config + Admin Confidential Permissions
  async getSystemConfig(): Promise<AdminServiceResult<AdminSystemConfigOverview>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<AdminSystemConfigOverview>();
    }
    const [attRes, sessRes, notifRes, adminsRes, hostelsRes, messRes] = await Promise.all([
      this.runGet<Record<string, unknown>>('system-config/attendance'),
      this.runGet<Record<string, unknown>>('system-config/academic-session'),
      this.runGet<Record<string, unknown>>('system-config/notifications'),
      this.runGet<readonly Record<string, unknown>[]>('users/staff', {
        role: 'SYSTEM_ADMIN',
        limit: 100,
      }),
      this.runGet<readonly Record<string, unknown>[]>('hostels'),
      this.runGet<Record<string, unknown>>('mess/config'),
    ]);
    if (!attRes.ok || !attRes.data) {
      return attRes as unknown as AdminServiceResult<AdminSystemConfigOverview>;
    }
    return {
      ...attRes,
      data: mapFullSystemConfigToOverview({
        attendance: attRes.data,
        session: sessRes.ok ? sessRes.data : null,
        notifications: notifRes.ok ? notifRes.data : null,
        adminStaff: adminsRes.ok && Array.isArray(adminsRes.data) ? adminsRes.data : [],
        hostelsCount: hostelsRes.ok && Array.isArray(hostelsRes.data) ? hostelsRes.data.length : 0,
        messConfig: messRes.ok ? messRes.data : null,
      }),
    };
  }

  // Contracts 03 & 09: PATCH /api/v1/system-config/{attendance,academic-session,notifications}
  async updateSystemConfigSection(
    section: 'attendance' | 'session' | 'notifications',
    values: Record<string, unknown>,
  ): Promise<AdminServiceResult<AdminSystemConfigOverview>> {
    let patchRes: AdminServiceResult<Record<string, unknown>>;
    if (section === 'attendance') {
      patchRes = await this.runPatch<Record<string, unknown>, Record<string, unknown>>(
        'system-config/attendance',
        {
          windowStartTime: values['sessionStartPkt'],
          windowEndTime: values['sessionEndPkt'],
          timezone: 'Asia/Karachi',
          gpsAccuracyThresholdMeters: values['gpsAccuracyThresholdMeters'],
          maxGpsAttempts: values['maxGpsAttemptsPerSubmission'],
          reason: 'Updated attendance policy via Admin System Configuration',
        },
      );
    } else if (section === 'session') {
      patchRes = await this.runPatch<Record<string, unknown>, Record<string, unknown>>(
        'system-config/academic-session',
        {
          sessionName: String(values['name'] ?? '').trim(),
          startDate: String(values['startDate'] ?? ''),
          endDate: String(values['endDate'] ?? ''),
          delayedClearanceDays: Number(values['delayedClearanceDays'] ?? 7),
          reason: 'Updated academic session via Admin System Configuration',
        },
      );
    } else {
      patchRes = await this.runPatch<Record<string, unknown>, Record<string, unknown>>(
        'system-config/notifications',
        {
          inAppEnabled: Boolean(values['inAppEnabled']),
          emailEnabled: Boolean(values['emailEnabled']),
          smsEnabled: Boolean(values['smsEnabled']),
          reason: 'Updated notification channels via Admin System Configuration',
        },
      );
    }

    if (!patchRes.ok) {
      return patchRes as unknown as AdminServiceResult<AdminSystemConfigOverview>;
    }
    const refreshed = await this.getSystemConfig();
    if (refreshed.ok) {
      return refreshed;
    }
    return { ...patchRes, data: mapSystemConfigDtoToOverview(patchRes.data ?? {}) };
  }

  // Contract 09: PATCH /api/v1/users/staff/:id/confidential-access
  // Preserves mandatory self-modification block and authorized-only check.
  setConfidentialComplaintPermission(
    adminUserId: string,
    authorized: boolean,
  ): Promise<AdminServiceResult<null>> {
    const currentUser = this.auth.currentUser();
    if (!this.auth.hasConfidentialAccess()) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'Only appropriately authorized Admin accounts can modify confidential complaint permissions.',
        isPreviewUnavailable: false,
      });
    }
    if (currentUser?.id === adminUserId) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'Administrators cannot grant or modify their own confidential complaint permission.',
        isPreviewUnavailable: false,
      });
    }
    return this.runPatch<null, { authorized: boolean; reason: string }>(
      `users/staff/${encodeURIComponent(adminUserId)}/confidential-access`,
      {
        authorized,
        reason: 'Updated confidential complaint access via Admin System Configuration',
      },
    );
  }

  // Contract 02: GET /api/v1/audit-logs
  async getAuditLogs(): Promise<AdminServiceResult<readonly AdminAuditLogEntry[]>> {
    const res = await this.runGet<readonly Record<string, unknown>[]>('audit-logs');
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<readonly AdminAuditLogEntry[]>;
    }
    const mapped = res.data.map(mapAuditLogDtoToEntry);
    if (!this.auth.hasConfidentialAccess()) {
      return {
        ...res,
        data: mapped.filter((entry) => !isConfidentialAuditEntry(entry)),
      };
    }
    return { ...res, data: mapped };
  }

  // -------------------------------------------------------------------------
  // Internal Execution Helpers
  // -------------------------------------------------------------------------

  private previewBlocked<T>(): AdminServiceResult<T> {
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
  ): Promise<AdminServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.get<T>(endpoint, params).pipe(
        map((res): AdminServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPost<T, B>(endpoint: string, body: B): Promise<AdminServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.post<T, B>(endpoint, body).pipe(
        map((res): AdminServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPut<T, B>(endpoint: string, body: B): Promise<AdminServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.put<T, B>(endpoint, body).pipe(
        map((res): AdminServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private async runPatch<T, B>(endpoint: string, body: B): Promise<AdminServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return this.previewBlocked<T>();
    }
    return firstValueFrom(
      this.api.patch<T, B>(endpoint, body).pipe(
        map((res): AdminServiceResult<T> => ({
          ok: true,
          data: res.data ?? null,
          error: null,
          isPreviewUnavailable: false,
        })),
        catchError((err: ApiErrorResponse) => of(this.mapError<T>(err))),
      ),
    );
  }

  private mapError<T>(err: ApiErrorResponse): AdminServiceResult<T> {
    const rawHttpError = (err as unknown as { error?: ApiErrorResponse })?.error;
    const normalizedError =
      err?.error?.code || err?.error?.details
        ? err
        : rawHttpError?.error
          ? rawHttpError
          : err;
    const code = String(normalizedError?.error?.code ?? '');
    if (code === 'DEV_PREVIEW_BLOCKED') {
      return this.previewBlocked<T>();
    }
    const details = normalizedError?.error?.details as
      | ReadonlyArray<{ rowNumber?: number; field?: string; message?: string }>
      | undefined;
    if (Array.isArray(details) && details.length > 0 && details.some((d) => d.rowNumber != null)) {
      const formatted = details
        .map((d) =>
          d.rowNumber != null
            ? `Row ${d.rowNumber}${d.field ? ` (${d.field})` : ''}: ${d.message ?? ''}`
            : (d.message ?? ''),
        )
        .filter(Boolean)
        .join(' | ');
      if (formatted) {
        return {
          ok: false,
          data: null,
          error: formatted,
          isPreviewUnavailable: false,
        };
      }
    }
    return {
      ok: false,
      data: null,
      error:
        normalizedError?.message ||
        err?.message ||
        'Unable to complete the request. Please try again later.',
      isPreviewUnavailable: false,
    };
  }
}
