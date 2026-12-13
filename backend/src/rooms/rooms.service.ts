import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  BedStatus,
  RoomStatus,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { CreateBedDto } from './dto/create-bed.dto';
import { CreateFloorDto } from './dto/create-floor.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import {
  BedResponseDto,
  FloorResponseDto,
  RoomResponseDto,
  toBedResponseDto,
  toFloorResponseDto,
  toRoomResponseDto,
} from './dto/rooms.response.dto';
import { UpdateBedDto } from './dto/update-bed.dto';
import { UpdateFloorDto } from './dto/update-floor.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import { Bed } from './entities/bed.entity';
import { Floor } from './entities/floor.entity';
import { RoomAllocation } from './entities/room-allocation.entity';
import { Room } from './entities/room.entity';

@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Floor)
    private readonly floorRepo: Repository<Floor>,
    @InjectRepository(Room)
    private readonly roomRepo: Repository<Room>,
    @InjectRepository(Bed)
    private readonly bedRepo: Repository<Bed>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async createFloor(
    hostelId: string,
    dto: CreateFloorDto,
    currentUser: AuthenticatedUser,
  ): Promise<FloorResponseDto> {
    try {
      const saved = await this.dataSource.transaction(async (manager) => {
        const hostel = await manager.findOne(Hostel, {
          where: { id: hostelId },
        });
        if (!hostel) {
          throw new NotFoundException({
            message: 'Hostel not found',
            code: 'NOT_FOUND',
          });
        }

        const existing = await manager.findOne(Floor, {
          where: { hostelId, floorNumber: dto.floorNumber },
        });
        if (existing) {
          throw new ConflictException({
            message: 'Floor number already exists in this hostel',
            code: 'FLOOR_NUMBER_CONFLICT',
          });
        }

        const floor = manager.create(Floor, {
          hostelId,
          floorNumber: dto.floorNumber,
          label: dto.label,
          isActive: dto.isActive ?? true,
        });
        const created = await manager.save(Floor, floor);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.FLOOR_CREATED,
            entityType: 'floors',
            entityId: created.id,
            hostelId,
            previousValues: null,
            newValues: {
              floorNumber: created.floorNumber,
              label: created.label,
              isActive: created.isActive,
            },
          },
          manager,
        );

        return created;
      });

      return toFloorResponseDto(saved);
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'Floor number already exists in this hostel',
        'FLOOR_NUMBER_CONFLICT',
      );
      throw error;
    }
  }

  async updateFloor(
    floorId: string,
    dto: UpdateFloorDto,
    currentUser: AuthenticatedUser,
  ): Promise<FloorResponseDto> {
    const updated = await this.dataSource.transaction(async (manager) => {
      const floor = await manager.findOne(Floor, {
        where: { id: floorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!floor) {
        throw new NotFoundException({
          message: 'Floor not found',
          code: 'NOT_FOUND',
        });
      }

      const previousValues = {
        label: floor.label,
        isActive: floor.isActive,
      };

      if (dto.label !== undefined) floor.label = dto.label;
      if (dto.isActive !== undefined) floor.isActive = dto.isActive;

      const saved = await manager.save(Floor, floor);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.FLOOR_UPDATED,
          entityType: 'floors',
          entityId: saved.id,
          hostelId: saved.hostelId,
          previousValues,
          newValues: {
            label: saved.label,
            isActive: saved.isActive,
          },
        },
        manager,
      );

      return saved;
    });

    return toFloorResponseDto(updated);
  }

  async createRoom(
    floorId: string,
    dto: CreateRoomDto,
    currentUser: AuthenticatedUser,
  ): Promise<RoomResponseDto> {
    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const floor = await manager.findOne(Floor, {
          where: { id: floorId },
        });
        if (!floor) {
          throw new NotFoundException({
            message: 'Floor not found',
            code: 'NOT_FOUND',
          });
        }

        const existing = await manager.findOne(Room, {
          where: { hostelId: floor.hostelId, roomNumber: dto.roomNumber },
        });
        if (existing) {
          throw new ConflictException({
            message: 'Room number already exists in this hostel',
            code: 'ROOM_NUMBER_CONFLICT',
          });
        }

        const roomStatus = dto.status ?? RoomStatus.AVAILABLE;
        const room = manager.create(Room, {
          hostelId: floor.hostelId,
          floorId: floor.id,
          roomNumber: dto.roomNumber,
          roomType: dto.roomType,
          capacity: dto.capacity,
          status: roomStatus,
        });
        const savedRoom = await manager.save(Room, room);

        const autoCreateBeds = dto.autoCreateBeds ?? true;
        const createdBeds: Bed[] = [];

        if (autoCreateBeds) {
          const initialBedStatus =
            roomStatus === RoomStatus.MAINTENANCE
              ? BedStatus.MAINTENANCE
              : roomStatus === RoomStatus.INACTIVE
                ? BedStatus.INACTIVE
                : BedStatus.AVAILABLE;

          for (let i = 0; i < dto.capacity; i++) {
            const bedLabel = String.fromCharCode(65 + i);
            const bed = manager.create(Bed, {
              roomId: savedRoom.id,
              hostelId: floor.hostelId,
              bedLabel,
              status: initialBedStatus,
            });
            createdBeds.push(await manager.save(Bed, bed));
          }
        }

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.ROOM_CREATED,
            entityType: 'rooms',
            entityId: savedRoom.id,
            hostelId: savedRoom.hostelId,
            previousValues: null,
            newValues: {
              floorId: savedRoom.floorId,
              roomNumber: savedRoom.roomNumber,
              roomType: savedRoom.roomType,
              capacity: savedRoom.capacity,
              status: savedRoom.status,
              autoCreatedBeds: createdBeds.map((b) => b.bedLabel),
            },
          },
          manager,
        );

        return { savedRoom, createdBeds };
      });

      return toRoomResponseDto(result.savedRoom, result.createdBeds);
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'Room number already exists in this hostel',
        'ROOM_NUMBER_CONFLICT',
      );
      throw error;
    }
  }

  async updateRoom(
    roomId: string,
    dto: UpdateRoomDto,
    currentUser: AuthenticatedUser,
  ): Promise<RoomResponseDto> {
    try {
      const updated = await this.dataSource.transaction(async (manager) => {
        const room = await manager.findOne(Room, {
          where: { id: roomId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!room) {
          throw new NotFoundException({
            message: 'Room not found',
            code: 'NOT_FOUND',
          });
        }

        if (dto.roomNumber !== undefined && dto.roomNumber !== room.roomNumber) {
          const duplicate = await manager.findOne(Room, {
            where: {
              hostelId: room.hostelId,
              roomNumber: dto.roomNumber,
              id: Not(roomId),
            },
          });
          if (duplicate) {
            throw new ConflictException({
              message: 'Room number already exists in this hostel',
              code: 'ROOM_NUMBER_CONFLICT',
            });
          }
        }

        if (dto.capacity !== undefined) {
          const existingBedCount = await manager.count(Bed, {
            where: { roomId: room.id },
          });
          if (dto.capacity < existingBedCount) {
            throw new ConflictException({
              message:
                'Cannot shrink room capacity below existing number of beds',
              code: 'ROOM_CAPACITY_CONFLICT',
            });
          }
        }

        if (
          dto.status === RoomStatus.MAINTENANCE ||
          dto.status === RoomStatus.INACTIVE
        ) {
          const activeAllocCount = await manager.count(RoomAllocation, {
            where: { roomId: room.id, isActive: true },
          });
          if (activeAllocCount > 0) {
            throw new ConflictException({
              message:
                'Cannot set room to maintenance or inactive while active allocations exist',
              code: 'ROOM_STATUS_CONFLICT',
            });
          }
        }

        const previousValues = {
          roomNumber: room.roomNumber,
          roomType: room.roomType,
          capacity: room.capacity,
          status: room.status,
        };

        if (dto.roomNumber !== undefined) room.roomNumber = dto.roomNumber;
        if (dto.roomType !== undefined) room.roomType = dto.roomType;
        if (dto.capacity !== undefined) room.capacity = dto.capacity;
        if (dto.status !== undefined) room.status = dto.status;

        const saved = await manager.save(Room, room);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.ROOM_UPDATED,
            entityType: 'rooms',
            entityId: saved.id,
            hostelId: saved.hostelId,
            previousValues,
            newValues: {
              roomNumber: saved.roomNumber,
              roomType: saved.roomType,
              capacity: saved.capacity,
              status: saved.status,
            },
          },
          manager,
        );

        return saved;
      });

      return toRoomResponseDto(updated);
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'Room number already exists in this hostel',
        'ROOM_NUMBER_CONFLICT',
      );
      throw error;
    }
  }

  async createBed(
    roomId: string,
    dto: CreateBedDto,
    currentUser: AuthenticatedUser,
  ): Promise<BedResponseDto> {
    try {
      const saved = await this.dataSource.transaction(async (manager) => {
        const room = await manager.findOne(Room, {
          where: { id: roomId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!room) {
          throw new NotFoundException({
            message: 'Room not found',
            code: 'NOT_FOUND',
          });
        }

        const existingBedCount = await manager.count(Bed, {
          where: { roomId },
        });
        if (existingBedCount >= room.capacity) {
          throw new ConflictException({
            message: 'Room has reached maximum bed capacity',
            code: 'ROOM_AT_CAPACITY',
          });
        }

        const duplicate = await manager.findOne(Bed, {
          where: { roomId, bedLabel: dto.bedLabel },
        });
        if (duplicate) {
          throw new ConflictException({
            message: 'Bed label already exists in this room',
            code: 'BED_LABEL_CONFLICT',
          });
        }

        const bed = manager.create(Bed, {
          roomId: room.id,
          hostelId: room.hostelId,
          bedLabel: dto.bedLabel,
          status: dto.status ?? BedStatus.AVAILABLE,
        });
        const created = await manager.save(Bed, bed);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.BED_CREATED,
            entityType: 'beds',
            entityId: created.id,
            hostelId: created.hostelId,
            previousValues: null,
            newValues: {
              roomId: created.roomId,
              bedLabel: created.bedLabel,
              status: created.status,
            },
          },
          manager,
        );

        return created;
      });

      return toBedResponseDto(saved);
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'Bed label already exists in this room',
        'BED_LABEL_CONFLICT',
      );
      throw error;
    }
  }

  async updateBed(
    bedId: string,
    dto: UpdateBedDto,
    currentUser: AuthenticatedUser,
  ): Promise<BedResponseDto> {
    try {
      const updated = await this.dataSource.transaction(async (manager) => {
        const bed = await manager.findOne(Bed, {
          where: { id: bedId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!bed) {
          throw new NotFoundException({
            message: 'Bed not found',
            code: 'NOT_FOUND',
          });
        }

        if (dto.bedLabel !== undefined && dto.bedLabel !== bed.bedLabel) {
          const duplicate = await manager.findOne(Bed, {
            where: {
              roomId: bed.roomId,
              bedLabel: dto.bedLabel,
              id: Not(bedId),
            },
          });
          if (duplicate) {
            throw new ConflictException({
              message: 'Bed label already exists in this room',
              code: 'BED_LABEL_CONFLICT',
            });
          }
        }

        if (dto.status !== undefined) {
          const activeAllocation = await manager.findOne(RoomAllocation, {
            where: { bedId: bed.id, isActive: true },
          });
          if (activeAllocation) {
            throw new ConflictException({
              message:
                'Cannot manually update status of a bed with an active allocation',
              code: 'BED_ALREADY_OCCUPIED',
            });
          }
        }

        const previousValues = {
          bedLabel: bed.bedLabel,
          status: bed.status,
        };

        if (dto.bedLabel !== undefined) bed.bedLabel = dto.bedLabel;
        if (dto.status !== undefined) bed.status = dto.status;

        const saved = await manager.save(Bed, bed);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.BED_UPDATED,
            entityType: 'beds',
            entityId: saved.id,
            hostelId: saved.hostelId,
            previousValues,
            newValues: {
              bedLabel: saved.bedLabel,
              status: saved.status,
            },
          },
          manager,
        );

        return saved;
      });

      return toBedResponseDto(updated);
    } catch (error) {
      this.rethrowIfUniqueViolation(
        error,
        'Bed label already exists in this room',
        'BED_LABEL_CONFLICT',
      );
      throw error;
    }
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
