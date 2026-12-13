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
  AuditAction,
  UserRole,
  VehicleStatus,
  VehicleType,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Student } from '../students/entities/student.entity';
import { VehicleRegistration } from './entities/vehicle-registration.entity';
import { VehiclesService } from './vehicles.service';

describe('VehiclesService', () => {
  let service: VehiclesService;

  const studentA: AuthenticatedUser = {
    sub: 'stu-user-a',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'student-a',
  };

  const managerZak: AuthenticatedUser = {
    sub: 'mgr-zak',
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

  const makeVehicle = (
    overrides: Partial<VehicleRegistration> = {},
  ): VehicleRegistration =>
    ({
      id: 'vh-1',
      referenceCode: 'VH-2026-0001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      registrationNumber: 'ICT-9999',
      vehicleType: VehicleType.MOTORCYCLE,
      makeModel: 'Honda CD 70',
      colour: 'Black',
      ownershipInfo: 'Father',
      engineNumber: null,
      chassisNumber: null,
      drivingLicenceNumber: null,
      parkingReason: 'Commute',
      documentUrls: [],
      status: VehicleStatus.PENDING,
      decidedByUserId: null,
      decidedAt: null,
      managerRemarks: null,
      createdAt: new Date('2026-12-13T10:00:00Z'),
      updatedAt: new Date('2026-12-13T10:00:00Z'),
      deletedAt: null,
      student: {
        id: 'student-a',
        userId: 'stu-user-a',
        cmsId: '401001',
        user: { fullName: 'Ali Hamza' },
      } as unknown as Student,
      hostel: {
        id: 'hostel-zak',
        name: 'Zakariya Hostel',
        code: 'ZAK',
      } as unknown as Hostel,
      decidedByUser: null,
      ...overrides,
    }) as VehicleRegistration;

  const mockVehicleRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockStudentRepo = {
    findOne: jest.fn(),
  };
  const mockAllocationRepo = {
    find: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn(),
  };
  const mockDataSource = {
    transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockAllocationRepo.find.mockResolvedValue([
      { studentId: 'student-a', room: { roomNumber: '101' } },
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VehiclesService,
        {
          provide: getRepositoryToken(VehicleRegistration),
          useValue: mockVehicleRepo,
        },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        {
          provide: getRepositoryToken(RoomAllocation),
          useValue: mockAllocationRepo,
        },
        { provide: AuditService, useValue: mockAuditService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<VehiclesService>(VehiclesService);
  });

  it('rejects active/pending duplicate plate and unassigned student on createRegistration', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 'student-a', hostelId: null }),
      };
      return cb(manager);
    });

    await expect(
      service.createRegistration(
        {
          registrationNumber: 'ict-9999',
          vehicleType: VehicleType.MOTORCYCLE,
          makeModel: 'Honda',
          colour: 'Black',
          ownershipInfo: 'Self',
        },
        studentA,
      ),
    ).rejects.toThrow(ConflictException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(makeVehicle()),
      };
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 'student-a', hostelId: 'hostel-zak' }),
        createQueryBuilder: jest.fn(() => qb),
      };
      return cb(manager);
    });

    await expect(
      service.createRegistration(
        {
          registrationNumber: 'ict-9999',
          vehicleType: VehicleType.MOTORCYCLE,
          makeModel: 'Honda',
          colour: 'Black',
          ownershipInfo: 'Self',
        },
        studentA,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces immediate 403 for student non-owner and cross-hostel manager isolation', async () => {
    mockVehicleRepo.findOne.mockResolvedValue(null);
    await expect(
      service.getRegistrationById('missing', studentA),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.getRegistrationById('missing', adminUser),
    ).rejects.toThrow(NotFoundException);

    mockVehicleRepo.findOne.mockResolvedValue(
      makeVehicle({ hostelId: 'hostel-haj' }),
    );
    await expect(
      service.getRegistrationById('vh-1', managerZak),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getRegistrations({ hostelId: 'hostel-haj' }, managerZak),
    ).rejects.toThrow(ForbiddenException);
  });

  it('decides PENDING registration with roomNumber populated and audit log, rejecting repeat decisions', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const vehicle = makeVehicle();
      const manager = {
        findOne: jest.fn().mockResolvedValue(vehicle),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });
    mockVehicleRepo.findOne.mockResolvedValue(
      makeVehicle({
        status: VehicleStatus.APPROVED,
        decidedByUserId: managerZak.sub,
        decidedAt: new Date('2026-12-13T11:00:00Z'),
        managerRemarks: 'Approved',
      }),
    );

    const res = await service.decideRegistration(
      'vh-1',
      { decision: VehicleStatus.APPROVED, remarks: 'Approved' },
      managerZak,
    );

    expect(res.status).toBe(VehicleStatus.APPROVED);
    expect(res.student.roomNumber).toBe('101');
    expect(mockAuditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.VEHICLE_DECIDED }),
      expect.anything(),
    );

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue(makeVehicle({ status: VehicleStatus.APPROVED })),
      };
      return cb(manager);
    });

    await expect(
      service.decideRegistration(
        'vh-1',
        { decision: VehicleStatus.REJECTED },
        managerZak,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
