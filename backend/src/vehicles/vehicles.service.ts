import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { getZonedDateAndMinutes } from '../attendance/utils/attendance-time.util';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  UserRole,
  VehicleStatus,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Student } from '../students/entities/student.entity';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { QueryMyVehiclesDto } from './dto/query-my-vehicles.dto';
import { QueryVehiclesDto } from './dto/query-vehicles.dto';
import { VehicleDecisionDto } from './dto/vehicle-decision.dto';
import {
  VehicleRegistrationResponseDto,
  toVehicleRegistrationResponseDto,
} from './dto/vehicle.response.dto';
import { VehicleRegistration } from './entities/vehicle-registration.entity';

export interface PaginatedVehiclesResult {
  data: VehicleRegistrationResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class VehiclesService {
  constructor(
    @InjectRepository(VehicleRegistration)
    private readonly vehicleRepo: Repository<VehicleRegistration>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(RoomAllocation)
    private readonly allocationRepo: Repository<RoomAllocation>,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async createRegistration(
    dto: CreateVehicleDto,
    currentUser: AuthenticatedUser,
  ): Promise<VehicleRegistrationResponseDto> {
    const normalizedPlate = dto.registrationNumber.trim().toUpperCase();
    const year = getZonedDateAndMinutes('Asia/Karachi').year;

    const savedId = await this.dataSource.transaction(async (manager) => {
      const student = await manager.findOne(Student, {
        where: { userId: currentUser.sub },
        lock: { mode: 'pessimistic_write' },
      });

      if (!student) {
        throw new NotFoundException({
          message: 'Student profile not found',
          code: 'STUDENT_PROFILE_NOT_FOUND',
        });
      }

      if (!student.hostelId) {
        throw new ConflictException({
          message: 'No hostel is assigned to your student profile',
          code: 'STUDENT_HOSTEL_UNASSIGNED',
        });
      }

      const activeDuplicate = await manager
        .createQueryBuilder(VehicleRegistration, 'vr')
        .where('UPPER(vr.registrationNumber) = :plate', {
          plate: normalizedPlate,
        })
        .andWhere('vr.status IN (:...activeStatuses)', {
          activeStatuses: [VehicleStatus.PENDING, VehicleStatus.APPROVED],
        })
        .getOne();

      if (activeDuplicate) {
        throw new ConflictException({
          message: `An active or pending registration already exists for vehicle plate ${normalizedPlate}`,
          code: 'VEHICLE_REG_NUMBER_CONFLICT',
        });
      }

      const prefix = `VH-${year}-`;
      const existingRows = await manager
        .createQueryBuilder(VehicleRegistration, 'vr')
        .select('vr.referenceCode', 'referenceCode')
        .where('vr.referenceCode LIKE :prefix', { prefix: `${prefix}%` })
        .withDeleted()
        .getRawMany<{ referenceCode: string }>();

      let maxSeq = 0;
      for (const row of existingRows) {
        const num = Number(row.referenceCode.slice(prefix.length));
        if (Number.isInteger(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
      const referenceCode = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;

      const entity = manager.create(VehicleRegistration, {
        referenceCode,
        studentId: student.id,
        hostelId: student.hostelId,
        registrationNumber: normalizedPlate,
        vehicleType: dto.vehicleType,
        makeModel: dto.makeModel,
        colour: dto.colour,
        ownershipInfo: dto.ownershipInfo,
        engineNumber: dto.engineNumber ?? null,
        chassisNumber: dto.chassisNumber ?? null,
        drivingLicenceNumber: dto.drivingLicenceNumber ?? null,
        parkingReason: dto.parkingReason ?? null,
        documentUrls: dto.documentUrls ?? [],
        status: VehicleStatus.PENDING,
      });

      try {
        const saved = await manager.save(VehicleRegistration, entity);
        return saved.id;
      } catch (err) {
        const driverErr = err as {
          driverError?: { code?: string };
          code?: string;
        };
        const pgCode = driverErr?.driverError?.code ?? driverErr?.code;
        if (pgCode === '23505') {
          throw new ConflictException({
            message: `An active or pending registration already exists for vehicle plate ${normalizedPlate}`,
            code: 'VEHICLE_REG_NUMBER_CONFLICT',
          });
        }
        throw err;
      }
    });

    return this.loadDtoOrFail(savedId);
  }

  async getMyRegistrations(
    query: QueryMyVehiclesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedVehiclesResult> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.vehicleRepo
      .createQueryBuilder('vr')
      .leftJoinAndSelect('vr.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('vr.hostel', 'hostel')
      .leftJoinAndSelect('vr.decidedByUser', 'decidedByUser')
      .where('vr.studentId = :studentId', { studentId: student.id })
      .orderBy('vr.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('vr.status = :status', { status: query.status });
    }
    if (query.vehicleType) {
      qb.andWhere('vr.vehicleType = :vehicleType', {
        vehicleType: query.vehicleType,
      });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const roomMap = await this.loadRoomNumbersMap(items.map((i) => i.studentId));

    return {
      data: items.map((item) =>
        toVehicleRegistrationResponseDto(
          item,
          roomMap.get(item.studentId) ?? null,
        ),
      ),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getRegistrations(
    query: QueryVehiclesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedVehiclesResult> {
    let effectiveHostelId = query.hostelId;
    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only view vehicle registrations for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.vehicleRepo
      .createQueryBuilder('vr')
      .leftJoinAndSelect('vr.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('vr.hostel', 'hostel')
      .leftJoinAndSelect('vr.decidedByUser', 'decidedByUser')
      .orderBy('vr.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('vr.hostelId = :hostelId', { hostelId: effectiveHostelId });
    }
    if (query.studentId) {
      qb.andWhere('vr.studentId = :studentId', { studentId: query.studentId });
    }
    if (query.status) {
      qb.andWhere('vr.status = :status', { status: query.status });
    }
    if (query.vehicleType) {
      qb.andWhere('vr.vehicleType = :vehicleType', {
        vehicleType: query.vehicleType,
      });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(vr.referenceCode ILIKE :term OR vr.registrationNumber ILIKE :term OR vr.makeModel ILIKE :term OR student.cmsId ILIKE :term OR user.fullName ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const roomMap = await this.loadRoomNumbersMap(items.map((i) => i.studentId));

    return {
      data: items.map((item) =>
        toVehicleRegistrationResponseDto(
          item,
          roomMap.get(item.studentId) ?? null,
        ),
      ),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getRegistrationById(
    vehicleId: string,
    currentUser: AuthenticatedUser,
  ): Promise<VehicleRegistrationResponseDto> {
    const vehicle = await this.vehicleRepo.findOne({
      where: { id: vehicleId },
      relations: {
        student: { user: true },
        hostel: true,
        decidedByUser: true,
      },
    });

    if (currentUser.role === UserRole.STUDENT) {
      const isOwner = Boolean(
        vehicle &&
          ((currentUser.studentId &&
            vehicle.studentId === currentUser.studentId) ||
            vehicle.student?.userId === currentUser.sub),
      );
      if (!isOwner) {
        throw new ForbiddenException({
          message:
            'You do not have permission to access this vehicle registration',
          code: 'FORBIDDEN',
        });
      }
      const roomMap = await this.loadRoomNumbersMap([vehicle!.studentId]);
      return toVehicleRegistrationResponseDto(
        vehicle!,
        roomMap.get(vehicle!.studentId) ?? null,
      );
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (!vehicle) {
        throw new NotFoundException({
          message: 'Vehicle registration not found',
          code: 'VEHICLE_NOT_FOUND',
        });
      }
      if (vehicle.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only access vehicle registrations in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      const roomMap = await this.loadRoomNumbersMap([vehicle.studentId]);
      return toVehicleRegistrationResponseDto(
        vehicle,
        roomMap.get(vehicle.studentId) ?? null,
      );
    }

    if (!vehicle) {
      throw new NotFoundException({
        message: 'Vehicle registration not found',
        code: 'VEHICLE_NOT_FOUND',
      });
    }

    const roomMap = await this.loadRoomNumbersMap([vehicle.studentId]);
    return toVehicleRegistrationResponseDto(
      vehicle,
      roomMap.get(vehicle.studentId) ?? null,
    );
  }

  async decideRegistration(
    vehicleId: string,
    dto: VehicleDecisionDto,
    currentUser: AuthenticatedUser,
  ): Promise<VehicleRegistrationResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const vehicle = await manager.findOne(VehicleRegistration, {
        where: { id: vehicleId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!vehicle) {
        throw new NotFoundException({
          message: 'Vehicle registration not found',
          code: 'VEHICLE_NOT_FOUND',
        });
      }

      if (vehicle.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'You can only decide vehicle registrations in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      if (vehicle.status !== VehicleStatus.PENDING) {
        throw new ConflictException({
          message: `Vehicle registration has already been decided (${vehicle.status})`,
          code: 'VEHICLE_NOT_PENDING',
        });
      }

      const previousStatus = vehicle.status;
      vehicle.status = dto.decision;
      vehicle.decidedByUserId = currentUser.sub;
      vehicle.decidedAt = new Date();
      vehicle.managerRemarks = dto.remarks ?? null;

      await manager.save(VehicleRegistration, vehicle);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.VEHICLE_DECIDED,
          entityType: 'VehicleRegistration',
          entityId: vehicle.id,
          hostelId: vehicle.hostelId,
          previousValues: { status: previousStatus },
          newValues: {
            status: dto.decision,
            registrationNumber: vehicle.registrationNumber,
            vehicleType: vehicle.vehicleType,
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      return vehicle.id;
    });

    return this.loadDtoOrFail(updatedId);
  }

  private async loadDtoOrFail(
    vehicleId: string,
  ): Promise<VehicleRegistrationResponseDto> {
    const vehicle = await this.vehicleRepo.findOne({
      where: { id: vehicleId },
      relations: {
        student: { user: true },
        hostel: true,
        decidedByUser: true,
      },
    });
    if (!vehicle) {
      throw new NotFoundException({
        message: 'Vehicle registration not found',
        code: 'VEHICLE_NOT_FOUND',
      });
    }
    const roomMap = await this.loadRoomNumbersMap([vehicle.studentId]);
    return toVehicleRegistrationResponseDto(
      vehicle,
      roomMap.get(vehicle.studentId) ?? null,
    );
  }

  private async loadRoomNumbersMap(
    studentIds: string[],
  ): Promise<Map<string, string | null>> {
    const map = new Map<string, string | null>();
    const uniqueIds = [...new Set(studentIds)];
    if (uniqueIds.length === 0) {
      return map;
    }

    const allocations = await this.allocationRepo.find({
      where: { studentId: In(uniqueIds), isActive: true },
      relations: { room: true },
    });

    for (const alloc of allocations) {
      map.set(alloc.studentId, alloc.room?.roomNumber ?? null);
    }
    return map;
  }
}
