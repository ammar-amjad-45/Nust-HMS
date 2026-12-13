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
  Gender,
  ResidencyStatus,
  RoomStatus,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Bed } from '../rooms/entities/bed.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { User } from '../users/entities/user.entity';
import { Hostel } from './entities/hostel.entity';
import { HostelsService } from './hostels.service';

describe('HostelsService', () => {
  let service: HostelsService;
  let hostelRepo: { findOne: jest.Mock; find: jest.Mock };
  let floorRepo: { find: jest.Mock };
  let roomRepo: { find: jest.Mock };
  let bedRepo: { find: jest.Mock };
  let allocationRepo: { find: jest.Mock };
  let studentRepo: {
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let managerMock: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let auditService: { record: jest.Mock };

  const adminActor: AuthenticatedUser = {
    sub: 'admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
    studentId: null,
  };

  const managerActor: AuthenticatedUser = {
    sub: 'mgr-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  beforeEach(() => {
    hostelRepo = { findOne: jest.fn(), find: jest.fn() };
    floorRepo = { find: jest.fn().mockResolvedValue([]) };
    roomRepo = { find: jest.fn().mockResolvedValue([]) };
    bedRepo = { find: jest.fn().mockResolvedValue([]) };
    allocationRepo = { find: jest.fn().mockResolvedValue([]) };
    studentRepo = {
      count: jest.fn().mockResolvedValue(0),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        leftJoin: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      }),
    };
    managerMock = {
      findOne: jest.fn(),
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({
          id: data.id ?? 'new-id',
          createdAt: new Date('2026-12-13T10:00:00.000Z'),
          updatedAt: new Date('2026-12-13T10:00:00.000Z'),
          ...data,
        }),
      ),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new HostelsService(
      hostelRepo as any,
      floorRepo as any,
      roomRepo as any,
      bedRepo as any,
      allocationRepo as any,
      studentRepo as any,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('scopes findAll to assignedHostelId for HOSTEL_MANAGER', async () => {
    const empty = await service.findAll({
      ...managerActor,
      assignedHostelId: null,
    });
    expect(empty).toEqual([]);

    hostelRepo.findOne.mockResolvedValue({
      id: 'hostel-zak',
      name: 'Zakariya Hostel',
      code: 'ZAK',
      genderType: Gender.MALE,
      isActive: true,
      createdAt: new Date('2026-12-13T10:00:00.000Z'),
      updatedAt: new Date('2026-12-13T10:00:00.000Z'),
    });

    const list = await service.findAll(managerActor);
    expect(list).toHaveLength(1);
    expect(list[0].code).toBe('ZAK');
  });

  it('rejects duplicate hostel code/name with HOSTEL_CODE_CONFLICT on create', async () => {
    managerMock.findOne.mockResolvedValue({ id: 'existing' });
    await expect(
      service.create(
        { name: 'Zakariya Hostel', code: 'ZAK', genderType: Gender.MALE },
        adminActor,
      ),
    ).rejects.toMatchObject({
      response: { code: 'HOSTEL_CODE_CONFLICT' },
    });
  });

  it('creates hostel and writes HOSTEL_CREATED audit log', async () => {
    managerMock.findOne.mockResolvedValue(null);
    const created = await service.create(
      { name: 'Attar Hostel', code: 'ATT', genderType: Gender.MALE },
      adminActor,
    );

    expect(created.code).toBe('ATT');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.HOSTEL_CREATED,
        entityType: 'hostels',
      }),
      managerMock,
    );
  });

  it('denies cross-hostel structure and pending-allocations access for HOSTEL_MANAGER', async () => {
    await expect(
      service.getStructure('hostel-haj', managerActor),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.getPendingAllocations('hostel-haj', managerActor),
    ).rejects.toThrow(ForbiddenException);
    expect(hostelRepo.findOne).not.toHaveBeenCalled();
  });

  it('closes active allocation with HOSTEL_TRANSFER when reassigning a student to another hostel', async () => {
    managerMock.findOne
      .mockResolvedValueOnce({ id: 'hostel-haj', isActive: true }) // target hostel
      .mockResolvedValueOnce({
        id: 'student-1',
        userId: 'user-1',
        cmsId: '401001',
        hostelId: 'hostel-zak',
        residencyStatus: ResidencyStatus.ACTIVE,
        joiningDate: '2024-09-01',
        school: 'SEECS',
        department: 'CS',
        degree: 'BS CS',
        semester: 6,
      }) // student
      .mockResolvedValueOnce({ id: 'user-1', fullName: 'Ahmed Raza' }) // user
      .mockResolvedValueOnce({
        id: 'alloc-old',
        studentId: 'student-1',
        hostelId: 'hostel-zak',
        roomId: 'room-old',
        bedId: 'bed-old',
        isActive: true,
      }) // active allocation
      .mockResolvedValueOnce({ id: 'room-old', status: RoomStatus.OCCUPIED }); // old room

    const res = await service.assignStudent(
      'hostel-haj',
      { studentId: 'student-1', reason: 'Transfer' },
      adminActor,
    );

    expect(res.residencyStatus).toBe(ResidencyStatus.PENDING_ALLOCATION);
    expect(managerMock.save).toHaveBeenCalledWith(
      RoomAllocation,
      expect.objectContaining({
        id: 'alloc-old',
        isActive: false,
        releaseReason: 'HOSTEL_TRANSFER',
      }),
    );
    expect(managerMock.update).toHaveBeenCalledWith(
      Bed,
      { id: 'bed-old' },
      { status: BedStatus.AVAILABLE },
    );
    expect(managerMock.save).toHaveBeenCalledWith(
      Room,
      expect.objectContaining({ id: 'room-old', status: RoomStatus.AVAILABLE }),
    );
    expect(managerMock.update).toHaveBeenCalledWith(
      User,
      { id: 'user-1' },
      { assignedHostelId: 'hostel-haj' },
    );
    expect(auditService.record).toHaveBeenCalledTimes(2);
  });

  it('throws NOT_FOUND when assigning to non-existent hostel', async () => {
    managerMock.findOne.mockResolvedValue(null);
    await expect(
      service.assignStudent(
        'missing-hostel',
        { studentId: 'student-1' },
        adminActor,
      ),
    ).rejects.toThrow(NotFoundException);
  });
});
