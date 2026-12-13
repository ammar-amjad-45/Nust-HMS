import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { MaintenanceRequest } from './entities/maintenance-request.entity';
import { MaintenanceStatusHistory } from './entities/maintenance-status-history.entity';
import { MaintenanceService } from './maintenance.service';

describe('MaintenanceService', () => {
  let service: MaintenanceService;

  const studentUser: AuthenticatedUser = {
    sub: 'stu-user-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'student-a',
  };

  const managerZak: AuthenticatedUser = {
    sub: 'mgr-zak-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  const adminUser: AuthenticatedUser = {
    sub: 'admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: null,
    assignedHostelId: null,
    studentId: null,
  };

  const makeRequest = (
    overrides: Partial<MaintenanceRequest> = {},
  ): MaintenanceRequest =>
    ({
      id: 'mt-1',
      referenceCode: 'MT-2026-0001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      roomId: 'room-101',
      category: MaintenanceCategory.ELECTRICAL,
      priority: MaintenancePriority.MEDIUM,
      locationDescription: 'Room 101 Fan',
      description: 'Fan not spinning properly',
      photoUrls: [],
      status: MaintenanceStatus.PENDING,
      assignedToName: null,
      assignedToContact: null,
      assignedByUserId: null,
      assignedAt: null,
      completedByUserId: null,
      completedAt: null,
      completionRemarks: null,
      completionEvidenceUrl: null,
      studentResolutionConfirmed: false,
      studentConfirmedAt: null,
      studentConfirmationRemarks: null,
      reopenCount: 0,
      createdAt: new Date('2026-12-13T10:00:00Z'),
      updatedAt: new Date('2026-12-13T10:00:00Z'),
      deletedAt: null,
      student: {
        id: 'student-a',
        userId: 'stu-user-1',
        cmsId: '401001',
        user: { fullName: 'Ali Hamza' },
      } as unknown as Student,
      hostel: {
        id: 'hostel-zak',
        name: 'Zakariya Hostel',
        code: 'ZAK',
      } as unknown as Hostel,
      room: { id: 'room-101', roomNumber: '101' } as unknown as Room,
      assignedByUser: null,
      completedByUser: null,
      ...overrides,
    }) as MaintenanceRequest;

  const mockRequestRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockHistoryRepo = {
    find: jest.fn(),
  };
  const mockStudentRepo = {
    findOne: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn(),
  };
  const mockDataSource = {
    transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MaintenanceService,
        {
          provide: getRepositoryToken(MaintenanceRequest),
          useValue: mockRequestRepo,
        },
        {
          provide: getRepositoryToken(MaintenanceStatusHistory),
          useValue: mockHistoryRepo,
        },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: AuditService, useValue: mockAuditService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<MaintenanceService>(MaintenanceService);
  });

  it('rejects createRequest when student has no hostel or roomId belongs to another hostel', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 'student-a', hostelId: null }),
      };
      return cb(manager);
    });

    await expect(
      service.createRequest(
        {
          category: MaintenanceCategory.ELECTRICAL,
          locationDescription: 'Room 101',
          description: 'Light bulb fused',
        },
        studentUser,
      ),
    ).rejects.toThrow(ConflictException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce({ id: 'student-a', hostelId: 'hostel-zak' })
          .mockResolvedValueOnce({ id: 'room-haj', hostelId: 'hostel-haj' }),
      };
      return cb(manager);
    });

    await expect(
      service.createRequest(
        {
          category: MaintenanceCategory.ELECTRICAL,
          roomId: 'room-haj',
          locationDescription: 'Room 201',
          description: 'Socket issue',
        },
        studentUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('enforces student/manager RBAC and immediate 403 for unowned student getRequestById', async () => {
    mockRequestRepo.findOne.mockResolvedValue(null);
    await expect(
      service.getRequestById('missing-uuid', studentUser),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getRequestById('missing-uuid', adminUser),
    ).rejects.toThrow(NotFoundException);

    mockRequestRepo.findOne.mockResolvedValue(
      makeRequest({ hostelId: 'hostel-haj' }),
    );
    await expect(
      service.getRequestById('mt-1', managerZak),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getRequests({ hostelId: 'hostel-haj' }, managerZak),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks invalid status transitions on completed tickets and enforces confirm/reopen rules', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue(makeRequest({ status: MaintenanceStatus.COMPLETED })),
      };
      return cb(manager);
    });

    await expect(
      service.assignRequest(
        'mt-1',
        { assignedToName: 'Technician X' },
        managerZak,
      ),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.updateStatus(
        'mt-1',
        { status: MaintenanceStatus.IN_PROGRESS },
        managerZak,
      ),
    ).rejects.toThrow(ConflictException);

    // Reopen fails if not completed
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(makeRequest({ status: MaintenanceStatus.ASSIGNED }))
          .mockResolvedValueOnce({ id: 'student-a' }),
      };
      return cb(manager);
    });

    await expect(
      service.reopenRequest('mt-1', { reason: 'Still broken' }, studentUser),
    ).rejects.toThrow(ConflictException);

    // Confirm fails if already confirmed
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(
            makeRequest({
              status: MaintenanceStatus.COMPLETED,
              studentResolutionConfirmed: true,
            }),
          )
          .mockResolvedValueOnce({ id: 'student-a' }),
      };
      return cb(manager);
    });

    await expect(
      service.confirmResolution('mt-1', {}, studentUser),
    ).rejects.toThrow(ConflictException);
  });

  it('creates ticket auto-filling roomId from active RoomAllocation and records initial history', async () => {
    const createdReq = makeRequest();
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const qb = {
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        withDeleted: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      };
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce({ id: 'student-a', hostelId: 'hostel-zak' })
          .mockResolvedValueOnce({
            id: 'alloc-1',
            roomId: 'room-101',
            isActive: true,
          } as RoomAllocation),
        createQueryBuilder: jest.fn(() => qb),
        create: jest.fn((_cls, data) => ({ id: 'mt-1', ...data })),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });

    mockRequestRepo.findOne.mockResolvedValue(createdReq);
    mockHistoryRepo.find.mockResolvedValue([
      {
        id: 'hist-1',
        maintenanceRequestId: 'mt-1',
        changedByUserId: 'stu-user-1',
        changedByUser: {
          id: 'stu-user-1',
          fullName: 'Ali Hamza',
          identifier: '401001',
        },
        previousStatus: null,
        newStatus: MaintenanceStatus.PENDING,
        remarks: 'Maintenance request submitted by student',
        createdAt: new Date('2026-12-13T10:00:00Z'),
      },
    ]);

    const res = await service.createRequest(
      {
        category: MaintenanceCategory.ELECTRICAL,
        locationDescription: 'Room 101 Fan',
        description: 'Fan not spinning properly',
      },
      studentUser,
    );

    expect(res.referenceCode).toBe('MT-2026-0001');
    expect(res.room?.id).toBe('room-101');
    expect(res.history).toHaveLength(1);
    expect(res.history![0].newStatus).toBe(MaintenanceStatus.PENDING);
  });
});
