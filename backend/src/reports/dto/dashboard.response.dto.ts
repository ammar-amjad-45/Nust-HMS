import {
  AnnouncementPriority,
  AnnouncementScope,
  AttendanceStatus,
  Gender,
  InvoiceStatus,
  ResidencyStatus,
} from '../../common/constants/enums';

export interface UnifiedStudentRequestItemDto {
  id: string;
  module:
    | 'LEAVE'
    | 'MAINTENANCE'
    | 'VISITOR'
    | 'VEHICLE'
    | 'COMPLAINT'
    | 'SEMESTER_FREEZE'
    | 'CLEARANCE';
  referenceCode: string;
  title: string;
  status: string;
  createdAt: string;
}

export interface StudentDashboardResponseDto {
  profile: {
    studentId: string;
    cmsId: string;
    fullName: string;
    residencyStatus: ResidencyStatus;
    hostel: {
      id: string;
      name: string;
      code: string;
    } | null;
    currentRoom: {
      floorNumber: number;
      roomNumber: string;
      bedLabel: string;
    } | null;
  };
  attendanceToday: {
    attendanceDate: string;
    isWindowOpen: boolean;
    windowStartTime: string;
    windowEndTime: string;
    status: AttendanceStatus | null;
    attemptsUsed: number;
    attemptsRemaining: number;
  };
  messBilling: {
    currentInvoice: {
      id: string;
      challanNumber: string;
      billingMonth: string;
      status: InvoiceStatus;
      dueDate: string;
      totalPayable: string;
    } | null;
    totalOutstandingPkr: string;
    unpaidCount: number;
  };
  unreadNotificationsCount: number;
  activeAnnouncements: Array<{
    id: string;
    title: string;
    body: string;
    scope: AnnouncementScope;
    priority: AnnouncementPriority;
    publishedAt: string;
  }>;
  myRequests: {
    pendingCounts: {
      leaves: number;
      maintenance: number;
      visitors: number;
      vehicles: number;
      complaints: number;
      semesterFreezes: number;
      clearance: number;
    };
    recentRequests: UnifiedStudentRequestItemDto[];
  };
}

export interface ManagerDashboardResponseDto {
  hostel: {
    id: string;
    name: string;
    code: string;
    genderType: Gender;
  };
  occupancy: {
    totalStudents: number;
    activeStudents: number;
    pendingAllocationsCount: number;
    totalRooms: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    occupancyRatePercentage: number;
  };
  attendanceToday: {
    attendanceDate: string;
    presentGps: number;
    presentManual: number;
    absent: number;
    onLeave: number;
    unresolvedExceptionsCount: number;
  };
  pendingQueues: {
    leavesPending: number;
    leaveCancellationsPending: number;
    leaveExtensionsPending: number;
    overdueLeavesCount: number;
    maintenancePending: number;
    maintenanceInProgress: number;
    visitorsPending: number;
    vehiclesPending: number;
    routineComplaintsOpen: number;
    semesterFreezesPendingReview: number;
    clearancesPendingHostelStage: number;
  };
  messBilling: {
    unpaidInvoicesCount: number;
    pendingVerificationCount: number;
    totalOutstandingPkr: string;
    discrepancyInvoicesCount: number;
  };
  unreadNotificationsCount: number;
}

export interface AdminDashboardResponseDto {
  hostels: {
    totalHostels: number;
    activeHostels: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    occupancyRatePercentage: number;
  };
  students: {
    totalStudents: number;
    active: number;
    pendingAllocation: number;
    frozen: number;
    cleared: number;
  };
  attendanceToday: {
    attendanceDate: string;
    presentGps: number;
    presentManual: number;
    absent: number;
    onLeave: number;
    unresolvedExceptionsCount: number;
  };
  messBilling: {
    unpaidInvoicesCount: number;
    pendingVerificationCount: number;
    paidInvoicesCount: number;
    totalOutstandingPkr: string;
    totalCollectedPkr: string;
  };
  adminActionQueues: {
    confidentialGrievancesOpen: number;
    semesterFreezesForwardedToDD: number;
    clearancesPendingMessStage: number;
    clearancesPendingFeeStage: number;
  };
  recentAuditLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    actorRole: string | null;
    hostelId: string | null;
    createdAt: string;
  }>;
}
