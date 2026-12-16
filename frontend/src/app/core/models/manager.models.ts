import {
  AllocationHistoryEntry,
  AttendanceAttemptRecord,
  AttendanceExceptionReason,
  AttendanceSessionInfo,
  ClearanceCheckRecord,
  MessInvoiceStatus,
  StudentAttendanceStatus,
  StudentRequestRecord,
  StudentResidencyStatus,
} from './student.models';

/**
 * Domain models for the Manager/Caretaker Portal (`/manager/*`).
 *
 * Security & authorization notes:
 * - Assigned-hostel scope displayed in UI is informational; the backend enforces
 *   hostel-level authorization on every endpoint.
 * - Confidential complaints against the Hostel Manager are excluded by the backend and
 *   defensively filtered out of all Manager-facing views.
 * - Manager student detail views intentionally omit DOB and permanent/present addresses,
 *   including only permitted Guardian fields (name, contact number, relationship) when
 *   supplied by the backend under Contract 01 profile permissions.
 */

// ---------------------------------------------------------------------------
// Dashboard & Activity
// ---------------------------------------------------------------------------

export interface ManagerHostelKpis {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly totalStudents: number;
  readonly pendingAllocations: number;
  readonly totalBeds: number;
  readonly occupiedBeds: number;
  readonly availableBeds: number;
  readonly occupancyPercent: number;
  readonly pendingActionsTotal: number;
  readonly overdueReturns: number;
  readonly openOrdinaryComplaints: number;
  readonly openMaintenance: number;
  readonly pendingVisitors: number;
}

export interface ManagerActionQueueItem {
  readonly id: string;
  readonly tone: 'danger' | 'warning' | 'info';
  readonly title: string;
  readonly subtitle?: string | null;
  readonly route: string;
}

export interface ManagerAttendanceSnapshot {
  readonly session: AttendanceSessionInfo;
  readonly expected: number;
  readonly presentTotal: number;
  readonly gpsVerified: number;
  readonly manuallyVerified: number;
  readonly onLeave: number;
  readonly absent: number;
  readonly notMarked: number;
  /** Separate review indicator count (not an attendance status). */
  readonly needsReviewCount: number;
  readonly flaggedExceptionsCount: number;
  readonly lastUpdatedAt?: string | null;
}

export interface ManagerActivityEntry {
  readonly id: string;
  readonly action: string;
  readonly recordRef: string;
  readonly nextStep?: string | null;
  readonly actorName: string;
  readonly actorRole: string;
  readonly timestamp: string;
  readonly resultLabel?: string | null;
}

export interface ManagerDashboardOverview {
  readonly kpis: ManagerHostelKpis;
  readonly actionQueue: readonly ManagerActionQueueItem[];
  readonly attendance: ManagerAttendanceSnapshot;
  readonly recentActivity: readonly ManagerActivityEntry[];
  readonly recentAnnouncements: readonly ManagedAnnouncement[];
}

// ---------------------------------------------------------------------------
// Student Management (Manager-permitted fields only; NO DOB or addresses)
// ---------------------------------------------------------------------------

export interface ManagerStudentSummary {
  readonly id: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly program?: string | null;
  readonly semester?: number | null;
  readonly floor?: string | null;
  readonly roomNumber?: string | null;
  readonly bedLabel?: string | null;
  readonly residencyStatus: StudentResidencyStatus;
  readonly tonightAttendanceStatus?: StudentAttendanceStatus | null;
  readonly tonightNeedsReview?: boolean;
}

/**
 * Manager student detail view:
 * - Excludes Date of Birth and permanent/present/guardian addresses per privacy rules.
 * - Includes guardianName, guardianPhone, and guardianRelation only when returned by backend.
 */
export interface ManagerStudentDetail extends ManagerStudentSummary {
  readonly school?: string | null;
  readonly batch?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly emergencyContactName?: string | null;
  readonly emergencyContactPhone?: string | null;
  readonly guardianName?: string | null;
  readonly guardianRelation?: string | null;
  readonly guardianPhone?: string | null;
  readonly allocatedOn?: string | null;
  readonly recentRequests: readonly ManagerRequestRecord[];
}

