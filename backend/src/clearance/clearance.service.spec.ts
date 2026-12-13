import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  BedStatus,
  ClearanceStageStatus,
  ClearanceStatus,
  InvoiceStatus,
  LateFineMode,
  NotificationType,
  ResidencyStatus,
  RoomStatus,
  SemesterFreezeStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { Bed } from '../rooms/entities/bed.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { ClearanceService } from './clearance.service';
import { ClearanceRequest } from './entities/clearance-request.entity';
import { SemesterFreezeRequest } from './entities/semester-freeze-request.entity';

describe('ClearanceService', () => {
  let service: ClearanceService;

  const studentUser: AuthenticatedUser = {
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

  const makeFreeze = (
    overrides: Partial<SemesterFreezeRequest> = {},
  ): SemesterFreezeRequest =>
    ({
      id: 'sf-1',
      referenceCode: 'SF-2026-0001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      leavingDate: '2026-12-20',
      expectedRejoinDate: '2027-02-15',
      reason: 'Medical leave',
      supportingDocumentUrl: null,
      status: SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
      managerReviewedByUserId: null,
      managerReviewedAt: null,
      managerRemarks: null,
      finalDecidedByUserId: null,
      finalDecidedAt: null,
      finalAuthorizedByName: null,
      finalRemarks: null,
      createdAt: new Date('2026-12-13T10:00:00Z'),
      updatedAt: new Date('2026-12-13T10:00:00Z'),
      deletedAt: null,
      student: {
        id: 'student-a',
        userId: 'stu-user-a',
        cmsId: '401001',
        residencyStatus: ResidencyStatus.ACTIVE,
        user: { fullName: 'Ali Hamza' },
      } as unknown as Student,
      hostel: { id: 'hostel-zak', name: 'Zakariya Hostel', code: 'ZAK' },
      managerReviewedByUser: null,
      finalDecidedByUser: null,
      ...overrides,
    }) as SemesterFreezeRequest;

  const makeClearance = (
    overrides: Partial<ClearanceRequest> = {},
  ): ClearanceRequest =>
    ({
      id: 'cl-1',
      referenceCode: 'CL-2026-0001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      plannedCheckoutDate: '2026-12-28',
      reason: 'Degree completion',
      status: ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
      hostelStageStatus: ClearanceStageStatus.PENDING,
      roomConditionOk: null,
      inventoryCheckedOk: null,
      keysAndCardReturned: null,
      damageChargesPkr: '0.00',
      hostelVerifiedByUserId: null,
      hostelVerifiedAt: null,
      hostelRemarks: null,
      messStageStatus: ClearanceStageStatus.PENDING,
      unpaidMessDuesSnapshot: '0.00',
      messAuthorizedByName: null,
      messVerifiedByUserId: null,
      messVerifiedAt: null,
      messRemarks: null,
      feeStageStatus: ClearanceStageStatus.PENDING,
      securityRefundAmountPkr: '0.00',
      feeAuthorizedByName: null,
      feeVerifiedByUserId: null,
      feeVerifiedAt: null,
      feeRemarks: null,
      completedAt: null,
      createdAt: new Date('2026-12-13T10:00:00Z'),
      updatedAt: new Date('2026-12-13T10:00:00Z'),
      deletedAt: null,
      student: {
        id: 'student-a',
        userId: 'stu-user-a',
        cmsId: '401001',
        residencyStatus: ResidencyStatus.ACTIVE,
        user: { fullName: 'Ali Hamza' },
      } as unknown as Student,
      hostel: { id: 'hostel-zak', name: 'Zakariya Hostel', code: 'ZAK' },
      hostelVerifiedByUser: null,
      messVerifiedByUser: null,
      feeVerifiedByUser: null,
      ...overrides,
    }) as ClearanceRequest;

  const mockFreezeRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockClearanceRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockStudentRepo = {
    findOne: jest.fn(),
  };
  const mockInvoiceRepo = {
    find: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn(),
  };
  const mockNotificationsService = {
    createForUser: jest.fn(),
  };
  const mockDataSource = {
    transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockInvoiceRepo.find.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClearanceService,
        {
          provide: getRepositoryToken(SemesterFreezeRequest),
          useValue: mockFreezeRepo,
        },
        {
          provide: getRepositoryToken(ClearanceRequest),
          useValue: mockClearanceRepo,
        },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: getRepositoryToken(MessInvoice), useValue: mockInvoiceRepo },
        { provide: AuditService, useValue: mockAuditService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<ClearanceService>(ClearanceService);
  });

  it('rejects invalid freeze dates and duplicate active freeze requests', async () => {
    await expect(
      service.createSemesterFreeze(
        {
          leavingDate: '2026-12-20',
          expectedRejoinDate: '2026-12-10',
          reason: 'Invalid range',
        },
        studentUser,
      ),
    ).rejects.toThrow(BadRequestException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce({ id: 'student-a', hostelId: 'hostel-zak' })
          .mockResolvedValueOnce(makeFreeze()),
      };
      return cb(manager);
    });

    await expect(
      service.createSemesterFreeze(
        {
          leavingDate: '2026-12-20',
          expectedRejoinDate: '2027-02-15',
          reason: 'Duplicate request',
        },
        studentUser,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces freeze state machine and updates student residencyStatus to FROZEN on DD Hostels approval', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue(
            makeFreeze({ status: SemesterFreezeStatus.PENDING_MANAGER_REVIEW }),
          ),
      };
      return cb(manager);
    });

    await expect(
      service.finalDecisionFreeze(
        'sf-1',
        { decision: 'APPROVED', authorizedByName: 'DD Hostels' },
        adminUser,
      ),
    ).rejects.toThrow(ConflictException);

    const freezeObj = makeFreeze({
      status: SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS,
    });
    const studentObj = {
      id: 'student-a',
      userId: 'stu-user-a',
      residencyStatus: ResidencyStatus.ACTIVE,
    } as Student;

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(freezeObj)
          .mockResolvedValueOnce(studentObj),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });

    mockFreezeRepo.findOne.mockResolvedValue(
      makeFreeze({
        status: SemesterFreezeStatus.APPROVED,
        finalAuthorizedByName: 'Col Kamran',
        student: {
          ...makeFreeze().student,
          residencyStatus: ResidencyStatus.FROZEN,
        } as unknown as Student,
      }),
    );

    const approved = await service.finalDecisionFreeze(
      'sf-1',
      {
        decision: 'APPROVED',
        authorizedByName: 'Col Kamran',
        remarks: 'Approved by DD Hostels',
      },
      adminUser,
    );

    expect(approved.status).toBe(SemesterFreezeStatus.APPROVED);
    expect(studentObj.residencyStatus).toBe(ResidencyStatus.FROZEN);
    expect(mockAuditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.SEMESTER_FREEZE_DECIDED }),
      expect.anything(),
    );
    expect(mockNotificationsService.createForUser).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.CLEARANCE }),
      expect.anything(),
    );
  });

  it('blocks Mess Stage clearing while unpaid mess invoices exist (409 CLEARANCE_UNPAID_MESS_DUES)', async () => {
    const unpaidInv: Partial<MessInvoice> = {
      id: 'inv-1',
      dueDate: '2026-12-25',
      baseMessAmount: '15000.00',
      adjustmentsTotal: '0.00',
      refundableSecurity: '0.00',
      status: InvoiceStatus.UNPAID,
      lateFineScheduleSnapshot: {
        mode: LateFineMode.REPLACEMENT,
        stages: [],
      },
    };

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue(
          makeClearance({ status: ClearanceStatus.MESS_CLEARANCE_PENDING }),
        ),
        getRepository: jest.fn(() => ({
          find: jest.fn().mockResolvedValue([unpaidInv]),
        })),
      };
      return cb(manager);
    });

    await expect(
      service.verifyMessStage(
        'cl-1',
        { decision: 'CLEARED', authorizedByName: 'Mess Accountant' },
        adminUser,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('auto-releases active room/bed and sets residencyStatus=CLEARED on Fee Stage CLEARED', async () => {
    const clearanceObj = makeClearance({
      status: ClearanceStatus.FEE_CLEARANCE_PENDING,
      hostelStageStatus: ClearanceStageStatus.CLEARED,
      messStageStatus: ClearanceStageStatus.CLEARED,
    });
    const studentObj = {
      id: 'student-a',
      userId: 'stu-user-a',
      residencyStatus: ResidencyStatus.ACTIVE,
    } as Student;
    const allocObj = {
      id: 'alloc-1',
      studentId: 'student-a',
      bedId: 'bed-1',
      roomId: 'room-1',
      isActive: true,
    } as RoomAllocation;
    const bedObj = { id: 'bed-1', status: BedStatus.OCCUPIED } as Bed;
    const roomObj = { id: 'room-1', status: RoomStatus.OCCUPIED } as Room;

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn((entityCls) => {
          if (entityCls === ClearanceRequest) return clearanceObj;
          if (entityCls === Student) return studentObj;
          if (entityCls === RoomAllocation) return allocObj;
          if (entityCls === Bed) return bedObj;
          if (entityCls === Room) return roomObj;
          return null;
        }),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });

    mockClearanceRepo.findOne.mockResolvedValue(
      makeClearance({
        status: ClearanceStatus.FULLY_CLEARED,
        feeStageStatus: ClearanceStageStatus.CLEARED,
        securityRefundAmountPkr: '10000.00',
        completedAt: new Date(),
        student: {
          ...makeClearance().student,
          residencyStatus: ResidencyStatus.CLEARED,
        } as unknown as Student,
      }),
    );

    const res = await service.verifyFeeStage(
      'cl-1',
      {
        decision: 'CLEARED',
        authorizedByName: 'Fee Section Officer',
        securityRefundAmountPkr: '10000.00',
      },
      adminUser,
    );

    expect(res.status).toBe(ClearanceStatus.FULLY_CLEARED);
    expect(allocObj.isActive).toBe(false);
    expect(allocObj.releaseReason).toBe('FINAL_CLEARANCE');
    expect(bedObj.status).toBe(BedStatus.AVAILABLE);
    expect(roomObj.status).toBe(RoomStatus.AVAILABLE);
    expect(studentObj.residencyStatus).toBe(ResidencyStatus.CLEARED);
    expect(mockAuditService.record).toHaveBeenCalledTimes(2);
  });

  it('requires all 3 inspection flags to clear Hostel Stage and enforces hostel scope', async () => {
    await expect(
      service.verifyHostelStage(
        'cl-1',
        {
          decision: 'CLEARED',
          roomConditionOk: true,
          inventoryCheckedOk: false,
          keysAndCardReturned: true,
          remarks: 'Missing inventory check',
        },
        managerZak,
      ),
    ).rejects.toThrow(BadRequestException);

    mockClearanceRepo.findOne.mockResolvedValue(
      makeClearance({ hostelId: 'hostel-haj' }),
    );
    await expect(
      service.getClearanceById('cl-1', managerZak),
    ).rejects.toThrow(ForbiddenException);
  });
});
