import {
  Gender,
  ProfileScope,
  ResidencyStatus,
  RoomType,
} from '../../common/constants/enums';
import { RoomAllocation } from '../../rooms/entities/room-allocation.entity';
import { Student } from '../entities/student.entity';

export interface StudentPersonalDto {
  fullName: string;
  cmsId: string;
  photoUrl: string | null;
  dateOfBirth?: string | null;
  gender: Gender;
}

export interface StudentAcademicDto {
  school: string;
  department: string;
  degree: string;
  semester: number;
}

export interface StudentContactDto {
  phone: string;
  email: string;
  permanentAddress?: string;
  presentAddress?: string;
}

export interface StudentGuardianDto {
  name: string;
  contactNumber: string;
  relationship: string;
}

export interface StudentRoomAllocationSummaryDto {
  allocationId: string;
  floorNumber: number;
  floorLabel: string;
  roomNumber: string;
  roomType: RoomType;
  bedLabel: string;
  allocatedAt: string;
}

export interface StudentHostelDto {
  hostelId: string | null;
  hostelName: string | null;
  hostelCode: string | null;
  joiningDate: string | null;
  roomAllocation: StudentRoomAllocationSummaryDto | null;
}

export interface StudentProfileResponseDto {
  profileScope: ProfileScope;
  id: string;
  userId: string;
  residencyStatus: ResidencyStatus;
  personal: StudentPersonalDto;
  academic: StudentAcademicDto;
  contact: StudentContactDto;
  guardian: StudentGuardianDto;
  hostel: StudentHostelDto;
  createdAt: string;
  updatedAt: string;
}

export function toStudentProfileResponseDto(
  student: Student,
  activeAllocation: RoomAllocation | null = null,
  scope: ProfileScope = ProfileScope.FULL,
): StudentProfileResponseDto {
  const roomAllocation: StudentRoomAllocationSummaryDto | null =
    activeAllocation &&
    student.residencyStatus !== ResidencyStatus.PENDING_ALLOCATION &&
    activeAllocation.room
      ? {
          allocationId: activeAllocation.id,
          floorNumber: activeAllocation.floor?.floorNumber ?? 0,
          floorLabel: activeAllocation.floor?.label ?? '',
          roomNumber: activeAllocation.room.roomNumber,
          roomType: activeAllocation.room.roomType,
          bedLabel: activeAllocation.bed?.bedLabel ?? '',
          allocatedAt: activeAllocation.allocatedAt.toISOString(),
        }
      : null;

  const personal: StudentPersonalDto =
    scope === ProfileScope.OPERATIONAL
      ? {
          fullName: student.user?.fullName ?? '',
          cmsId: student.cmsId,
          photoUrl: student.photoUrl ?? null,
          gender: student.gender,
        }
      : {
          fullName: student.user?.fullName ?? '',
          cmsId: student.cmsId,
          photoUrl: student.photoUrl ?? null,
          dateOfBirth: student.dateOfBirth ?? null,
          gender: student.gender,
        };

  const contact: StudentContactDto =
    scope === ProfileScope.OPERATIONAL
      ? {
          phone: student.phone,
          email: student.email,
        }
      : {
          phone: student.phone,
          email: student.email,
          permanentAddress: student.permanentAddress,
          presentAddress: student.presentAddress,
        };

  return {
    profileScope: scope,
    id: student.id,
    userId: student.userId,
    residencyStatus: student.residencyStatus,
    personal,
    academic: {
      school: student.school,
      department: student.department,
      degree: student.degree,
      semester: student.semester,
    },
    contact,
    guardian: {
      name: student.guardianName,
      contactNumber: student.guardianContact,
      relationship: student.guardianRelationship,
    },
    hostel: {
      hostelId: student.hostel?.id ?? null,
      hostelName: student.hostel?.name ?? null,
      hostelCode: student.hostel?.code ?? null,
      joiningDate: student.joiningDate ?? null,
      roomAllocation,
    },
    createdAt: student.createdAt.toISOString(),
    updatedAt: student.updatedAt.toISOString(),
  };
}