// ---------------------------------------------------------------------------
// Hostel & Room Management + Pending Allocations (Floor only — no Block)
// ---------------------------------------------------------------------------

export interface HostelBedOccupant {
  readonly studentId: string;
  readonly fullName: string;
  readonly cmsId: string;
  readonly allocatedOn?: string | null;
}

export interface HostelBedSlot {
  readonly bedId: string;
  readonly letter: string;
  readonly occupied: boolean;
  readonly occupant?: HostelBedOccupant | null;
}

export interface HostelRoomUnit {
  readonly roomId: string;
  readonly floor: number;
  readonly roomNumber: string;
  readonly outOfService: boolean;
  readonly beds: readonly HostelBedSlot[];
}

export interface HostelStructureOverview {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly gender?: string | null;
  readonly totalFloors: number;
  readonly roomsPerFloor?: number | null;
  readonly bedsPerRoom?: number | null;
  readonly totalBeds: number;
  readonly occupiedBeds: number;
  readonly availableBeds: number;
  readonly rooms: readonly HostelRoomUnit[];
}

export interface PendingAllocationStudent {
  readonly studentId: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly program?: string | null;
  readonly semester?: number | null;
  readonly assignedOn?: string | null;
}

export interface PendingAllocationsOverview {
  readonly pendingStudents: readonly PendingAllocationStudent[];
  readonly availableRooms: readonly HostelRoomUnit[];
  readonly recentHistory: readonly AllocationHistoryEntry[];
}

export interface AllocateBedPayload {
  readonly studentId: string;
  readonly roomId: string;
  readonly bedId: string;
}

// ---------------------------------------------------------------------------
// Attendance Management (5 finalized statuses + separate review/exception flags)
// ---------------------------------------------------------------------------

export interface ManagerAttendanceRow {
  readonly studentId: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly roomNumber?: string | null;
  readonly date: string;
  /** Strictly one of the 5 finalized attendance statuses. */
  readonly status: StudentAttendanceStatus;
  /** Separate review indicator (never an attendance status). */
  readonly needsReview: boolean;
  readonly exceptionReason?: AttendanceExceptionReason | null;
  readonly exceptionMessage?: string | null;
  readonly method?: 'GPS' | 'Manual' | null;
  readonly verifiedAt?: string | null;
  readonly verifiedBy?: string | null;
  readonly accuracyMeters?: number | null;
  readonly manualReason?: string | null;
  readonly attempts: readonly AttendanceAttemptRecord[];
}

export interface ManagerNightAttendanceOverview {
  readonly date: string;
  readonly snapshot: ManagerAttendanceSnapshot;
  readonly rows: readonly ManagerAttendanceRow[];
}

/**
 * Manual verification requires a mandatory reason and in-person confirmation checkbox.
 * GPS verification is NOT required for manual verification; backend writes an audit trail.
 */
export interface ManualAttendanceVerifyPayload {
  readonly studentId: string;
  readonly date: string;
  readonly reason: string;
  readonly confirmedInPerson: true;
}

// ---------------------------------------------------------------------------
// Staff Request Queues & Decision Payloads
// ---------------------------------------------------------------------------

export interface RequestStudentBanner {
  readonly studentId: string;
  readonly fullName: string;
  readonly cmsId: string;
  readonly program?: string | null;
  readonly semester?: number | null;
  readonly hostelName?: string | null;
  readonly bedDisplay?: string | null;
}

export interface ManagerRequestRecord extends StudentRequestRecord {
  readonly student: RequestStudentBanner;
  readonly extraMeta?: {
    readonly departureDate?: string;
    readonly returnDate?: string;
    readonly earlyReturnReported?: boolean;
    readonly earlyReturnDate?: string | null;
    readonly visitDate?: string;
    readonly category?: string;
    readonly assignee?: string | null;
    readonly clearanceChecks?: readonly ClearanceCheckRecord[];
  };
}

