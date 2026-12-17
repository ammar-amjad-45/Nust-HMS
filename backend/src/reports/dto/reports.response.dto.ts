import {
  ClearanceStatus,
  ComplaintCategory,
  ComplaintStatus,
  Gender,
  LeaveStatus,
  MaintenanceCategory,
  ResidencyStatus,
  SemesterFreezeStatus,
} from '../../common/constants/enums';

export interface HostelOccupancySummaryDto {
  hostelId: string;
  hostelName: string;
  hostelCode: string;
  totalFloors: number;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  maintenanceBeds: number;
  occupancyRatePercentage: number;
  pendingAllocationsCount: number;
}

export interface OccupancyReportResponseDto {
  hostels: HostelOccupancySummaryDto[];
  totals: {
    totalFloors: number;
    totalRooms: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    maintenanceBeds: number;
    occupancyRatePercentage: number;
    pendingAllocationsCount: number;
  };
}

export interface DailyAttendanceBreakdownDto {
  attendanceDate: string;
  presentGps: number;
  presentManual: number;
  absent: number;
  onLeave: number;
  totalRecords: number;
}

export interface AttendanceReportResponseDto {
  hostelId: string | null;
  fromDate: string;
  toDate: string;
  summary: {
    presentGps: number;
    presentManual: number;
    absent: number;
    onLeave: number;
    totalRecords: number;
    failedAttemptsCount: number;
    correctionsCount: number;
  };
  dailyBreakdown: DailyAttendanceBreakdownDto[];
}

export interface HostelMessBillingSummaryDto {
  hostelId: string;
  hostelName: string;
  hostelCode: string;
  invoiceCount: number;
  unpaidCount: number;
  pendingVerificationCount: number;
  paidCount: number;
  totalBilledPkr: string;
  totalCollectedPkr: string;
  totalOutstandingPkr: string;
  discrepancyInvoicesCount: number;
}

export interface MessBillingReportResponseDto {
  hostelId: string | null;
  billingMonth: string | null;
  invoiceCount: number;
  statusCounts: {
    unpaid: number;
    pendingVerification: number;
    paid: number;
  };
  totalBaseMessPkr: string;
  totalMessOffDeductionsPkr: string;
  totalAdjustmentsPkr: string;
  totalLateFinesPkr: string;
  totalBilledPkr: string;
  totalCollectedPkr: string;
  totalOutstandingPkr: string;
  discrepancyInvoicesCount: number;
  byHostel: HostelMessBillingSummaryDto[];
}

export interface MaintenanceCategoryBreakdownDto {
  category: MaintenanceCategory;
  count: number;
  pendingCount: number;
  completedCount: number;
}

export interface MaintenanceReportResponseDto {
  hostelId: string | null;
  fromDate: string | null;
  toDate: string | null;
  totalRequests: number;
  statusCounts: {
    pending: number;
    assigned: number;
    inProgress: number;
    completed: number;
  };
  confirmedResolutionCount: number;
  reopenedTotalCount: number;
  averageResolutionHours: number | null;
  byCategory: MaintenanceCategoryBreakdownDto[];
}

export interface StudentsReportResponseDto {
  hostelId: string | null;
  totalStudents: number;
  byResidencyStatus: Record<ResidencyStatus, number>;
  byGender: Record<Gender, number>;
  byHostel: Array<{
    hostelId: string | null;
    hostelName: string;
    hostelCode: string | null;
    totalStudents: number;
    activeStudents: number;
    pendingAllocationCount: number;
    frozenCount: number;
    clearedCount: number;
  }>;
  topSchools: Array<{ school: string; count: number }>;
}

export interface LeaveReportResponseDto {
  hostelId: string | null;
  fromDate: string | null;
  toDate: string | null;
  totalRequests: number;
  byStatus: Record<LeaveStatus, number>;
  overdueCount: number;
  earlyReturnCount: number;
  extensionRequestsCount: number;
}

export interface ComplaintsReportResponseDto {
  hostelId: string | null;
  fromDate: string | null;
  toDate: string | null;
  confidentialExcluded: boolean;
  totalComplaints: number;
  byStatus: Record<ComplaintStatus, number>;
  byCategory: Record<ComplaintCategory, number>;
}

export interface ClearanceReportResponseDto {
  hostelId: string | null;
  totalClearanceRequests: number;
  byClearanceStatus: Record<ClearanceStatus, number>;
  totalDamageChargesPkr: string;
  totalSecurityRefundsPkr: string;
  totalFreezeRequests: number;
  byFreezeStatus: Record<SemesterFreezeStatus, number>;
}
