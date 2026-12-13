import {
  BedStatus,
  RoomStatus,
  RoomType,
} from '../../common/constants/enums';
import { Bed } from '../entities/bed.entity';
import { Floor } from '../entities/floor.entity';
import { RoomAllocation } from '../entities/room-allocation.entity';
import { Room } from '../entities/room.entity';

export interface FloorResponseDto {
  id: string;
  hostelId: string;
  floorNumber: number;
  label: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BedResponseDto {
  id: string;
  roomId: string;
  hostelId: string;
  bedLabel: string;
  status: BedStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RoomResponseDto {
  id: string;
  hostelId: string;
  floorId: string;
  roomNumber: string;
  roomType: RoomType;
  capacity: number;
  status: RoomStatus;
  beds?: BedResponseDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AllocationResponseDto {
  id: string;
  studentId: string;
  cmsId: string | null;
  studentName: string | null;
  hostelId: string;
  hostelName: string | null;
  hostelCode: string | null;
  floorId: string;
  floorNumber: number | null;
  roomId: string;
  roomNumber: string | null;
  bedId: string;
  bedLabel: string | null;
  allocatedByUserId: string;
  releasedByUserId: string | null;
  allocatedAt: string;
  releasedAt: string | null;
  isActive: boolean;
  releaseReason: string | null;
  remarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toFloorResponseDto(floor: Floor): FloorResponseDto {
  return {
    id: floor.id,
    hostelId: floor.hostelId,
    floorNumber: floor.floorNumber,
    label: floor.label,
    isActive: floor.isActive,
    createdAt: floor.createdAt.toISOString(),
    updatedAt: floor.updatedAt.toISOString(),
  };
}

export function toBedResponseDto(bed: Bed): BedResponseDto {
  return {
    id: bed.id,
    roomId: bed.roomId,
    hostelId: bed.hostelId,
    bedLabel: bed.bedLabel,
    status: bed.status,
    createdAt: bed.createdAt.toISOString(),
    updatedAt: bed.updatedAt.toISOString(),
  };
}

export function toRoomResponseDto(
  room: Room,
  beds?: Bed[],
): RoomResponseDto {
  return {
    id: room.id,
    hostelId: room.hostelId,
    floorId: room.floorId,
    roomNumber: room.roomNumber,
    roomType: room.roomType,
    capacity: room.capacity,
    status: room.status,
    ...(beds ? { beds: beds.map(toBedResponseDto) } : {}),
    createdAt: room.createdAt.toISOString(),
    updatedAt: room.updatedAt.toISOString(),
  };
}

export function toAllocationResponseDto(
  allocation: RoomAllocation,
): AllocationResponseDto {
  return {
    id: allocation.id,
    studentId: allocation.studentId,
    cmsId: allocation.student?.cmsId ?? null,
    studentName: allocation.student?.user?.fullName ?? null,
    hostelId: allocation.hostelId,
    hostelName: allocation.hostel?.name ?? null,
    hostelCode: allocation.hostel?.code ?? null,
    floorId: allocation.floorId,
    floorNumber: allocation.floor?.floorNumber ?? null,
    roomId: allocation.roomId,
    roomNumber: allocation.room?.roomNumber ?? null,
    bedId: allocation.bedId,
    bedLabel: allocation.bed?.bedLabel ?? null,
    allocatedByUserId: allocation.allocatedByUserId,
    releasedByUserId: allocation.releasedByUserId ?? null,
    allocatedAt: allocation.allocatedAt.toISOString(),
    releasedAt: allocation.releasedAt
      ? allocation.releasedAt.toISOString()
      : null,
    isActive: allocation.isActive,
    releaseReason: allocation.releaseReason ?? null,
    remarks: allocation.remarks ?? null,
    createdAt: allocation.createdAt.toISOString(),
    updatedAt: allocation.updatedAt.toISOString(),
  };
}