export interface StaffDecisionPayload {
  readonly requestId: string;
  readonly decision: 'Approved' | 'Rejected';
  readonly remarks?: string;
}

export interface LeaveCancellationDecisionPayload {
  readonly requestId: string;
  readonly approve: boolean;
  readonly remarks?: string;
}

export interface LeaveExtensionDecisionPayload {
  readonly requestId: string;
  readonly approve: boolean;
  readonly remarks?: string;
}

export interface RecordActualReturnPayload {
  readonly requestId: string;
  readonly actualReturnDate: string;
  readonly note?: string;
}

export interface AssignWorkPayload {
  readonly requestId: string;
  readonly assignee: string;
  readonly note?: string;
}

export interface UpdateWorkProgressPayload {
  readonly requestId: string;
  readonly status: 'In Progress';
  readonly note?: string;
}

export interface ResolveWorkPayload {
  readonly requestId: string;
  readonly resolution: string;
}

export interface ForwardFreezePayload {
  readonly requestId: string;
  readonly remarks: string;
}

export interface ManagerClearanceCheckPayload {
  readonly requestId: string;
  readonly roomInspected: true;
  readonly keysReturned: true;
  readonly vacatingConfirmed: true;
  readonly note?: string;
}

// ---------------------------------------------------------------------------
// Mess & Billing Operations (Strictly View-Only for Manager/Caretaker)
// ---------------------------------------------------------------------------

export interface ManagerMessInvoiceRow {
  readonly invoiceId: string;
  readonly period: string;
  readonly studentId: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly approvedMessOffDays: number;
  readonly approvedLeaveRanges: readonly string[];
  readonly totalPayablePkr: number;
  readonly status: MessInvoiceStatus;
}

export interface ManagerMessBillingOverview {
  readonly period: string;
  readonly totalInvoices: number;
  readonly paidCount: number;
  readonly pendingVerificationCount: number;
  readonly unpaidOrOverdueCount: number;
  readonly outstandingTotalPkr: number;
  readonly rows: readonly ManagerMessInvoiceRow[];
}

// ---------------------------------------------------------------------------
// Announcements (Shared between Manager & Admin)
// ---------------------------------------------------------------------------

export type AnnouncementLifecycleState = 'Published' | 'Scheduled' | 'Expired';

export interface ManagedAnnouncement {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly scope: 'university' | 'hostel';
  readonly hostelId?: string | null;
  readonly hostelName?: string | null;
  readonly important: boolean;
  readonly publishAt: string;
  readonly expiresAt?: string | null;
  readonly authorName: string;
  readonly state: AnnouncementLifecycleState;
  readonly audienceCount?: number | null;
  readonly readCount?: number | null;
  readonly editable: boolean;
}

export interface SaveAnnouncementPayload {
  readonly id?: string;
  readonly title: string;
  readonly body: string;
  readonly scope: 'university' | 'hostel';
  readonly hostelId?: string | null;
  readonly important: boolean;
  readonly publishAt: string;
  readonly expiresAt?: string | null;
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export interface ReportBarMetric {
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly displayValue: string;
  readonly tone?: 'blue' | 'success' | 'warning' | 'danger';
}

export interface ManagerReportsOverview {
  readonly hostelName: string;
  readonly generatedDate: string;
  readonly attendanceLast7Nights: readonly ReportBarMetric[];
  readonly occupancyByFloor: readonly ReportBarMetric[];
  readonly occupancyCaption: string;
  readonly leaveBreakdown: readonly ReportBarMetric[];
  readonly complaintsAndMaintenance: readonly ReportBarMetric[];
  readonly csvSummaryRows: readonly { metric: string; value: string | number }[];
}

/**
 * Defensive frontend confidentiality guard:
 * ensures confidential complaints against the Hostel Manager never render on any Manager surface.
 */
export function isConfidentialComplaint(record: {
  type?: string;
  complaintMeta?: { confidential?: boolean };
}): boolean {
  return record.type === 'complaint' && record.complaintMeta?.confidential === true;
}
