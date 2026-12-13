import {
  DayOfWeek,
  LateFineMode,
  MealType,
  MessFeedbackCategory,
  MessFeedbackStatus,
  StaffTitle,
} from '../../common/constants/enums';
import { MessFeedback } from '../entities/mess-feedback.entity';
import { MessMenu } from '../entities/mess-menu.entity';

export interface LateFineStageResponseDto {
  stage: number;
  daysAfterDueDate: number;
  percentage: number;
}

export interface MessConfigResponseDto {
  monthlyRatePkr: string;
  referenceDaysPerMonth: number;
  maxMessOffDaysPerMonth: number;
  defaultDueDayOfMonth: number;
  lateFineMode: LateFineMode;
  lateFineStages: LateFineStageResponseDto[];
  effectiveFrom: string;
  updatedAt: string;
}

export interface MessMenuItemDto {
  id: string;
  dayOfWeek: DayOfWeek;
  mealType: MealType;
  startTime: string;
  endTime: string;
  items: string[];
  notes: string | null;
  updatedAt: string;
}

export interface HostelMessMenuResponseDto {
  hostel: {
    id: string;
    name: string;
    code: string;
  };
  todayDayOfWeek: DayOfWeek;
  todayMenu: MessMenuItemDto[];
  weeklyMenu: Record<DayOfWeek, MessMenuItemDto[]>;
}

export interface MessFeedbackResponseDto {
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
  mealDate: string;
  mealType: MealType;
  category: MessFeedbackCategory;
  rating: number;
  comment: string | null;
  status: MessFeedbackStatus;
  reviewedBy: {
    id: string;
    fullName: string;
    staffTitle: StaffTitle | null;
  } | null;
  reviewedAt: string | null;
  staffRemarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toMessMenuItemDto(menu: MessMenu): MessMenuItemDto {
  return {
    id: menu.id,
    dayOfWeek: menu.dayOfWeek,
    mealType: menu.mealType,
    startTime: menu.startTime,
    endTime: menu.endTime,
    items: menu.items,
    notes: menu.notes ?? null,
    updatedAt: menu.updatedAt.toISOString(),
  };
}

export function toMessFeedbackResponseDto(
  feedback: MessFeedback,
): MessFeedbackResponseDto {
  return {
    id: feedback.id,
    studentId: feedback.studentId,
    student: {
      id: feedback.student?.id ?? feedback.studentId,
      cmsId: feedback.student?.cmsId ?? '',
      fullName: feedback.student?.user?.fullName ?? '',
    },
    hostelId: feedback.hostelId,
    hostel: {
      id: feedback.hostel?.id ?? feedback.hostelId,
      name: feedback.hostel?.name ?? '',
      code: feedback.hostel?.code ?? '',
    },
    mealDate: feedback.mealDate,
    mealType: feedback.mealType,
    category: feedback.category,
    rating: feedback.rating,
    comment: feedback.comment ?? null,
    status: feedback.status,
    reviewedBy: feedback.reviewedByUser
      ? {
          id: feedback.reviewedByUser.id,
          fullName: feedback.reviewedByUser.fullName,
          staffTitle: feedback.reviewedByUser.staffTitle ?? null,
        }
      : null,
    reviewedAt: feedback.reviewedAt ? feedback.reviewedAt.toISOString() : null,
    staffRemarks: feedback.staffRemarks ?? null,
    createdAt: feedback.createdAt.toISOString(),
    updatedAt: feedback.updatedAt.toISOString(),
  };
}
