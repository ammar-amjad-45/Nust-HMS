import {
  HostelRoomUnit,
  ManagedAnnouncement,
  ManagerAttendanceRow,
  ManagerAttendanceSnapshot,
  ManagerRequestRecord,
  ReportBarMetric,
  isConfidentialComplaint,
} from './manager.models';
import {
  AllocationHistoryEntry,
  MessInvoiceStatus,
  StudentResidencyStatus,
} from './student.models';

/**
 * Domain models for the System Admin Portal (`/admin/*`).
 *
 * Security & governance principles:
 * - Backend authorization is mandatory and authoritative on every endpoint.
 * - Confidential complaint data is accessible ONLY when backend supplies
 *   `confidentialComplaintsAuthorized === true`; unauthorized Admins never see
 *   confidential records in dashboards, counts, reports, search, or audit logs.
 * - Departmental proxy decisions preserve the exact external department authority
 *   (Accounts Department, Mess Department, DD Hostels) and original decision-maker.
 */

// ---------------------------------------------------------------------------
// Departmental Proxy Attribution Labels (Exact Approved Strings)
// ---------------------------------------------------------------------------

export type ProxyDepartmentKey = 'accounts' | 'mess' | 'dd_hostels';

export const PROXY_DEPARTMENT_LABELS: Readonly<Record<ProxyDepartmentKey, string>> = {
  accounts: 'Recorded on behalf of Accounts Department (Prototype)',
  mess: 'Recorded on behalf of Mess Department (Prototype)',
  dd_hostels: 'Recorded on behalf of DD Hostels (Prototype)',
};

export interface DepartmentalProxyAttribution {
  readonly departmentKey: ProxyDepartmentKey;
  readonly attributionLabel: string;
  readonly decisionMakerName: string;
  readonly decisionDate: string; // YYYY-MM-DD
  readonly departmentReference?: string;
  readonly remarks: string;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export interface AdminUniversityKpis {
  readonly totalStudents: number;
  readonly pendingAllocations: number;
  readonly activeHostels: number;
  readonly totalHostels: number;
  readonly totalBeds: number;
  readonly occupiedBeds: number;
  readonly availableBeds: number;
  readonly occupancyPercent: number;
  readonly pendingOperationalRequests: number;
  readonly overdueReturns: number;
  readonly paymentsAwaitingAccounts: number;
}

export interface AdminSystemAlert {
  readonly id: string;
  readonly tone: 'danger' | 'warning' | 'info';
  readonly category: string;
  readonly message: string;
  readonly route: string;
}

export interface AdminBillingPeriodSummary {
  readonly period: string;
  readonly invoiceCount: number;
  readonly billedTotalPkr: number;
  readonly collectedVerifiedPkr: number;
  readonly outstandingTotalPkr: number;
  readonly collectionRatePercent: number;
}

export interface AdminHostelPerformanceRow {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly gender: 'Boys' | 'Girls';
  readonly active: boolean;
  readonly managerName?: string | null;
  readonly occupancyPercent: number;
  readonly attendanceRatePercent: number;
  readonly openRequests: number;
  readonly overdueReturns: number;
}

export interface AdminDashboardOverview {
  readonly kpis: AdminUniversityKpis;
  readonly attendance: ManagerAttendanceSnapshot;
  readonly attendanceContextLabel: string;
  readonly alerts: readonly AdminSystemAlert[];
  readonly billingSummary: AdminBillingPeriodSummary;
  readonly availableBillingPeriods: readonly string[];
  readonly hostelPerformance: readonly AdminHostelPerformanceRow[];
  readonly recentAuditEntries: readonly AdminAuditLogEntry[];
  readonly recentAnnouncements: readonly ManagedAnnouncement[];
}

// ---------------------------------------------------------------------------
// Hostel Management (Floor, Room, Bed only — NO Block)
// ---------------------------------------------------------------------------

export interface GeoJsonPolygon {
  readonly type: 'Polygon';
  /** RFC 7946 closed linear rings of `[longitude, latitude]` pairs (>= 4 vertices). */
  readonly coordinates: readonly (readonly [number, number][])[];
}

export interface AdminHostelGeofence {
  readonly boundary?: GeoJsonPolygon | null;
  readonly isActive?: boolean;
  /** Optional centre/radius metadata for helper generation (Decision P2). */
  readonly latitude?: number;
  readonly longitude?: number;
  readonly radiusMeters?: number;
}

export interface AdminHostelRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly gender: 'Boys' | 'Girls';
  readonly active: boolean;
  readonly floors: number;
  readonly totalRooms?: number;
  readonly roomsPerFloor: number;
  readonly bedsPerRoom: number;
  readonly totalBeds: number;
  readonly occupiedBeds: number;
  readonly activeResidentsCount: number;
  readonly outOfServiceRoomsCount: number;
  readonly geofence: AdminHostelGeofence;
  readonly rooms?: readonly HostelRoomUnit[];
}

