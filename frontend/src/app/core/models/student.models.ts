import { AttendanceSessionState } from '../../shared/components/attendance-card/attendance-card.component';

/**
 * Domain models for the Student Portal (`/student/*`).
 *
 * Contract notes:
 * - `StudentMeResponse` aligns to Backend Contract 01 (`GET /api/v1/students/me`).
 * - Sub-resource contracts not yet finalized by Person 2 are typed defensively as
 *   API-ready integration interfaces and clearly documented in `StudentPortalService`.
 */

// ---------------------------------------------------------------------------
// Student Identity & Profile
// ---------------------------------------------------------------------------

export type StudentResidencyStatus =
  | 'Active'
  | 'Pending allocation'
  | 'Not assigned'
  | 'On Leave'
  | 'Frozen'
  | 'Cleared'
  | 'Suspended';

export interface StudentProfile {
  readonly id: string;
  readonly cmsId: string;
  readonly fullName: string;
  readonly dateOfBirth?: string | null;
  readonly gender?: string | null;
  readonly cnic?: string | null;
  readonly school?: string | null;
  readonly department?: string | null;
  readonly program?: string | null;
  readonly semester?: number | null;
  readonly batch?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly homeAddress?: string | null;
  readonly permanentAddress?: string | null;
  readonly emergencyContactName?: string | null;
  readonly emergencyContactPhone?: string | null;
  readonly guardianName?: string | null;
  readonly guardianRelation?: string | null;
  readonly guardianPhone?: string | null;
  readonly guardianAddress?: string | null;
  readonly residencyStatus: StudentResidencyStatus;
  readonly assignedHostelId?: string | null;
  readonly assignedHostelName?: string | null;
  readonly floor?: string | null;
  readonly roomNumber?: string | null;
  readonly bedLabel?: string | null;
  readonly allocatedOn?: string | null;
}

export type ProfileCorrectionCategory = 'ordinary' | 'sensitive';
export type ProfileCorrectionReviewer = 'Hostel Manager' | 'System Admin';

export interface ProfileCorrectionFieldDef {
  readonly key: keyof StudentProfile;
  readonly label: string;
  readonly group: 'Personal' | 'Academic' | 'Contact' | 'Guardian';
  readonly category: ProfileCorrectionCategory;
  readonly reviewer: ProfileCorrectionReviewer;
}

/**
 * Finalized NUST HMS profile correction permissions:
 * - Ordinary contact/guardian corrections -> Hostel Manager review & approval/rejection.
 * - Sensitive academic/identity corrections -> System Admin review & approval/rejection.
 * - CMS ID is never editable.
 */
