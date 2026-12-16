import { Injectable, inject } from '@angular/core';
import { catchError, firstValueFrom, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import {
  formatPkrDecimal,
  toContractPaymentChannel,
  toPktIsoTimestamp,
} from '../mappers/contract-mappers';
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

const CONTRACT_09_PENDING_MESSAGE =
  'This operation is reserved for Backend Contract 09 and is not yet available on the server.';

const CONTRACT_08_REPORT_PATHS: Partial<Record<AdminReportKind, string>> = {
  occupancy: 'reports/occupancy',
  attendance: 'reports/attendance',
  finance: 'reports/mess-billing',
  maintenance: 'reports/maintenance',
};

/**
 * Centralized API-ready service for all System Admin Portal operations aligned to Contracts 02–08.
 *
 * Security & contract guarantees:
 * - Backend authorization is mandatory and authoritative on every endpoint.
 * - Defensively strips confidential complaints & confidential audit entries whenever
 *   `!AuthService.hasConfidentialAccess()`, and blocks self-granting confidential permissions.
 * - Contract 09 reserved items (no invented endpoints):
 *   - Admin Student CRUD, Bulk CSV Import, Sensitive Profile Corrections, Staff CRUD, and
 *     per-admin `confidentialComplaintsAuthorized` toggle.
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
    const res = await this.runGet<AdminDashboardOverview>(
      'dashboard/admin',
      period ? { period } : undefined,
    );
    if (res.ok && res.data && !this.auth.hasConfidentialAccess()) {
      return {
        ...res,
        data: {
          ...res.data,
          recentAuditEntries: (res.data.recentAuditEntries ?? []).filter(
            (e) => !isConfidentialAuditEntry(e),
          ),
        },
      };
    }
    return res;
  }

  // -------------------------------------------------------------------------
  // Hostel Management & Geofences (Contract 02 & Contract 03)
  // -------------------------------------------------------------------------

  // Contract 02: GET /api/v1/hostels
  getHostels(): Promise<AdminServiceResult<readonly AdminHostelRecord[]>> {
    return this.runGet<readonly AdminHostelRecord[]>('hostels');
  }

  // Contract 02: POST /api/v1/hostels | PATCH /api/v1/hostels/:hostelId
  saveHostel(payload: SaveHostelPayload): Promise<AdminServiceResult<AdminHostelRecord>> {
    if (payload.id) {
      return this.runPatch<AdminHostelRecord, SaveHostelPayload>(
        `hostels/${encodeURIComponent(payload.id)}`,
        payload,
      );
    }
    return this.runPost<AdminHostelRecord, SaveHostelPayload>('hostels', payload);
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
  setHostelActive(
    hostelId: string,
    active: boolean,
  ): Promise<AdminServiceResult<AdminHostelRecord>> {
    return this.runPatch<AdminHostelRecord, { isActive: boolean }>(
      `hostels/${encodeURIComponent(hostelId)}`,
      { isActive: active },
    );
  }

  // -------------------------------------------------------------------------
  // Student Management, Bulk CSV Import & Sensitive Profile Corrections
  // (Hostel assignment/transfer in Contract 02; Student CRUD/CSV/Profile Corrections pending Contract 09)
  // -------------------------------------------------------------------------

  // [Pending Contract 09] Student list endpoint reserved for Contract 09.
  getStudents(): Promise<AdminServiceResult<readonly AdminStudentRecord[]>> {
    return this.contract09Pending<readonly AdminStudentRecord[]>();
  }

  // [Pending Contract 09] Admin Student CRUD reserved for Contract 09.
  saveStudent(_payload: SaveAdminStudentPayload): Promise<AdminServiceResult<AdminStudentRecord>> {
    return this.contract09Pending<AdminStudentRecord>();
  }

  // [Pending Contract 09] Bulk CSV Import reserved for Contract 09.
  bulkImportStudents(
    _payload: BulkImportStudentsPayload,
  ): Promise<AdminServiceResult<{ importedCount: number }>> {
    return this.contract09Pending<{ importedCount: number }>();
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

  // [Pending Contract 09] Student account status update reserved for Contract 09.
  changeStudentStatus(
    _payload: ChangeStudentStatusPayload,
  ): Promise<AdminServiceResult<AdminStudentRecord>> {
    return this.contract09Pending<AdminStudentRecord>();
  }

  // [Pending Contract 09] Sensitive profile corrections queue reserved for Contract 09.
  getSensitiveProfileCorrections(): Promise<AdminServiceResult<readonly ManagerRequestRecord[]>> {
    return this.contract09Pending<readonly ManagerRequestRecord[]>();
  }

  // [Pending Contract 09] Sensitive profile correction decisions reserved for Contract 09.
  decideSensitiveCorrection(
    _payload: StaffDecisionPayload,
  ): Promise<AdminServiceResult<ManagerRequestRecord>> {
    return this.contract09Pending<ManagerRequestRecord>();
  }

  // -------------------------------------------------------------------------
  // Staff & User Management (Reserved for Contract 09)
  // -------------------------------------------------------------------------

  // [Pending Contract 09] Staff CRUD reserved for Contract 09.
  getStaffAccounts(): Promise<AdminServiceResult<readonly AdminStaffRecord[]>> {
    return this.contract09Pending<readonly AdminStaffRecord[]>();
  }

  // [Pending Contract 09] Staff CRUD reserved for Contract 09.
  saveStaffAccount(_payload: SaveStaffPayload): Promise<AdminServiceResult<AdminStaffRecord>> {
    return this.contract09Pending<AdminStaffRecord>();
  }

  // [Pending Contract 09] Staff status change reserved for Contract 09.
  changeStaffStatus(
    payload: ChangeStaffStatusPayload,
  ): Promise<AdminServiceResult<AdminStaffRecord>> {
    if (this.auth.currentUser()?.id === payload.staffId) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'You cannot change your own account status.',
        isPreviewUnavailable: false,
      });
    }
    return this.contract09Pending<AdminStaffRecord>();
  }

  // [Pending Contract 09] Admin-initiated staff password reset reserved for Contract 09.
  requestStaffPasswordReset(_staffId: string): Promise<AdminServiceResult<null>> {
    return this.contract09Pending<null>();
  }

  // -------------------------------------------------------------------------
  // Read-Only Monitoring (Contracts 02, 03, 04)
  // -------------------------------------------------------------------------

  // Contract 03: GET /api/v1/attendance?date=YYYY-MM-DD
  getAttendanceMonitoring(
    date: string,
  ): Promise<AdminServiceResult<AdminAttendanceMonitoringOverview>> {
    return this.runGet<AdminAttendanceMonitoringOverview>('attendance', { date });
  }

  // Contract 02: GET /api/v1/allocations
  getAllocationMonitoring(): Promise<AdminServiceResult<AdminAllocationMonitoringOverview>> {
    return this.runGet<AdminAllocationMonitoringOverview>('allocations');
  }

  // Contract 04: GET /api/v1/leaves
  getLeaveMonitoring(): Promise<AdminServiceResult<readonly AdminLeaveMonitoringRow[]>> {
    return this.runGet<readonly AdminLeaveMonitoringRow[]>('leaves');
  }

  // -------------------------------------------------------------------------
  // Mess & Billing Management (Contract 05 — Accounts Proxy + Rates & Config)
  // -------------------------------------------------------------------------

  // Contract 05: GET /api/v1/mess/invoices + GET /api/v1/mess/config
  async getMessBillingManagement(
    period?: string,
  ): Promise<AdminServiceResult<AdminMessBillingOverview>> {
    const [invRes, cfgRes] = await Promise.all([
      this.runGet<AdminMessBillingOverview>(
        'mess/invoices',
        period ? { billingMonth: period } : undefined,
      ),
      this.runGet<Record<string, unknown>>('mess/config'),
    ]);
    if (invRes.isPreviewUnavailable || cfgRes.isPreviewUnavailable) {
      return this.previewBlocked<AdminMessBillingOverview>();
    }
    if (!invRes.ok) {
      return invRes;
    }
    const base = invRes.data;
    if (base && cfgRes.ok && cfgRes.data) {
      const cfg = cfgRes.data;
      return {
        ...invRes,
        data: {
          ...base,
          rules: {
            ...base.rules,
            currentRateAmountPkr: Number(cfg['monthlyRatePkr'] ?? base.rules?.currentRateAmountPkr ?? 0),
            currentRateDays: Number(cfg['referenceDaysPerMonth'] ?? base.rules?.currentRateDays ?? 31),
            maxMessOffDaysPerMonth: Number(
              cfg['maxMessOffDaysPerMonth'] ?? base.rules?.maxMessOffDaysPerMonth ?? 12,
            ),
            invoiceDueDay: Number(cfg['defaultDueDayOfMonth'] ?? base.rules?.invoiceDueDay ?? 10),
            lateFinesFinalized: Array.isArray(cfg['lateFineStages']) && cfg['lateFineStages'].length > 0,
            lateFineMode: (cfg['lateFineMode'] as 'REPLACEMENT' | 'CUMULATIVE' | null) ?? null,
            lateFineStages: Array.isArray(cfg['lateFineStages'])
              ? (cfg['lateFineStages'] as AdminMessBillingOverview['rules']['lateFineStages'])
              : [],
          },
        },
      };
    }
    return invRes;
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
      return this.runGet<readonly AdminComplaintRow[]>('maintenance');
    }

    const res = await this.runGet<readonly AdminComplaintRow[]>(
      'complaints',
      tab === 'confidential' ? { category: 'ADMIN_GRIEVANCE' } : undefined,
    );
    if (res.ok && res.data && !this.auth.hasConfidentialAccess()) {
      return {
        ...res,
        data: res.data.filter((r) => !isConfidentialComplaint(r)),
      };
    }
    return res;
  }

  // Contract 07: PATCH /api/v1/complaints/:id/status (`UNDER_REVIEW`)
  addConfidentialInvestigationNote(
    payload: ConfidentialInvestigationNotePayload,
  ): Promise<AdminServiceResult<AdminComplaintRow>> {
    if (!this.auth.hasConfidentialAccess()) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'Unauthorized to access confidential complaints.',
        isPreviewUnavailable: false,
      });
    }
    return this.runPatch<
      AdminComplaintRow,
      { status: 'UNDER_REVIEW'; resolutionRemarks: string }
    >(`complaints/${encodeURIComponent(payload.requestId)}/status`, {
      status: 'UNDER_REVIEW',
      resolutionRemarks: payload.note.trim(),
    });
  }

  // Contract 07: PATCH /api/v1/complaints/:id/status (`RESOLVED`)
  resolveConfidentialComplaint(
    requestId: string,
    resolution: string,
  ): Promise<AdminServiceResult<AdminComplaintRow>> {
    if (!this.auth.hasConfidentialAccess()) {
      return Promise.resolve({
        ok: false,
        data: null,
        error: 'Unauthorized to resolve confidential complaints.',
        isPreviewUnavailable: false,
      });
    }
    return this.runPatch<
      AdminComplaintRow,
      { status: 'RESOLVED'; resolutionRemarks: string }
    >(`complaints/${encodeURIComponent(requestId)}/status`, {
      status: 'RESOLVED',
      resolutionRemarks: resolution.trim(),
    });
  }

  // -------------------------------------------------------------------------
  // Semester Freeze Decisions (Contract 08 — DD Hostels Proxy)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/semester-freezes
  getSemesterFreezeApplications(): Promise<AdminServiceResult<readonly ManagerRequestRecord[]>> {
    return this.runGet<readonly ManagerRequestRecord[]>('semester-freezes');
  }

  // Contract 08: PATCH /api/v1/semester-freezes/:id/final-decision
  recordFreezeDecision(
    payload: RecordFreezeDecisionPayload,
  ): Promise<AdminServiceResult<ManagerRequestRecord>> {
    return this.runPatch<
      ManagerRequestRecord,
      { decision: 'APPROVED' | 'REJECTED'; authorizedByName: string; remarks?: string }
    >(`semester-freezes/${encodeURIComponent(payload.requestId)}/final-decision`, {
      decision: payload.decision === 'Approved' ? 'APPROVED' : 'REJECTED',
      authorizedByName: payload.decisionMakerName.trim(),
      remarks: payload.remarks.trim() || undefined,
    });
  }

  // -------------------------------------------------------------------------
  // Hostel Clearance Monitoring (Contract 08 — Mess & Accounts Proxy Decisions)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/clearance
  getClearanceMonitoring(): Promise<AdminServiceResult<readonly AdminClearanceRow[]>> {
    return this.runGet<readonly AdminClearanceRow[]>('clearance');
  }

  // Contract 08: PATCH /api/v1/clearance/:id/mess-stage | PATCH /api/v1/clearance/:id/fee-stage
  recordClearanceDepartmentDecision(
    payload: RecordClearanceDeptDecisionPayload,
  ): Promise<AdminServiceResult<AdminClearanceRow>> {
    const stageSegment = payload.department === 'mess' ? 'mess-stage' : 'fee-stage';
    return this.runPatch<
      AdminClearanceRow,
      { decision: 'CLEARED' | 'HOLD'; authorizedByName: string; remarks?: string }
    >(`clearance/${encodeURIComponent(payload.requestId)}/${stageSegment}`, {
      decision: payload.cleared ? 'CLEARED' : 'HOLD',
      authorizedByName: payload.decisionMakerName.trim(),
      remarks: payload.remarks.trim() || undefined,
    });
  }

  // -------------------------------------------------------------------------
  // Reports, Announcements, System Configuration & Audit Logs (Contracts 02, 03, 07, 08)
  // -------------------------------------------------------------------------

  // Contract 08: GET /api/v1/reports/{occupancy,attendance,mess-billing,maintenance}
  // Other 4 tabs (`students`, `leave`, `complaints`, `clearance`) are pending backend contract (M12).
  getReport(
    kind: AdminReportKind,
    hostelId?: string,
  ): Promise<AdminServiceResult<AdminReportResponse>> {
    const endpoint = CONTRACT_08_REPORT_PATHS[kind];
    if (!endpoint) {
      if (this.isPreviewModeOnly()) {
        return Promise.resolve(this.previewBlocked<AdminReportResponse>());
      }
      return Promise.resolve({
        ok: false,
        data: null,
        error: `The "${kind}" report endpoint is not yet included in Contracts 01–08.`,
        isPreviewUnavailable: false,
      });
    }
    return this.runGet<AdminReportResponse>(endpoint, {
      hostelId: hostelId || undefined,
    });
  }

  // Contract 07: GET /api/v1/announcements
  getAnnouncements(): Promise<AdminServiceResult<readonly ManagedAnnouncement[]>> {
    return this.runGet<readonly ManagedAnnouncement[]>('announcements');
  }

  // Contract 07: POST /api/v1/announcements | PATCH /api/v1/announcements/:id
  saveAnnouncement(
    payload: SaveAnnouncementPayload,
  ): Promise<AdminServiceResult<ManagedAnnouncement>> {
    const scope = payload.scope === 'university' ? 'UNIVERSITY_WIDE' : 'HOSTEL_SPECIFIC';
    const body = {
      title: payload.title.trim(),
      body: payload.body.trim(),
      scope,
      hostelId: scope === 'HOSTEL_SPECIFIC' ? payload.hostelId || undefined : undefined,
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
  deleteAnnouncement(id: string): Promise<AdminServiceResult<null>> {
    return this.runPatch<null, { isActive: false }>(
      `announcements/${encodeURIComponent(id)}`,
      { isActive: false },
    );
  }

  // Contract 03: GET /api/v1/system-config/attendance
  async getSystemConfig(): Promise<AdminServiceResult<AdminSystemConfigOverview>> {
    const res = await this.runGet<Record<string, unknown>>('system-config/attendance');
    if (!res.ok || !res.data) {
      return res as unknown as AdminServiceResult<AdminSystemConfigOverview>;
    }
    const raw = res.data;
    if ('attendance' in raw && 'academicSession' in raw) {
      return res as unknown as AdminServiceResult<AdminSystemConfigOverview>;
    }
    const mapped: AdminSystemConfigOverview = {
      attendance: {
        sessionStartPkt: String(raw['windowStartTime'] ?? '22:30'),
        sessionEndPkt: String(raw['windowEndTime'] ?? '23:30'),
        gpsAccuracyThresholdMeters: Number(raw['gpsAccuracyThresholdMeters'] ?? 50),
        maxGpsAttemptsPerSubmission: Number(raw['maxGpsAttempts'] ?? 3),
        managerRefreshSeconds: 30,
      },
      configuredHostelsCount: 0,
      billingSummary: {
        currentRateLabel: 'Configured in Mess & Billing',
        maxMessOffDaysPerMonth: 12,
        issueDay: 1,
        dueDay: 10,
        lateFinesFinalized: true,
      },
      academicSession: {
        name: 'Current Academic Session',
        startDate: '',
        endDate: '',
        delayedClearanceDays: 7,
      },
      notifications: {
        inAppEnabled: true,
        emailEnabled: false,
        smsEnabled: false,
      },
      adminPermissions: [],
    };
    return { ...res, data: mapped };
  }

  // Contract 03: PATCH /api/v1/system-config/attendance (session/notifications pending backend contract)
  updateSystemConfigSection(
    section: 'attendance' | 'session' | 'notifications',
    values: Record<string, unknown>,
  ): Promise<AdminServiceResult<AdminSystemConfigOverview>> {
    if (section !== 'attendance') {
      return this.contract09Pending<AdminSystemConfigOverview>();
    }
    return this.runPatch<AdminSystemConfigOverview, Record<string, unknown>>(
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
  }

  // [Pending Contract 09] Per-admin confidential permission toggle reserved for Contract 09.
  // Preserves mandatory self-modification block and authorized-only check.
  setConfidentialComplaintPermission(
    adminUserId: string,
    _authorized: boolean,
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
    return this.contract09Pending<null>();
  }

  // Contract 02: GET /api/v1/audit-logs
  async getAuditLogs(): Promise<AdminServiceResult<readonly AdminAuditLogEntry[]>> {
    const res = await this.runGet<readonly AdminAuditLogEntry[]>('audit-logs');
    if (res.ok && res.data && !this.auth.hasConfidentialAccess()) {
      return {
        ...res,
        data: res.data.filter((entry) => !isConfidentialAuditEntry(entry)),
      };
    }
    return res;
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

  private contract09Pending<T>(): Promise<AdminServiceResult<T>> {
    if (this.isPreviewModeOnly()) {
      return Promise.resolve(this.previewBlocked<T>());
    }
    return Promise.resolve({
      ok: false,
      data: null,
      error: CONTRACT_09_PENDING_MESSAGE,
      isPreviewUnavailable: false,
    });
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