export interface SaveHostelPayload {
  readonly id?: string;
  readonly code: string;
  readonly name: string;
  readonly gender: 'Boys' | 'Girls';
  readonly floors: number;
  readonly totalRooms?: number;
  readonly roomsPerFloor: number;
  readonly bedsPerRoom: number;
}

export interface SaveGeofencePayload {
  readonly hostelId: string;
  readonly boundary: GeoJsonPolygon;
  readonly isActive: boolean;
  readonly reason: string;
}

// ---------------------------------------------------------------------------
// Student Management, Bulk CSV Import & Sensitive Profile Corrections
// ---------------------------------------------------------------------------

export interface AdminStudentRecord {
  readonly id: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly gender: 'F' | 'M';
  readonly program: string;
  readonly semester: number;
  readonly hostelId?: string | null;
  readonly hostelName?: string | null;
  readonly floor?: string | null;
  readonly roomNumber?: string | null;
  readonly bedLabel?: string | null;
  readonly residencyStatus: StudentResidencyStatus;
  readonly accountStatus?: StaffAccountStatus;
  readonly assignedOn?: string | null;
  readonly allocatedOn?: string | null;
  readonly allocationHistory?: readonly AllocationHistoryEntry[];
}

export interface SaveAdminStudentPayload {
  readonly id?: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly gender: 'F' | 'M';
  readonly program: string;
  readonly semester: number;
}

export interface AssignStudentHostelPayload {
  readonly studentId: string;
  readonly hostelId: string;
}

export interface TransferStudentHostelPayload {
  readonly studentId: string;
  readonly newHostelId: string;
  readonly reason: string;
}

export interface ChangeStudentStatusPayload {
  readonly studentId: string;
  readonly status: StaffAccountStatus | 'Active' | 'Registered' | 'Inactive' | 'Suspended';
  readonly reason: string;
}

