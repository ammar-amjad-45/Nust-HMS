import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  BedStatus,
  ResidencyStatus,
  RoomStatus,
  RoomType,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Student } from '../students/entities/student.entity';
import { AllocationsService } from './allocations.service';
import { Bed } from './entities/bed.entity';
import { RoomAllocation } from './entities/room-allocation.entity';
import { Room } from './entities/room.entity';
import { RoomsService } from './rooms.service';

describe('RoomsService & AllocationsService', () => {
  const adminActor: AuthenticatedUser = {
    sub: 'admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
    studentId: null,
  };

  const mgrZak: AuthenticatedUser = {
    sub: 'mgr-zak',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  describe('RoomsService', () => {
    let service: RoomsService;
    let managerMock: {
      findOne: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      save: jest.Mock;
    };
    let auditService: { record: jest.Mock };

    beforeEach(() => {
      managerMock = {
        findOne: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn((_entity, data) => data),
        save: jest.fn((_entity, data) =>
          Promise.resolve({
            id: data.id ?? 'created-id',
            createdAt: new Date('2026-12-13T10:00:00.000Z'),
            updatedAt: new Date('2026-12-13T10:00:00.000Z'),
            ...data,
          }),
        ),
      };
      const dataSource = {
        transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
          cb(managerMock),
        ),
      } as unknown as DataSource;
      auditService = { record: jest.fn().mockResolvedValue({}) };

      service = new RoomsService(
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        dataSource,
        auditService as unknown as AuditService,
      );
    });

    it('creates room with auto-created beds A, B up to capacity', async () => {
      managerMock.findOne
        .mockResolvedValueOnce({ id: 'floor-1', hostelId: 'hostel-zak' }) // floor
        .mockResolvedValueOnce(null); // duplicate check

      const room = await service.createRoom(
        'floor-1',
        { roomNumber: '101', roomType: RoomType.DOUBLE, capacity: 2 },
        adminActor,
      );

      expect(room.beds?.map((b) => b.bedLabel)).toEqual(['A', 'B']);
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.ROOM_CREATED }),
        managerMock,
      );
    });

    it('throws ROOM_AT_CAPACITY when adding bed beyond capacity', async () => {
      managerMock.findOne.mockResolvedValueOnce({
        id: 'room-1',
        hostelId: 'hostel-zak',
        capacity: 2,
      });
      managerMock.count.mockResolvedValueOnce(2);

      await expect(
        service.createBed('room-1', { bedLabel: 'C' }, adminActor),
      ).rejects.toMatchObject({
        response: { code: 'ROOM_AT_CAPACITY' },
      });
    });

    it('prevents setting occupied room to MAINTENANCE or shrinking capacity below bed count', async () => {
      managerMock.findOne.mockResolvedValueOnce({
        id: 'room-1',
        hostelId: 'hostel-zak',
        roomNumber: '101',
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      });
      managerMock.count.mockResolvedValueOnce(2);

      await expect(
        service.updateRoom('room-1', { capacity: 1 }, adminActor),
      ).rejects.toThrow(ConflictException);

      managerMock.findOne.mockResolvedValueOnce({
        id: 'room-1',
        hostelId: 'hostel-zak',
        roomNumber: '101',
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      });
      managerMock.count.mockResolvedValueOnce(1);

      await expect(
        service.updateRoom(
          'room-1',
          { status: RoomStatus.MAINTENANCE },
          adminActor,
        ),
      ).rejects.toMatchObject({ response: { code: 'ROOM_STATUS_CONFLICT' } });
    });
  });

  describe('AllocationsService', () => {
    let service: AllocationsService;
    let allocationRepo: {
      findOneOrFail: jest.Mock;
      createQueryBuilder: jest.Mock;
    };
    let managerMock: {
      findOne: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      save: jest.Mock;
    };
    let auditService: { record: jest.Mock };

    beforeEach(() => {
      allocationRepo = {
        findOneOrFail: jest.fn(),
        createQueryBuilder: jest.fn(),
      };
      managerMock = {
        findOne: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn((_entity, data) => data),
        save: jest.fn((_entity, data) =>
          Promise.resolve({
            id: data.id ?? 'alloc-1',
            createdAt: new Date('2026-12-13T10:00:00.000Z'),
            updatedAt: new Date('2026-12-13T10:00:00.000Z'),
            ...data,
          }),
        ),
      };
      const dataSource = {
        transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
          cb(managerMock),
        ),
      } as unknown as DataSource;
      auditService = { record: jest.fn().mockResolvedValue({}) };

      service = new AllocationsService(
        allocationRepo as any,
        dataSource,
        auditService as unknown as AuditService,
      );
    });

    it('forbids HOSTEL_MANAGER from querying another hostel via GET /allocations', async () => {
      await expect(
        service.findAll({ hostelId: 'hostel-haj' }, mgrZak),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects cross-hostel bed or student allocation with FORBIDDEN', async () => {
      managerMock.findOne.mockResolvedValueOnce({
        id: 'bed-1',
        hostelId: 'hostel-haj',
      });

      await expect(
        service.allocate({ studentId: 'student-1', bedId: 'bed-1' }, mgrZak),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allocates bed, marks room OCCUPIED when full, activates student, and writes audit log', async () => {
      managerMock.findOne
        .mockResolvedValueOnce({
          id: 'bed-1',
          roomId: 'room-1',
          hostelId: 'hostel-zak',
          status: BedStatus.AVAILABLE,
        }) // bed
        .mockResolvedValueOnce({
          id: 'room-1',
          floorId: 'floor-1',
          status: RoomStatus.AVAILABLE,
        }) // room
        .mockResolvedValueOnce({ id: 'floor-1', isActive: true }) // floor
        .mockResolvedValueOnce({
          id: 'student-1',
          hostelId: 'hostel-zak',
          residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
        }) // student
        .mockResolvedValueOnce(null) // existing bed alloc
        .mockResolvedValueOnce(null); // existing student alloc

      managerMock.count.mockResolvedValueOnce(0); // 0 non-occupied beds remain

      allocationRepo.findOneOrFail.mockResolvedValue({
        id: 'alloc-1',
        studentId: 'student-1',
        student: { cmsId: '401001', user: { fullName: 'Ahmed Raza' } },
        hostelId: 'hostel-zak',
        hostel: { name: 'Zakariya Hostel', code: 'ZAK' },
        floorId: 'floor-1',
        floor: { floorNumber: 1 },
        roomId: 'room-1',
        room: { roomNumber: '101' },
        bedId: 'bed-1',
        bed: { bedLabel: 'A' },
        allocatedByUserId: mgrZak.sub,
        releasedByUserId: null,
        allocatedAt: new Date('2026-12-13T10:00:00.000Z'),
        releasedAt: null,
        isActive: true,
        releaseReason: null,
        remarks: null,
        createdAt: new Date('2026-12-13T10:00:00.000Z'),
        updatedAt: new Date('2026-12-13T10:00:00.000Z'),
      });

      const res = await service.allocate(
        { studentId: 'student-1', bedId: 'bed-1' },
        mgrZak,
      );

      expect(res.isActive).toBe(true);
      expect(managerMock.save).toHaveBeenCalledWith(
        Bed,
        expect.objectContaining({ status: BedStatus.OCCUPIED }),
      );
      expect(managerMock.save).toHaveBeenCalledWith(
        Room,
        expect.objectContaining({ status: RoomStatus.OCCUPIED }),
      );
      expect(managerMock.save).toHaveBeenCalledWith(
        Student,
        expect.objectContaining({ residencyStatus: ResidencyStatus.ACTIVE }),
      );
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.ROOM_BED_ALLOCATED }),
        managerMock,
      );
    });

    it('throws ALLOCATION_NOT_FOUND when releasing non-existent allocation', async () => {
      managerMock.findOne.mockResolvedValueOnce(null);
      await expect(
        service.release(
          'missing-alloc',
          { releaseReason: 'CHECKOUT' },
          mgrZak,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
