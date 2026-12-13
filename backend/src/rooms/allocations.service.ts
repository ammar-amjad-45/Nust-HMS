import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, QueryFailedError, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  BedStatus,
  ResidencyStatus,
  RoomStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Student } from '../students/entities/student.entity';
import { CreateAllocationDto } from './dto/create-allocation.dto';
import { QueryAllocationsDto } from './dto/query-allocations.dto';
import { ReleaseAllocationDto } from './dto/release-allocation.dto';
import {
  AllocationResponseDto,
  toAllocationResponseDto,
} from './dto/rooms.response.dto';
import { Bed } from './entities/bed.entity';
import { Floor } from './entities/floor.entity';
import { RoomAllocation } from './entities/room-allocation.entity';
import { Room } from './entities/room.entity';

export interface PaginatedAllocationsResult {
  data: AllocationResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class AllocationsService {
  constructor(
    @InjectRepository(RoomAllocation)
    private readonly allocationRepo: Repository<RoomAllocation>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async findAll(
    query: QueryAllocationsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedAllocationsResult> {
    let scopedHostelId = query.hostelId;

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only view allocations for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      scopedHostelId = currentUser.assignedHostelId;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.allocationRepo
      .createQueryBuilder('alloc')
      .leftJoinAndSelect('alloc.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('alloc.hostel', 'hostel')
      .leftJoinAndSelect('alloc.floor', 'floor')
      .leftJoinAndSelect('alloc.room', 'room')
      .leftJoinAndSelect('alloc.bed', 'bed');

    if (scopedHostelId) {
      qb.andWhere('alloc.hostelId = :hostelId', { hostelId: scopedHostelId });
    }

    if (query.studentId) {
      qb.andWhere('alloc.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    if (query.isActive !== undefined) {
      qb.andWhere('alloc.isActive = :isActive', { isActive: query.isActive });
    }

    qb.orderBy('alloc.allocatedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [allocations, totalItems] = await qb.getManyAndCount();
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      data: allocations.map(toAllocationResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }

  async allocate(
    dto: CreateAllocationDto,
    currentUser: AuthenticatedUser,
  ): Promise<AllocationResponseDto> {
    const managerHostelId = currentUser.assignedHostelId;
    if (!managerHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    let allocationId: string;

    try {
      allocationId = await this.dataSource.transaction(async (manager) => {
        const bed = await manager.findOne(Bed, {
          where: { id: dto.bedId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!bed) {
          throw new NotFoundException({
            message: 'Bed not found',
            code: 'NOT_FOUND',
          });
        }
        if (bed.hostelId !== managerHostelId) {
          throw new ForbiddenException({
            message: 'You can only allocate beds in your assigned hostel',
            code: 'FORBIDDEN',
          });
        }

        const room = await manager.findOne(Room, {
          where: { id: bed.roomId },
          lock: { mode: 'pessimistic_write' },
        });
        const floor = room
          ? await manager.findOne(Floor, { where: { id: room.floorId } })
          : null;

        if (!room || !floor) {
          throw new NotFoundException({
            message: 'Room or floor not found for this bed',
            code: 'NOT_FOUND',
          });
        }

        if (
          !floor.isActive ||
          room.status === RoomStatus.MAINTENANCE ||
          room.status === RoomStatus.INACTIVE
        ) {
          throw new ConflictException({
            message: 'Room or floor is not active for allocation',
            code: 'BED_NOT_AVAILABLE',
          });
        }

        const student = await manager.findOne(Student, {
          where: { id: dto.studentId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!student) {
          throw new NotFoundException({
            message: 'Student profile not found',
            code: 'STUDENT_PROFILE_NOT_FOUND',
          });
        }
        if (student.hostelId !== managerHostelId) {
          throw new ForbiddenException({
            message:
              'You can only allocate students assigned to your hostel',
            code: 'FORBIDDEN',
          });
        }

        if (bed.status === BedStatus.OCCUPIED) {
          throw new ConflictException({
            message: 'Target bed is already occupied',
            code: 'BED_ALREADY_OCCUPIED',
          });
        }
        if (bed.status !== BedStatus.AVAILABLE) {
          throw new ConflictException({
            message: 'Target bed is not available for allocation',
            code: 'BED_NOT_AVAILABLE',
          });
        }

        const existingBedAlloc = await manager.findOne(RoomAllocation, {
          where: { bedId: bed.id, isActive: true },
        });
        if (existingBedAlloc) {
          throw new ConflictException({
            message: 'Target bed already has an active allocation',
            code: 'BED_ALREADY_OCCUPIED',
          });
        }

        const existingStudentAlloc = await manager.findOne(RoomAllocation, {
          where: { studentId: student.id, isActive: true },
        });
        if (existingStudentAlloc) {
          throw new ConflictException({
            message:
              'Student already has an active room allocation; release it first',
            code: 'STUDENT_ALREADY_ALLOCATED',
          });
        }

        const now = new Date();
        const allocation = manager.create(RoomAllocation, {
          studentId: student.id,
          hostelId: bed.hostelId,
          floorId: room.floorId,
          roomId: room.id,
          bedId: bed.id,
          allocatedByUserId: currentUser.sub,
          allocatedAt: now,
          isActive: true,
          remarks: dto.remarks ?? null,
        });
        const savedAllocation = await manager.save(RoomAllocation, allocation);

        bed.status = BedStatus.OCCUPIED;
        await manager.save(Bed, bed);

        const nonOccupiedBeds = await manager.count(Bed, {
          where: { roomId: room.id, status: Not(BedStatus.OCCUPIED) },
        });
        if (nonOccupiedBeds === 0) {
          room.status = RoomStatus.OCCUPIED;
          await manager.save(Room, room);
        }

        const previousResidencyStatus = student.residencyStatus;
        student.residencyStatus = ResidencyStatus.ACTIVE;
        await manager.save(Student, student);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.ROOM_BED_ALLOCATED,
            entityType: 'room_allocations',
            entityId: savedAllocation.id,
            hostelId: savedAllocation.hostelId,
            previousValues: {
              residencyStatus: previousResidencyStatus,
              bedStatus: BedStatus.AVAILABLE,
            },
            newValues: {
              studentId: savedAllocation.studentId,
              roomId: savedAllocation.roomId,
              bedId: savedAllocation.bedId,
              residencyStatus: ResidencyStatus.ACTIVE,
              bedStatus: BedStatus.OCCUPIED,
            },
            reason: dto.remarks ?? null,
          },
          manager,
        );

        return savedAllocation.id;
      });
    } catch (error) {
      this.mapUniqueAllocationViolation(error);
      throw error;
    }

    const hydrated = await this.allocationRepo.findOneOrFail({
      where: { id: allocationId },
      relations: {
        student: { user: true },
        hostel: true,
        floor: true,
        room: true,
        bed: true,
      },
    });
    return toAllocationResponseDto(hydrated);
  }

  async release(
    allocationId: string,
    dto: ReleaseAllocationDto,
    currentUser: AuthenticatedUser,
  ): Promise<AllocationResponseDto> {
    const managerHostelId = currentUser.assignedHostelId;
    if (!managerHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    await this.dataSource.transaction(async (manager) => {
      const allocation = await manager.findOne(RoomAllocation, {
        where: { id: allocationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!allocation) {
        throw new NotFoundException({
          message: 'Room allocation not found',
          code: 'ALLOCATION_NOT_FOUND',
        });
      }
      if (allocation.hostelId !== managerHostelId) {
        throw new ForbiddenException({
          message: 'You can only release allocations in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      if (!allocation.isActive) {
        throw new ConflictException({
          message: 'Room allocation has already been released',
          code: 'ALLOCATION_ALREADY_RELEASED',
        });
      }

      const now = new Date();
      const previousValues = {
        isActive: allocation.isActive,
        bedId: allocation.bedId,
        roomId: allocation.roomId,
      };

      allocation.isActive = false;
      allocation.releasedAt = now;
      allocation.releasedByUserId = currentUser.sub;
      allocation.releaseReason = dto.releaseReason;
      if (dto.remarks !== undefined) {
        allocation.remarks = dto.remarks;
      }
      await manager.save(RoomAllocation, allocation);

      const bed = await manager.findOne(Bed, {
        where: { id: allocation.bedId },
        lock: { mode: 'pessimistic_write' },
      });
      if (bed) {
        bed.status = BedStatus.AVAILABLE;
        await manager.save(Bed, bed);
      }

      const room = await manager.findOne(Room, {
        where: { id: allocation.roomId },
        lock: { mode: 'pessimistic_write' },
      });
      if (room && room.status === RoomStatus.OCCUPIED) {
        room.status = RoomStatus.AVAILABLE;
        await manager.save(Room, room);
      }

      const student = await manager.findOne(Student, {
        where: { id: allocation.studentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (student) {
        student.residencyStatus = ResidencyStatus.PENDING_ALLOCATION;
        await manager.save(Student, student);
      }

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.ROOM_BED_RELEASED,
          entityType: 'room_allocations',
          entityId: allocation.id,
          hostelId: allocation.hostelId,
          previousValues,
          newValues: {
            isActive: false,
            releasedAt: now.toISOString(),
            releaseReason: dto.releaseReason,
            residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
          },
          reason: dto.releaseReason,
        },
        manager,
      );
    });

    const hydrated = await this.allocationRepo.findOneOrFail({
      where: { id: allocationId },
      relations: {
        student: { user: true },
        hostel: true,
        floor: true,
        room: true,
        bed: true,
      },
    });
    return toAllocationResponseDto(hydrated);
  }

  private mapUniqueAllocationViolation(error: unknown): void {
    if (!(error instanceof QueryFailedError)) {
      return;
    }
    const driverError = error.driverError as
      | { code?: string; constraint?: string }
      | undefined;
    if (driverError?.code !== '23505') {
      return;
    }

    if (driverError.constraint === 'uq_room_allocations_active_student') {
      throw new ConflictException({
        message:
          'Student already has an active room allocation; release it first',
        code: 'STUDENT_ALREADY_ALLOCATED',
      });
    }

    throw new ConflictException({
      message: 'Target bed already has an active allocation',
      code: 'BED_ALREADY_OCCUPIED',
    });
  }
}
