import {
  ResidencyStatus,
  RoomType,
  StaffTitle,
} from '../../common/constants/enums';

export interface StudentRoommateDto {
  studentId: string;
  cmsId: string;
  fullName: string;
  bedLabel: string;
}

export interface StudentCurrentAllocationDto {
  allocationId: string;
  floorNumber: number;
  floorLabel: string;
  roomNumber: string;
  roomType: RoomType;
  bedLabel: string;
  allocatedAt: string;
  remarks: string | null;
  roommates: StudentRoommateDto[];
}

export interface HostelManagerContactDto {
  fullName: string;
  staffTitle: StaffTitle | null;
  phone: string | null;
  email: string | null;
}

export interface StudentAllocationHistoryItemDto {
  allocationId: string;
  hostelName: string | null;
  hostelCode: string | null;
  floorNumber: number | null;
  roomNumber: string | null;
  bedLabel: string | null;
  allocatedAt: string;
  releasedAt: string | null;
  isActive: boolean;
  releaseReason: string | null;
}

export interface StudentRoomResponseDto {
  residencyStatus: ResidencyStatus;
  hostel: {
    hostelId: string;
    hostelName: string;
    hostelCode: string;
    joiningDate: string | null;
  } | null;
  currentAllocation: StudentCurrentAllocationDto | null;
  managerContacts: HostelManagerContactDto[];
  allocationHistory: StudentAllocationHistoryItemDto[];
}