export const PROFILE_CORRECTION_FIELDS: readonly ProfileCorrectionFieldDef[] = [
  // Sensitive identity & academic fields -> System Admin
  {
    key: 'fullName',
    label: 'Full name',
    group: 'Personal',
    category: 'sensitive',
    reviewer: 'System Admin',
  },
  {
    key: 'dateOfBirth',
    label: 'Date of birth',
    group: 'Personal',
    category: 'sensitive',
    reviewer: 'System Admin',
  },
  {
    key: 'school',
    label: 'School',
    group: 'Academic',
    category: 'sensitive',
    reviewer: 'System Admin',
  },
  {
    key: 'department',
    label: 'Department',
    group: 'Academic',
    category: 'sensitive',
    reviewer: 'System Admin',
  },
  {
    key: 'program',
    label: 'Programme',
    group: 'Academic',
    category: 'sensitive',
    reviewer: 'System Admin',
  },
  {
    key: 'semester',
    label: 'Semester',
    group: 'Academic',
    category: 'sensitive',
    reviewer: 'System Admin',
  },
  // Ordinary contact & guardian fields -> Hostel Manager
  {
    key: 'email',
    label: 'Email address',
    group: 'Contact',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
  {
    key: 'phone',
    label: 'Phone number',
    group: 'Contact',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
  {
    key: 'homeAddress',
    label: 'Present / Home address',
    group: 'Contact',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
  {
    key: 'permanentAddress',
    label: 'Permanent address',
    group: 'Contact',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
  {
    key: 'guardianName',
    label: 'Guardian name',
    group: 'Guardian',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
  {
    key: 'guardianRelation',
    label: 'Guardian relationship',
    group: 'Guardian',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
  {
    key: 'guardianPhone',
    label: 'Guardian phone',
    group: 'Guardian',
    category: 'ordinary',
    reviewer: 'Hostel Manager',
  },
];

export interface CreateProfileCorrectionPayload {
  readonly fieldKey: string;
  readonly fieldLabel: string;
  readonly correctionCategory: ProfileCorrectionCategory;
  readonly assignedReviewer: ProfileCorrectionReviewer;
  readonly currentValue: string;
  readonly requestedValue: string;
  readonly reason: string;
  readonly attachments: readonly SelectedFileAttachment[];
}

// ---------------------------------------------------------------------------
// My Room (Read-only, Floor only — no Block)
// ---------------------------------------------------------------------------

export interface RoommateSummary {
  readonly id: string;
  readonly fullName: string;
  readonly bedLabel: string;
  readonly program?: string | null;
}

export interface AllocationHistoryEntry {
  readonly timestamp: string;
  readonly action: string;
  readonly actor: string;
  readonly role?: string;
  readonly fromBed?: string | null;
  readonly toBed?: string | null;
  readonly note?: string | null;
}

export interface StudentRoomDetails {
  readonly residencyStatus: StudentResidencyStatus;
  readonly hostelId?: string | null;
  readonly hostelName?: string | null;
  readonly floor?: string | null;
  readonly roomNumber?: string | null;
  readonly bedLabel?: string | null;
  readonly roomCapacity?: number | null;
  readonly allocatedOn?: string | null;
  readonly hostelManagerName?: string | null;
  readonly roommates: readonly RoommateSummary[];
  readonly history: readonly AllocationHistoryEntry[];
}

// ---------------------------------------------------------------------------
// Attendance (Finalized 5 statuses, separate exception reasons/flags & Needs Review indicator)
// ---------------------------------------------------------------------------

/**
 * Five finalized student attendance statuses.
 * - `Absent` is displayed ONLY when supplied by an authoritative backend record.
 * - `Exception` is NOT an attendance status; GPS failures, boundary mismatches, and
 *   other attendance problems are represented via `exceptionReason` / `exceptionMessage`
 *   flags alongside a separate `needsReview` review indicator.
 * - `Not Expected` is intentionally excluded (not finalized).
 */
export type StudentAttendanceStatus =
  | 'Present'
  | 'Manually Verified'
  | 'On Leave'
  | 'Absent'
  | 'Not Marked';

export type AttendanceExceptionReason =
  | 'GPS_ACCURACY_TOO_LOW'
  | 'OUTSIDE_HOSTEL_BOUNDARY'
  | 'GPS_TIMEOUT'
  | 'PERMISSION_DENIED'
  | 'MAX_ATTEMPTS_EXCEEDED'
  | 'OTHER';

export interface AttendanceAttemptRecord {
  readonly attemptNumber: number;
  readonly timestamp: string;
  readonly verified: boolean;
  readonly resultLabel: string;
  readonly accuracyMeters?: number | null;
  readonly exceptionReason?: AttendanceExceptionReason | null;
  readonly countedTowardsLimit: boolean;
}

export interface StudentNightAttendance {
  readonly date: string; // YYYY-MM-DD
  readonly status: StudentAttendanceStatus;
  /** Separate review indicator (never conflated with attendance session or record status). */
  readonly needsReview: boolean;
  readonly exceptionReason?: AttendanceExceptionReason | null;
  readonly exceptionMessage?: string | null;
  readonly method?: 'GPS' | 'Manual' | null;
  readonly verifiedAt?: string | null;
  readonly verifiedBy?: string | null;
  readonly accuracyMeters?: number | null;
  readonly manualReason?: string | null;
  readonly attemptsUsed: number;
  readonly maxAttemptsPerSubmission: number;
  readonly attempts: readonly AttendanceAttemptRecord[];
}

export interface AttendanceSessionInfo {
  readonly state: AttendanceSessionState;
  readonly windowStartLabel: string; // e.g. '10:30 PM'
  readonly windowEndLabel: string; // e.g. '11:30 PM'
  readonly accuracyThresholdMeters: number; // 50
  readonly maxAttemptsPerSubmission: number; // 3
  readonly canSubmitNow: boolean;
}

export interface StudentAttendanceCalendarDay {
  readonly date: string; // YYYY-MM-DD
  readonly status: StudentAttendanceStatus;
  readonly needsReview: boolean;
  readonly exceptionReason?: AttendanceExceptionReason | null;
  readonly exceptionMessage?: string | null;
}

export interface StudentMonthlyAttendanceSummary {
  readonly period: string; // YYYY-MM
  readonly presentCount: number;
  readonly manuallyVerifiedCount: number;
  readonly onLeaveCount: number;
  readonly absentCount: number;
  /** Backend-derived unrecorded past days included in authoritative `totalAbsent` (Contract 03 / P4). */
  readonly derivedUnrecordedPastDays?: number;
  readonly notMarkedCount: number;
  /** Separate count of days flagged with an exception reason or review indicator (not an attendance status). */
  readonly flaggedForReviewCount?: number;
  readonly days: readonly StudentAttendanceCalendarDay[];
}

export interface StudentAttendanceOverview {
  readonly hostelAssigned: boolean;
  readonly roomAllocated: boolean;
  readonly hostelName?: string | null;
  readonly hostelManagerName?: string | null;
  readonly session: AttendanceSessionInfo;
  readonly tonight: StudentNightAttendance | null;
  readonly recentRecords: readonly StudentNightAttendance[];
}

export interface SubmitAttendanceGpsPayload {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMeters: number;
  readonly capturedAt: string;
  readonly attemptNumber: number;
}

export interface AttendanceMapFix {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyMeters: number;
  readonly capturedAt: string;
}

export interface StudentHostelGeofence {
  readonly hostelId: string;
  readonly hostelName: string;
  readonly hostelCode: string;
  readonly isActive: boolean;
  /** Outer and optional inner GeoJSON Polygon rings in `[longitude, latitude]` order. */
  readonly coordinates: readonly (readonly (readonly [number, number])[])[];
}

// ---------------------------------------------------------------------------
// Mess & Billing (Backend-authoritative amounts; NO proof/screenshot uploads)
// ---------------------------------------------------------------------------

export type MessInvoiceStatus = 'Unpaid' | 'Overdue' | 'Pending Verification' | 'Paid';

export interface MessInvoiceFine {
  readonly label: string;
  readonly amountPkr: number;
}

export interface MessInvoicePayment {
  readonly channel: '1BILL' | 'Bank deposit';
  readonly transactionReference: string;
  readonly paidOn: string;
  readonly amountPkr: number;
  readonly submittedAt?: string | null;
  readonly verifiedOn?: string | null;
  readonly verifiedByDepartment?: string | null;
}

export interface MessInvoice {
  readonly id: string;
  readonly period: string; // YYYY-MM
  readonly billingPeriodLabel: string;
  readonly issuedOn: string;
  readonly dueOn: string;
  readonly oneBillReference: string;
  readonly status: MessInvoiceStatus;
  /** Backend-authoritative billing figures — frontend never recalculates these independently. */
  readonly baseMessChargesPkr: number;
  readonly billedDays: number;
  readonly approvedMessOffDays: number;
  readonly messOffDeductionPkr: number;
  readonly fines: readonly MessInvoiceFine[];
  readonly totalPayablePkr: number;
  readonly payment?: MessInvoicePayment | null;
  readonly rejectionNote?: string | null;
}

export interface MessBillingOverview {
  readonly currentInvoice: MessInvoice | null;
  readonly invoiceHistory: readonly MessInvoice[];
  readonly maxMessOffDaysPerMonth: number; // 12
}

/**
 * Student payment submission accepts payment reference details ONLY.
 * Student proof or screenshot uploads are intentionally excluded per finalized policy.
 */
export interface SubmitPaymentReferencePayload {
  readonly invoiceId: string;
  readonly channel: '1BILL' | 'Bank deposit';
  readonly transactionReference: string;
  readonly paidOn: string;
  readonly amountPkr: number;
}

// ---------------------------------------------------------------------------
// Mess Menu & Feedback
// ---------------------------------------------------------------------------

export type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner';

export interface MessMealTiming {
  readonly meal: MealSlot;
  readonly timeRangeLabel: string;
}

export interface MessMenuDay {
  readonly dayOfWeek:
    | 'Monday'
    | 'Tuesday'
    | 'Wednesday'
    | 'Thursday'
    | 'Friday'
    | 'Saturday'
    | 'Sunday';
  readonly breakfast: string;
  readonly lunch: string;
  readonly dinner: string;
}

export interface MealFeedbackRecord {
  readonly id: string;
  readonly date: string;
  readonly meal: MealSlot;
  readonly rating: number;
  readonly comment?: string | null;
  readonly createdAt: string;
}

export interface MessMenuOverview {
  readonly timings: readonly MessMealTiming[];
  readonly weeklyMenu: readonly MessMenuDay[];
  readonly myFeedback: readonly MealFeedbackRecord[];
}

export interface CreateMealFeedbackPayload {
  readonly date: string;
  readonly meal: MealSlot;
  readonly rating: number;
  readonly comment?: string;
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

export interface StudentAnnouncement {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly scope: 'university' | 'hostel';
  readonly hostelName?: string | null;
  readonly important: boolean;
  readonly publishedAt: string;
  readonly expiresAt?: string | null;
  readonly authorName: string;
  readonly read: boolean;
}

// ---------------------------------------------------------------------------
// Shared Student Request Records (All 8 request types)
// ---------------------------------------------------------------------------

export type StudentRequestType =
  | 'leave'
  | 'visitor'
  | 'vehicle'
  | 'maintenance'
  | 'complaint'
  | 'correction'
  | 'freeze'
  | 'clearance';

export const STUDENT_REQUEST_TYPE_LABEL: Readonly<Record<StudentRequestType, string>> = {
  leave: 'Leave & Out-pass',
  visitor: 'Visitor',
  vehicle: 'Vehicle',
  maintenance: 'Maintenance',
  complaint: 'Complaint',
  correction: 'Profile correction',
  freeze: 'Semester Freeze',
  clearance: 'Hostel Clearance',
};

export const STUDENT_REQUEST_TYPE_ROUTE: Readonly<Record<StudentRequestType, string>> = {
  leave: '/student/leave',
  visitor: '/student/visitors',
  vehicle: '/student/vehicles',
  maintenance: '/student/maintenance',
  complaint: '/student/complaints',
  correction: '/student/profile',
  freeze: '/student/freeze',
  clearance: '/student/clearance',
};

export interface SelectedFileAttachment {
  readonly name: string;
  readonly sizeBytes: number;
  readonly mimeType: string;
  readonly file?: File;
}

export interface StudentRequestAttachment {
  readonly id?: string;
  readonly name: string;
  readonly url?: string;
}

export interface StudentRequestTimelineEntry {
  readonly timestamp: string;
  readonly actor: string;
  readonly role?: string;
  readonly text: string;
  readonly note?: string;
}

export interface ClearanceCheckRecord {
  readonly department: 'Hostel Manager' | 'Mess Department' | 'Accounts Department';
  readonly label: string;
  readonly status: 'Pending' | 'Approved' | 'Not cleared';
  readonly decidedBy?: string | null;
  readonly decidedAt?: string | null;
  readonly note?: string | null;
}

export interface StudentRequestFieldItem {
  readonly label: string;
  readonly value: string;
  readonly attachments?: readonly StudentRequestAttachment[];
}

export interface LeaveExtensionInfo {
  readonly newReturnDate: string;
  readonly status: 'Pending' | 'Approved' | 'Rejected';
  readonly reason?: string | null;
}

export interface EarlyReturnInfo {
  readonly reportedDate: string;
  readonly note?: string | null;
}

export interface StudentRequestRecord {
  readonly id: string;
  readonly referenceCode?: string | null;
  readonly issueSnippet?: string | null;
  readonly type: StudentRequestType;
  readonly summary: string;
  readonly status: string;
  readonly isOpen: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly latestUpdateText: string;
  readonly fields: readonly StudentRequestFieldItem[];
  readonly timeline: readonly StudentRequestTimelineEntry[];
  // Optional type-specific metadata used for conditional student actions & trackers
  readonly leaveMeta?: {
    readonly departureDate: string;
    readonly returnDate: string;
    readonly canCancelImmediately: boolean;
    readonly canRequestCancellation: boolean;
    readonly canRequestExtension: boolean;
    readonly canReportEarlyReturn: boolean;
    readonly extension?: LeaveExtensionInfo | null;
    readonly earlyReturn?: EarlyReturnInfo | null;
  };
  readonly correctionMeta?: {
    readonly fieldLabel: string;
    readonly requestedValue: string;
    readonly correctionCategory: ProfileCorrectionCategory;
    readonly assignedReviewer: ProfileCorrectionReviewer;
    readonly reviewerRemarks?: string | null;
  };
  readonly clearanceMeta?: {
    readonly vacateDate: string;
    readonly reason: string;
    readonly certificateReference?: string | null;
    readonly checks: readonly ClearanceCheckRecord[];
  };
  readonly complaintMeta?: {
    readonly confidential: boolean;
  };
}

// Create Request Payloads
export interface CreateLeaveRequestPayload {
  readonly departureDate: string;
  readonly returnDate: string;
  readonly destination: string;
  readonly reason: string;
  readonly attachments: readonly SelectedFileAttachment[];
}

export interface LeaveCancellationPayload {
  readonly requestId: string;
  readonly reason: string;
}

export interface LeaveExtensionPayload {
  readonly requestId: string;
  readonly newReturnDate: string;
  readonly reason: string;
}

export interface LeaveEarlyReturnPayload {
  readonly requestId: string;
  readonly returnDate: string;
  readonly note?: string;
}

export interface CreateVisitorRequestPayload {
  readonly visitorName: string;
  readonly visitorCnic: string;
  readonly visitorPhone: string;
  readonly relationship: string;
  readonly visitDate: string;
  readonly expectedArrivalTime: string;
  readonly purpose: string;
}

export interface CreateVehicleRequestPayload {
  readonly vehicleType: 'Motorcycle' | 'Car' | 'Bicycle' | 'Other';
  readonly registrationNumber: string;
  readonly makeAndModel: string;
  readonly colour: string;
  readonly ownershipInfo: string;
  readonly engineNumber?: string;
  readonly chassisNumber?: string;
  readonly drivingLicenceNumber?: string;
  readonly supportingInfo?: string;
  readonly attachments: readonly SelectedFileAttachment[];
}

export interface CreateMaintenanceRequestPayload {
  readonly category: string;
  readonly location: string;
  readonly description: string;
  readonly photos: readonly SelectedFileAttachment[];
}

export interface CreateComplaintRequestPayload {
  readonly route: 'hostel' | 'manager';
  readonly confidential: boolean;
  readonly category: string;
  readonly subject: string;
  readonly description: string;
  readonly attachments: readonly SelectedFileAttachment[];
}

export interface CreateFreezeRequestPayload {
  readonly semester?: string;
  readonly leavingDate: string;
  readonly expectedRejoinDate: string;
  readonly reason: string;
  readonly attachments: readonly SelectedFileAttachment[];
}

export interface CreateClearanceRequestPayload {
  readonly vacateDate: string;
  readonly reason: string;
  readonly bedReleaseAcknowledged: boolean;
}

// ---------------------------------------------------------------------------
// Dashboard Aggregate
// ---------------------------------------------------------------------------

export interface StudentDashboardOverview {
  readonly profile: StudentProfile | null;
  readonly attendance: StudentAttendanceOverview | null;
  readonly currentInvoice: MessInvoice | null;
  readonly openRequests: readonly StudentRequestRecord[];
  readonly importantAnnouncements: readonly StudentAnnouncement[];
}
