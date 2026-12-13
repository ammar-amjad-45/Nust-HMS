import {
  BedStatus,
  Gender,
  ResidencyStatus,
  RoomStatus,
  RoomType,
} from '../../common/constants/enums';
import { Student } from '../../students/entities/student.entity';
import { Hostel } from '../entities/hostel.entity';

export interface HostelOccupancySummaryDto {
  totalFloors: number;
  totalRooms: number;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  pendingAllocationsCount: number;
}

export interface HostelSummaryDto {
  id: string;
  name: string;
  code: string;
  genderType: Gender;
  isActive: boolean;
  occupancy: HostelOccupancySummaryDto;
  createdAt: string;
  updatedAt: string;
}

export interface StructureBedOccupantDto {
  allocationId: string;
  studentId: string;
  cmsId: string;
  fullName: string;
  allocatedAt: string;
}

export interface StructureBedDto {
  id: string;
  bedLabel: string;
  status: BedStatus;
  activeOccupant: StructureBedOccupantDto | null;
}

export interface StructureRoomDto {
  id: string;
  roomNumber: string;
  roomType: RoomType;
  capacity: number;
  status: RoomStatus;
  occupiedBedsCount: number;
  beds: StructureBedDto[];
}

export interface StructureFloorDto {
  id: string;
  floorNumber: number;
  label: string;
  isActive: boolean;
  rooms: StructureRoomDto[];
}

export interface HostelStructureResponseDto {
  hostel: HostelSummaryDto;
  floors: StructureFloorDto[];
}

export interface PendingAllocationStudentDto {
  studentId: string;
  userId: string;
  cmsId: string;
  fullName: string;
  school: string;
  department: string;
  degree: string;
  semester: number;
  joiningDate: string | null;
  residencyStatus: ResidencyStatus;
}

export function emptyOccupancySummary(): HostelOccupancySummaryDto {
  return {
    totalFloors: 0,
    totalRooms: 0,
    totalBeds: 0,
    occupiedBeds: 0,
    availableBeds: 0,
    pendingAllocationsCount: 0,
  };
}

export function toHostelSummaryDto(
  hostel: Hostel,
  occupancy: HostelOccupancySummaryDto = emptyOccupancySummary(),
): HostelSummaryDto {
  return {
    id: hostel.id,
    name: hostel.name,
    code: hostel.code,
    genderType: hostel.genderType,
    isActive: hostel.isActive,
    occupancy,
    createdAt: hostel.createdAt.toISOString(),
    updatedAt: hostel.updatedAt.toISOString(),
  };
}

export function toPendingAllocationStudentDto(
  student: Student,
  fullName?: string,
): PendingAllocationStudentDto {
  return {
    studentId: student.id,
    userId: student.userId,
    cmsId: student.cmsId,
    fullName: fullName ?? student.user?.fullName ?? '',
    school: student.school,
    department: student.department,
    degree: student.degree,
    semester: student.semester,
    joiningDate: student.joiningDate ?? null,
    residencyStatus: student.residencyStatus,
  };
}