export interface BulkStudentCsvRow {
  readonly rowNumber: number;
  readonly cmsId: string;
  readonly fullName: string;
  readonly gender: string;
  readonly program: string;
  readonly semester: number | null;
  readonly hostelCode?: string;
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export interface BulkImportStudentsPayload {
  readonly rows: readonly {
    readonly cmsId: string;
    readonly fullName: string;
    readonly gender: 'F' | 'M';
    readonly program: string;
    readonly semester: number;
    readonly hostelCode?: string;
  }[];
}

// ---------------------------------------------------------------------------
// Staff & User Management
// ---------------------------------------------------------------------------

export type StaffAccountStatus = 'active' | 'inactive' | 'suspended';

export interface AdminStaffRecord {
  readonly id: string;
  readonly fullName: string;
  readonly username: string;
  readonly role: 'manager' | 'caretaker';
  readonly roleTitle: string;
  readonly assignedHostelId?: string | null;
  readonly assignedHostelName?: string | null;
  readonly status: StaffAccountStatus;
  readonly confidentialComplaintsAuthorized?: boolean;
}

export interface SaveStaffPayload {
  readonly id?: string;
  readonly fullName: string;
  readonly username: string;
  readonly role: 'manager' | 'caretaker';
  readonly assignedHostelId: string;
}

export interface ChangeStaffStatusPayload {
  readonly staffId: string;
  readonly status: StaffAccountStatus;
}

// ---------------------------------------------------------------------------
// Read-Only Monitoring (Attendance, Allocations, Leave)
// ---------------------------------------------------------------------------

export interface AdminHostelAttendanceSummaryRow {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly expected: number;
  readonly gpsVerified: number;
  readonly manuallyVerified: number;
  readonly onLeave: number;
  readonly absent: number;
  readonly notMarked: number;
  readonly flaggedForReviewCount: number;
  readonly attendanceRatePercent: number;
}

export interface AdminAttendanceStudentRow extends ManagerAttendanceRow {
  readonly hostelId: string;
  readonly hostelName: string;
}

export interface AdminAttendanceMonitoringOverview {
  readonly date: string;
  readonly snapshot: ManagerAttendanceSnapshot;
  readonly byHostel: readonly AdminHostelAttendanceSummaryRow[];
  readonly records: readonly AdminAttendanceStudentRow[];
}

export interface AdminAllocationMonitoringOverview {
  readonly currentAllocations: readonly AdminStudentRecord[];
  readonly pendingAllocations: readonly AdminStudentRecord[];
  readonly transferAndHistory: readonly (AllocationHistoryEntry & {
    readonly studentName: string;
    readonly cmsId: string;
    readonly hostelName?: string | null;
  })[];
}

export interface AdminLeaveMonitoringRow extends ManagerRequestRecord {
  readonly hostelId: string;
  readonly hostelName: string;
  /** Backend-authoritative mess-off days count (never computed independently in frontend). */
  readonly authoritativeMessOffDays: number;
  readonly hasExtension: boolean;
  readonly hasEarlyReturn: boolean;
}

// ---------------------------------------------------------------------------
// Mess & Billing Management (Accounts Proxy + Rates & Billing Rules)
// ---------------------------------------------------------------------------

export interface AdminMessInvoiceRow {
  readonly invoiceId: string;
  readonly period: string;
  readonly studentId: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly hostelId: string;
  readonly hostelName: string;
  readonly approvedMessOffDays: number;
  readonly finesTotalPkr: number;
  readonly totalPayablePkr: number;
  readonly status: MessInvoiceStatus;
  readonly paymentChannel?: string | null;
  readonly transactionReference?: string | null;
  readonly paidOn?: string | null;
}

export interface MessRateHistoryEntry {
  readonly effectiveFromPeriod: string;
  readonly monthlyAmountPkr: number;
  readonly daysCovered: number;
}

export type LateFineMode = 'REPLACEMENT' | 'CUMULATIVE';

export interface LateFineStageConfig {
  readonly stage: number;
  readonly daysAfterDueDate: number;
  readonly percentage: number;
}

export interface AdminBillingRulesConfig {
  readonly currentRateAmountPkr: number;
  readonly currentRateDays: number;
  readonly rateHistory: readonly MessRateHistoryEntry[];
  readonly invoiceIssueDay: number;
  readonly invoiceDueDay: number;
  readonly maxMessOffDaysPerMonth: number;
  readonly lateFinesFinalized: boolean;
  /** Backend-supplied late-fine policy from Contract 05 `GET /api/v1/mess/config` (Decision P3). */
  readonly lateFineMode?: LateFineMode | null;
  readonly lateFineStages?: readonly LateFineStageConfig[];
}

export interface AdminMessBillingOverview {
  readonly period: string;
  readonly availablePeriods: readonly string[];
  readonly summary: {
    readonly billedTotalPkr: number;
    readonly paidCount: number;
    readonly pendingVerificationCount: number;
    readonly unpaidCount: number;
    readonly overdueCount: number;
    readonly outstandingTotalPkr: number;
    readonly totalMessOffDays: number;
    readonly totalFinesPkr: number;
  };
  readonly invoices: readonly AdminMessInvoiceRow[];
  readonly rules: AdminBillingRulesConfig;
}

export interface RecordAccountsPaymentDecisionPayload extends DepartmentalProxyAttribution {
  readonly invoiceId: string;
  readonly verified: boolean;
  readonly paymentChannel?: 'ASKARI_BANK' | 'ONE_BILL' | 'OTHER_BANK';
  readonly bankTransactionRef?: string;
  readonly amountVerified?: string;
  readonly paidAt?: string;
}

export interface UpdateMessRatePayload {
  readonly monthlyAmountPkr: number;
  readonly daysCovered: number;
}

export interface UpdateBillingSchedulePayload {
  readonly invoiceIssueDay: number;
  readonly invoiceDueDay: number;
}

// ---------------------------------------------------------------------------
// Complaints, Semester Freeze & Clearance Proxy Workflows
// ---------------------------------------------------------------------------

export interface AdminComplaintRow extends ManagerRequestRecord {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly againstManagerName?: string | null;
}

export interface ConfidentialInvestigationNotePayload {
  readonly requestId: string;
  readonly note: string;
}

export interface RecordFreezeDecisionPayload extends DepartmentalProxyAttribution {
  readonly requestId: string;
  readonly decision: 'Approved' | 'Rejected';
  readonly confirmedDepartmentDecision: true;
}

export interface AdminClearanceRow extends ManagerRequestRecord {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly daysOpen: number;
  readonly delayed: boolean;
}

export interface RecordClearanceDeptDecisionPayload extends DepartmentalProxyAttribution {
  readonly requestId: string;
  readonly department: 'mess' | 'accounts';
  readonly cleared: boolean;
}

// ---------------------------------------------------------------------------
// Reports, System Configuration & Audit Logs
// ---------------------------------------------------------------------------

export type AdminReportKind =
  | 'students'
  | 'attendance'
  | 'occupancy'
  | 'leave'
  | 'finance'
  | 'complaints'
  | 'maintenance'
  | 'clearance';

export interface AdminReportTableRow {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly metrics: readonly (number | string)[];
  readonly barMetric: ReportBarMetric;
}

export interface AdminReportResponse {
  readonly kind: AdminReportKind;
  readonly subtitle: string;
  readonly columns: readonly string[];
  readonly rows: readonly AdminReportTableRow[];
}

export interface AdminAccountPermissionRow {
  readonly adminUserId: string;
  readonly fullName: string;
  readonly username: string;
  readonly confidentialComplaintsAuthorized: boolean;
}

export interface AdminSystemConfigOverview {
  readonly attendance: {
    readonly sessionStartPkt: string; // e.g. '22:30'
    readonly sessionEndPkt: string; // e.g. '23:30'
    readonly gpsAccuracyThresholdMeters: number; // 50
    readonly maxGpsAttemptsPerSubmission: number; // 3
    readonly managerRefreshSeconds: number;
  };
  readonly configuredHostelsCount: number;
  readonly billingSummary: {
    readonly currentRateLabel: string;
    readonly maxMessOffDaysPerMonth: number;
    readonly issueDay: number;
    readonly dueDay: number;
    readonly lateFinesFinalized: boolean;
  };
  readonly academicSession: {
    readonly name: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly delayedClearanceDays: number;
  };
  readonly notifications: {
    readonly inAppEnabled: boolean;
    readonly emailEnabled: boolean;
    readonly smsEnabled: boolean;
  };
  readonly adminPermissions: readonly AdminAccountPermissionRow[];
}

export interface AdminAuditLogEntry {
  readonly id: string;
  readonly timestamp: string;
  readonly actorName: string;
  readonly actorRole: string;
  readonly action: string;
  readonly recordRef: string;
  readonly hostelName?: string | null;
  readonly previousValue?: string | null;
  readonly newValue?: string | null;
  readonly result: string;
  readonly confidential?: boolean;
}

/**
 * Defensive helper ensuring unauthorized Admin accounts never render confidential
 * complaints or confidential audit entries. Backend exclusion remains mandatory.
 */
export function isConfidentialAuditEntry(entry: AdminAuditLogEntry): boolean {
  return (
    entry.confidential === true ||
    /confidential/i.test(`${entry.action} ${entry.recordRef}`)
  );
}

export { isConfidentialComplaint };
