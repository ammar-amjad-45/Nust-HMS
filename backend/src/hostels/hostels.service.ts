import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  BedStatus,
  ResidencyStatus,
  RoomStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Bed } from '../rooms/entities/bed.entity';
import { Floor } from '../rooms/entities/floor.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { User } from '../users/entities/user.entity';
import { AssignStudentHostelDto } from './dto/assign-student-hostel.dto';
import { CreateHostelDto } from './dto/create-hostel.dto';
import {
  emptyOccupancySummary,
  HostelOccupancySummaryDto,
  HostelStructureResponseDto,
  HostelSummaryDto,
  PendingAllocationStudentDto,
  StructureBedDto,
  StructureBedOccupantDto,
  StructureFloorDto,
  StructureRoomDto,
  toHostelSummaryDto,
  toPendingAllocationStudentDto,
} from './dto/hostel.response.dto';
import { UpdateHostelDto } from './dto/update-hostel.dto';
import { Hostel } from './entities/hostel.entity';

@Injectable()
export class HostelsService {
  constructor(
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Floor)
    private readonly floorRepo: Repository<Floor>,
    @InjectRepository(Room)
    private readonly roomRepo: Repository<Room>,
    @InjectRepository(Bed)
    private readonly bedRepo: Repository<Bed>,
    @InjectRepository(RoomAllocation)
    private readonly allocationRepo: Repository<RoomAllocation>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async findAll(currentUser: AuthenticatedUser): Promise<HostelSummaryDto[]> {
    let hostels: Hostel[];

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        return [];
      }
      const assigned = await this.hostelRepo.findOne({
        where: { id: currentUser.assignedHostelId },
      });
      hostels = assigned ? [assigned] : [];
    } else {
      hostels = await this.hostelRepo.find({
        order: { name: 'ASC' },
      });
    }

    if (hostels.length === 0) {
      return [];
    }

    const occupancyMap = await this.buildOccupancyMap(
      hostels.map((h) => h.id),
    );

    return hostels.map((hostel) =>
      toHostelSummaryDto(
        hostel,
        occupancyMap.get(hostel.id) ?? emptyOccupancySummary(),
      ),
    );
  }

  async create(
    dto: CreateHostelDto,
    currentUser: AuthenticatedUser,
  ): Promise<HostelSummaryDto> {
    try {
      const created = await this.dataSource.transaction(async (manager) => {
        const duplicate = await manager.findOne(Hostel, {
          where: [{ code: dto.code }, { name: dto.name }],
        });
        if (duplicate) {
          throw new ConflictException({
            message: 'A hostel with this name or code already exists',
            code: 'HOSTEL_CODE_CONFLICT',
          });
        }

        const hostel = manager.create(Hostel, {
          name: dto.name,
          code: dto.code,
          genderType: dto.genderType,
          isActive: dto.isActive ?? true,
        });
        const saved = await manager.save(Hostel, hostel);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.HOSTEL_CREATED,
            entityType: 'hostels',
            entityId: saved.id,
            hostelId: saved.id,
            previousValues: null,
            newValues: {
              name: saved.name,
              code: saved.code,
              genderType: saved.genderType,
              isActive: saved.isActive,
            },
          },
          manager,
        );

        return saved;
      });

      return toHostelSummaryDto(created, emptyOccupancySummary());
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'A hostel with this name or code already exists',
        'HOSTEL_CODE_CONFLICT',
      );
      throw error;
    }
  }

  async update(
    hostelId: string,
    dto: UpdateHostelDto,
    currentUser: AuthenticatedUser,
  ): Promise<HostelSummaryDto> {
    try {
      const updated = await this.dataSource.transaction(async (manager) => {
        const hostel = await manager.findOne(Hostel, {
          where: { id: hostelId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!hostel) {
          throw new NotFoundException({
            message: 'Hostel not found',
            code: 'NOT_FOUND',
          });
        }

        if (dto.code !== undefined || dto.name !== undefined) {
          const duplicateChecks: Array<Record<string, unknown>> = [];
          if (dto.code !== undefined) {
            duplicateChecks.push({ code: dto.code, id: Not(hostelId) });
          }
          if (dto.name !== undefined) {
            duplicateChecks.push({ name: dto.name, id: Not(hostelId) });
          }
          const duplicate = await manager.findOne(Hostel, {
            where: duplicateChecks,
          });
          if (duplicate) {
            throw new ConflictException({
              message: 'A hostel with this name or code already exists',
              code: 'HOSTEL_CODE_CONFLICT',
            });
          }
        }

        const previousValues = {
          name: hostel.name,
          code: hostel.code,
          genderType: hostel.genderType,
          isActive: hostel.isActive,
        };

        if (dto.name !== undefined) hostel.name = dto.name;
        if (dto.code !== undefined) hostel.code = dto.code;
        if (dto.genderType !== undefined) hostel.genderType = dto.genderType;
        if (dto.isActive !== undefined) hostel.isActive = dto.isActive;

        const saved = await manager.save(Hostel, hostel);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.HOSTEL_UPDATED,
            entityType: 'hostels',
            entityId: saved.id,
            hostelId: saved.id,
            previousValues,
            newValues: {
              name: saved.name,
              code: saved.code,
              genderType: saved.genderType,
              isActive: saved.isActive,
            },
          },
          manager,
        );

        return saved;
      });

      const occupancyMap = await this.buildOccupancyMap([updated.id]);
      return toHostelSummaryDto(
        updated,
        occupancyMap.get(updated.id) ?? emptyOccupancySummary(),
      );
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'A hostel with this name or code already exists',
        'HOSTEL_CODE_CONFLICT',
      );
      throw error;
    }
  }

  async getStructure(
    hostelId: string,
    currentUser: AuthenticatedUser,
  ): Promise<HostelStructureResponseDto> {
    this.assertHostelScope(hostelId, currentUser);

    const hostel = await this.hostelRepo.findOne({ where: { id: hostelId } });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Hostel not found',
        code: 'NOT_FOUND',
      });
    }

    const [floors, rooms, beds, activeAllocations, pendingAllocationsCount] =
      await Promise.all([
        this.floorRepo.find({
          where: { hostelId },
          order: { floorNumber: 'ASC' },
        }),
        this.roomRepo.find({
          where: { hostelId },
          order: { roomNumber: 'ASC' },
        }),
        this.bedRepo.find({
          where: { hostelId },
          order: { bedLabel: 'ASC' },
        }),
        this.allocationRepo.find({
          where: { hostelId, isActive: true },
          relations: { student: { user: true } },
        }),
        this.studentRepo.count({
          where: { hostelId, residencyStatus: ResidencyStatus.PENDING_ALLOCATION },
        }),
      ]);

    const occupantByBedId = new Map<string, StructureBedOccupantDto>();
    for (const alloc of activeAllocations) {
      occupantByBedId.set(alloc.bedId, {
        allocationId: alloc.id,
        studentId: alloc.studentId,
        cmsId: alloc.student?.cmsId ?? '',
        fullName: alloc.student?.user?.fullName ?? '',
        allocatedAt: alloc.allocatedAt.toISOString(),
      });
    }

    const bedsByRoomId = new Map<string, StructureBedDto[]>();
    let occupiedBeds = 0;
    let availableBeds = 0;

    for (const bed of beds) {
      if (bed.status === BedStatus.OCCUPIED) occupiedBeds += 1;
      if (bed.status === BedStatus.AVAILABLE) availableBeds += 1;

      const list = bedsByRoomId.get(bed.roomId) ?? [];
      list.push({
        id: bed.id,
        bedLabel: bed.bedLabel,
        status: bed.status,
        activeOccupant: occupantByBedId.get(bed.id) ?? null,
      });
      bedsByRoomId.set(bed.roomId, list);
    }

    const roomsByFloorId = new Map<string, StructureRoomDto[]>();
    for (const room of rooms) {
      const roomBeds = bedsByRoomId.get(room.id) ?? [];
      const occupiedBedsCount = roomBeds.filter(
        (b) => b.status === BedStatus.OCCUPIED || b.activeOccupant !== null,
      ).length;

      const list = roomsByFloorId.get(room.floorId) ?? [];
      list.push({
        id: room.id,
        roomNumber: room.roomNumber,
        roomType: room.roomType,
        capacity: room.capacity,
        status: room.status,
        occupiedBedsCount,
        beds: roomBeds,
      });
      roomsByFloorId.set(room.floorId, list);
    }

    const structuredFloors: StructureFloorDto[] = floors.map((floor) => ({
      id: floor.id,
      floorNumber: floor.floorNumber,
      label: floor.label,
      isActive: floor.isActive,
      rooms: roomsByFloorId.get(floor.id) ?? [],
    }));

    const occupancy: HostelOccupancySummaryDto = {
      totalFloors: floors.length,
      totalRooms: rooms.length,
      totalBeds: beds.length,
      occupiedBeds,
      availableBeds,
      pendingAllocationsCount,
    };

    return {
      hostel: toHostelSummaryDto(hostel, occupancy),
      floors: structuredFloors,
    };
  }

  async assignStudent(
    hostelId: string,
    dto: AssignStudentHostelDto,
    currentUser: AuthenticatedUser,
  ): Promise<PendingAllocationStudentDto> {
    const result = await this.dataSource.transaction(async (manager) => {
      const hostel = await manager.findOne(Hostel, {
        where: { id: hostelId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!hostel) {
        throw new NotFoundException({
          message: 'Hostel not found',
          code: 'NOT_FOUND',
        });
      }
      if (!hostel.isActive) {
        throw new ConflictException({
          message: 'Cannot assign student to an inactive hostel',
          code: 'HOSTEL_INACTIVE',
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

      if (hostel.genderType !== student.gender) {
        throw new ConflictException({
          message: 'Student gender does not match target hostel gender policy',
          code: 'HOSTEL_GENDER_MISMATCH',
        });
      }

      const studentUser = await manager.findOne(User, {
        where: { id: student.userId },
      });

      const now = new Date();
      const activeAllocation = await manager.findOne(RoomAllocation, {
        where: { studentId: student.id, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });

      if (activeAllocation) {
        await this.releaseAllocationForTransfer(
          manager,
          activeAllocation,
          currentUser,
          now,
        );
      }

      const previousValues = {
        hostelId: student.hostelId,
        residencyStatus: student.residencyStatus,
        joiningDate: student.joiningDate,
      };

      student.hostelId = hostelId;
      student.residencyStatus = ResidencyStatus.PENDING_ALLOCATION;
      if (dto.joiningDate !== undefined) {
        student.joiningDate = dto.joiningDate;
      }

      const savedStudent = await manager.save(Student, student);
      await manager.update(
        User,
        { id: student.userId },
        { assignedHostelId: hostelId },
      );

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STUDENT_HOSTEL_ASSIGNED,
          entityType: 'students',
          entityId: savedStudent.id,
          hostelId,
          previousValues,
          newValues: {
            hostelId: savedStudent.hostelId,
            residencyStatus: savedStudent.residencyStatus,
            joiningDate: savedStudent.joiningDate,
          },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return { savedStudent, fullName: studentUser?.fullName ?? '' };
    });

    return toPendingAllocationStudentDto(result.savedStudent, result.fullName);
  }

  async getPendingAllocations(
    hostelId: string,
    currentUser: AuthenticatedUser,
  ): Promise<PendingAllocationStudentDto[]> {
    this.assertHostelScope(hostelId, currentUser);

    const hostel = await this.hostelRepo.findOne({ where: { id: hostelId } });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Hostel not found',
        code: 'NOT_FOUND',
      });
    }

    const students = await this.studentRepo
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoin(
        RoomAllocation,
        'alloc',
        'alloc.student_id = student.id AND alloc.is_active = true',
      )
      .where('student.hostel_id = :hostelId', { hostelId })
      .andWhere('student.residency_status = :status', {
        status: ResidencyStatus.PENDING_ALLOCATION,
      })
      .andWhere('alloc.id IS NULL')
      .orderBy('student.createdAt', 'ASC')
      .getMany();

    return students.map((student) => toPendingAllocationStudentDto(student));
  }

  private async releaseAllocationForTransfer(
    manager: EntityManager,
    activeAllocation: RoomAllocation,
    currentUser: AuthenticatedUser,
    now: Date,
  ): Promise<void> {
    const previousAllocationValues = {
      isActive: activeAllocation.isActive,
      bedId: activeAllocation.bedId,
      roomId: activeAllocation.roomId,
      hostelId: activeAllocation.hostelId,
    };

    activeAllocation.isActive = false;
    activeAllocation.releasedAt = now;
    activeAllocation.releasedByUserId = currentUser.sub;
    activeAllocation.releaseReason = 'HOSTEL_TRANSFER';
    await manager.save(RoomAllocation, activeAllocation);

    await manager.update(
      Bed,
      { id: activeAllocation.bedId },
      { status: BedStatus.AVAILABLE },
    );

    const oldRoom = await manager.findOne(Room, {
      where: { id: activeAllocation.roomId },
      lock: { mode: 'pessimistic_write' },
    });
    if (oldRoom && oldRoom.status === RoomStatus.OCCUPIED) {
      oldRoom.status = RoomStatus.AVAILABLE;
      await manager.save(Room, oldRoom);
    }

    await this.auditService.record(
      {
        actorUserId: currentUser.sub,
        actorRole: currentUser.role,
        action: AuditAction.ROOM_BED_RELEASED,
        entityType: 'room_allocations',
        entityId: activeAllocation.id,
        hostelId: activeAllocation.hostelId,
        previousValues: previousAllocationValues,
        newValues: {
          isActive: false,
          releasedAt: now.toISOString(),
          releaseReason: 'HOSTEL_TRANSFER',
        },
        reason: 'HOSTEL_TRANSFER',
      },
      manager,
    );
  }

  private assertHostelScope(
    hostelId: string,
    currentUser: AuthenticatedUser,
  ): void {
    if (
      currentUser.role === UserRole.HOSTEL_MANAGER &&
      (!currentUser.assignedHostelId ||
        hostelId !== currentUser.assignedHostelId)
    ) {
      throw new ForbiddenException({
        message: 'You can only access your assigned hostel',
        code: 'FORBIDDEN',
      });
    }
  }

  private async buildOccupancyMap(
    hostelIds: string[],
  ): Promise<Map<string, HostelOccupancySummaryDto>> {
    const map = new Map<string, HostelOccupancySummaryDto>();
    for (const id of hostelIds) {
      map.set(id, emptyOccupancySummary());
    }

    const [floors, rooms, beds, pendingCounts] = await Promise.all([
      this.floorRepo.find({
        where: { hostelId: In(hostelIds) },
        select: { id: true, hostelId: true },
      }),
      this.roomRepo.find({
        where: { hostelId: In(hostelIds) },
        select: { id: true, hostelId: true },
      }),
      this.bedRepo.find({
        where: { hostelId: In(hostelIds) },
        select: { id: true, hostelId: true, status: true },
      }),
      this.studentRepo
        .createQueryBuilder('student')
        .select('student.hostel_id', 'hostelId')
        .addSelect('COUNT(student.id)', 'cnt')
        .where('student.hostel_id IN (:...hostelIds)', { hostelIds })
        .andWhere('student.residency_status = :status', {
          status: ResidencyStatus.PENDING_ALLOCATION,
        })
        .groupBy('student.hostel_id')
        .getRawMany<{ hostelId: string; cnt: string }>(),
    ]);

    for (const floor of floors) {
      const entry = map.get(floor.hostelId);
      if (entry) entry.totalFloors += 1;
    }

    for (const room of rooms) {
      const entry = map.get(room.hostelId);
      if (entry) entry.totalRooms += 1;
    }

    for (const bed of beds) {
      const entry = map.get(bed.hostelId);
      if (entry) {
        entry.totalBeds += 1;
        if (bed.status === BedStatus.OCCUPIED) entry.occupiedBeds += 1;
        if (bed.status === BedStatus.AVAILABLE) entry.availableBeds += 1;
      }
    }

    for (const row of pendingCounts) {
      const entry = map.get(row.hostelId);
      if (entry) entry.pendingAllocationsCount = Number(row.cnt) || 0;
    }

    return map;
  }

  private rethrowIfUniqueViolation(
    error: unknown,
    message: string,
    code: string,
  ): void {
    if (error instanceof QueryFailedError) {
      const driverError = error.driverError as { code?: string } | undefined;
      if (driverError?.code === '23505') {
        throw new ConflictException({ message, code });
      }
    }
  }
}
