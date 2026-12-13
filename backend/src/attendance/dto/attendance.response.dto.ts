import {
  AttendanceAttemptOutcome,
  AttendanceStatus,
  AttendanceVerificationMethod,
  StaffTitle,
} from '../../common/constants/enums';
import { AttendanceAttempt } from '../entities/attendance-attempt.entity';
import { AttendanceCorrection } from '../entities/attendance-correction.entity';
import { AttendanceRecord } from '../entities/attendance-record.entity';

export interface AttendanceCorrectionSummaryDto {
  id: string;
  previousStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  reason: string;
  correctedAt: string;
  correctedByName: string | null;
}

export interface AttendanceRecordResponseDto {
  id: string;
  studentId: string;
  student: {
    id: string;
    cmsId: string;
    fullName: string;
  };
  hostelId: string;
  hostel: {
    id: string;
    name: string;
    code: string;
  };
  attendanceDate: string;
  status: AttendanceStatus;
  verificationMethod: AttendanceVerificationMethod;
  submittedAt: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  verifiedBy: {
    id: string;
    fullName: string;
    staffTitle: StaffTitle | null;
  } | null;
  manualReason: string | null;
  correctionsCount: number;
  latestCorrection: AttendanceCorrectionSummaryDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceAttemptResponseDto {
  id: string;
  attendanceDate: string;
  attemptNumber: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  outcome: AttendanceAttemptOutcome;
  failureMessage: string | null;
  attemptedAt: string;
}

export interface TodayAttendanceResponseDto {
  attendanceDate: string;
  window: {
    windowStartTime: string;
    windowEndTime: string;
    timezone: string;
    isWindowOpen: boolean;
    gpsAccuracyThresholdMeters: number;
    maxGpsAttempts: number;
  };
  attemptsUsed: number;
  attemptsRemaining: number;
  manualVerificationRecommended: boolean;
  record: AttendanceRecordResponseDto | null;
  attempts: AttendanceAttemptResponseDto[];
}

export interface AttendanceHistoryResponseDto {
  month: number;
  year: number;
  timezone: string;
  summary: {
    totalPresentGps: number;
    totalPresentManual: number;
    totalAbsent: number;
    derivedUnrecordedPastDays: number;
    totalOnLeave: number;
    attendancePercentage: number;
  };
  records: AttendanceRecordResponseDto[];
}

export interface AttendanceExceptionResponseDto {
  id: string;
  studentId: string;
  student: {
    id: string;
    cmsId: string;
    fullName: string;
  };
  hostelId: string | null;
  hostel: {
    id: string;
    name: string;
    code: string;
  } | null;
  attendanceDate: string;
  attemptNumber: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  outcome: AttendanceAttemptOutcome;
  failureMessage: string | null;
  attemptedAt: string;
  isResolvedManually: boolean;
  currentAttendanceStatus: AttendanceStatus | null;
}

export function toAttendanceAttemptResponseDto(
  attempt: AttendanceAttempt,
): AttendanceAttemptResponseDto {
  return {
    id: attempt.id,
    attendanceDate: attempt.attendanceDate,
    attemptNumber: attempt.attemptNumber,
    latitude: attempt.latitude,
    longitude: attempt.longitude,
    accuracyMeters: attempt.accuracyMeters,
    outcome: attempt.outcome,
    failureMessage: attempt.failureMessage ?? null,
    attemptedAt: attempt.attemptedAt.toISOString(),
  };
}

export function toAttendanceRecordResponseDto(
  record: AttendanceRecord,
  correctionsCount = 0,
  latestCorrection: AttendanceCorrection | null = null,
): AttendanceRecordResponseDto {
  return {
    id: record.id,
    studentId: record.studentId,
    student: {
      id: record.student?.id ?? record.studentId,
      cmsId: record.student?.cmsId ?? '',
      fullName: record.student?.user?.fullName ?? '',
    },
    hostelId: record.hostelId,
    hostel: {
      id: record.hostel?.id ?? record.hostelId,
      name: record.hostel?.name ?? '',
      code: record.hostel?.code ?? '',
    },
    attendanceDate: record.attendanceDate,
    status: record.status,
    verificationMethod: record.verificationMethod,
    submittedAt: record.submittedAt.toISOString(),
    latitude: record.latitude ?? null,
    longitude: record.longitude ?? null,
    accuracyMeters: record.accuracyMeters ?? null,
    verifiedBy: record.verifiedByUser
      ? {
          id: record.verifiedByUser.id,
          fullName: record.verifiedByUser.fullName,
          staffTitle: record.verifiedByUser.staffTitle ?? null,
        }
      : null,
    manualReason: record.manualReason ?? null,
    correctionsCount,
    latestCorrection: latestCorrection
      ? {
          id: latestCorrection.id,
          previousStatus: latestCorrection.previousStatus,
          newStatus: latestCorrection.newStatus,
          reason: latestCorrection.reason,
          correctedAt: latestCorrection.createdAt.toISOString(),
          correctedByName: latestCorrection.correctedByUser?.fullName ?? null,
        }
      : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
