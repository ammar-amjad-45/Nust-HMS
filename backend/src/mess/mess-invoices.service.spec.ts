import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  InvoiceStatus,
  LateFineMode,
  PaymentChannel,
  ResponsibleDepartment,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { MessInvoiceAdjustment } from './entities/mess-invoice-adjustment.entity';
import { MessInvoice } from './entities/mess-invoice.entity';
import { MessPaymentVerification } from './entities/mess-payment-verification.entity';
import { MessConfigService } from './mess-config.service';
import { MessInvoicesService } from './mess-invoices.service';

describe('MessInvoicesService', () => {
  let service: MessInvoicesService;

  const adminUser: AuthenticatedUser = {
    sub: 'admin-user-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: null,
    assignedHostelId: null,
    studentId: null,
  };

  const managerZak: AuthenticatedUser = {
    sub: 'mgr-user-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  const studentA: AuthenticatedUser = {
    sub: 'stu-user-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'student-a',
  };

  const makeInvoice = (overrides: Partial<MessInvoice> = {}): MessInvoice =>
    ({
      id: 'inv-1',
      challanNumber: 'CH-202612-0001',
      oneBillReference: '10012026120001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      billingMonth: '2026-12',
      issueDate: '2026-12-01',
      dueDate: '2026-12-10',
      daysInMonth: 31,
      monthlyRateSnapshot: '20700.00',
      dailyRateSnapshot: '667.74',
      eligibleMessOffDays: 0,
      messOffDeduction: '0.00',
      refundableSecurity: '0.00',
      baseMessAmount: '20700.00',
      adjustmentsTotal: '0.00',
      lateFineScheduleSnapshot: {
        mode: LateFineMode.REPLACEMENT,
        stages: [
          { stage: 1, daysAfterDueDate: 1, percentage: 5 },
          { stage: 2, daysAfterDueDate: 10, percentage: 10 },
          { stage: 3, daysAfterDueDate: 20, percentage: 15 },
        ],
      },
      lateFineApplied: '0.00',
      totalPayable: '20700.00',
      status: InvoiceStatus.UNPAID,
      roomNumberSnapshot: '101',
      hasAttendanceDiscrepancy: false,
      discrepancyCount: 0,
      generatedByUserId: 'admin-user-1',
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      student: {
        id: 'student-a',
        userId: 'stu-user-1',
        cmsId: '401001',
        guardianName: 'Tariq Mahmood',
        school: 'SEECS',
        department: 'BS Computer Science',
        user: { fullName: 'Ali Hamza' },
      } as unknown as Student,
      hostel: {
        id: 'hostel-zak',
        name: 'Zakariya Hostel',
        code: 'ZAK',
      } as unknown as Hostel,
      ...overrides,
    }) as MessInvoice;

  const mockInvoiceRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockAdjustmentRepo = {
    find: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockVerificationRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
  };
  const mockStudentRepo = {
    findOne: jest.fn(),
  };
  const mockHostelRepo = {
    findOne: jest.fn(),
  };
  const mockMessConfigService = {
    getMessConfig: jest.fn(),
  };
  const mockAuditService = {
    record: jest.fn(),
  };
  const mockDataSource = {
    transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockMessConfigService.getMessConfig.mockResolvedValue({
      monthlyRatePkr: '20700.00',
      referenceDaysPerMonth: 31,
      maxMessOffDaysPerMonth: 12,
      defaultDueDayOfMonth: 10,
      lateFineMode: LateFineMode.REPLACEMENT,
      lateFineStages: [
        { stage: 1, daysAfterDueDate: 1, percentage: 5 },
        { stage: 2, daysAfterDueDate: 10, percentage: 10 },
        { stage: 3, daysAfterDueDate: 20, percentage: 15 },
      ],
      effectiveFrom: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessInvoicesService,
        { provide: getRepositoryToken(MessInvoice), useValue: mockInvoiceRepo },
        {
          provide: getRepositoryToken(MessInvoiceAdjustment),
          useValue: mockAdjustmentRepo,
        },
        {
          provide: getRepositoryToken(MessPaymentVerification),
          useValue: mockVerificationRepo,
        },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: getRepositoryToken(Hostel), useValue: mockHostelRepo },
        { provide: MessConfigService, useValue: mockMessConfigService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<MessInvoicesService>(MessInvoicesService);
  });

  it('rejects generateInvoices when dueDate is earlier than issueDate or hostel is missing', async () => {
    await expect(
      service.generateInvoices(
        {
          billingMonth: '2026-12',
          issueDate: '2026-12-15',
          dueDate: '2026-12-10',
        },
        adminUser,
      ),
    ).rejects.toThrow(BadRequestException);

    mockHostelRepo.findOne.mockResolvedValue(null);
    await expect(
      service.generateInvoices(
        {
          billingMonth: '2026-12',
          hostelId: 'missing-hostel',
          issueDate: '2026-12-01',
          dueDate: '2026-12-10',
        },
        adminUser,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('enforces strict hostel scope on getInvoices and immediate 403 for students on getInvoiceById', async () => {
    await expect(
      service.getInvoices({ hostelId: 'hostel-haj' }, managerZak),
    ).rejects.toThrow(ForbiddenException);

    mockInvoiceRepo.findOne.mockResolvedValue(null);
    await expect(
      service.getInvoiceById('random-uuid', studentA),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getInvoiceById('random-uuid', adminUser),
    ).rejects.toThrow(NotFoundException);

    const hajInvoice = makeInvoice({ hostelId: 'hostel-haj' });
    mockInvoiceRepo.findOne.mockResolvedValue(hajInvoice);
    await expect(
      service.getInvoiceById('inv-1', managerZak),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects zero/negative adjustments and PAID adjustments', async () => {
    await expect(
      service.addAdjustment(
        'inv-1',
        { amountDelta: '0.00', reason: 'No-op test' },
        adminUser,
      ),
    ).rejects.toThrow(ConflictException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue(makeInvoice({ status: InvoiceStatus.PAID })),
      };
      return cb(manager);
    });

    await expect(
      service.addAdjustment(
        'inv-1',
        { amountDelta: '-100.00', reason: 'Late credit' },
        adminUser,
      ),
    ).rejects.toThrow(ConflictException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue(makeInvoice()),
      };
      return cb(manager);
    });

    await expect(
      service.addAdjustment(
        'inv-1',
        { amountDelta: '-25000.00', reason: 'Excess credit' },
        adminUser,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects partial/mismatched payments and accepts exact full payment + frozen late fine', async () => {
    const unpaidInvoice = makeInvoice({
      dueDate: '2026-12-10',
      baseMessAmount: '20000.00',
      totalPayable: '20000.00',
    });

    // Payment settled on 2026-12-12 => 2 days overdue => Stage 1 (5% = 1000.00) => full total = 21000.00
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue({ ...unpaidInvoice }),
      };
      return cb(manager);
    });

    await expect(
      service.verifyPayment(
        'inv-1',
        {
          authorizedByName: 'Tariq Accounts',
          paymentChannel: PaymentChannel.ASKARI_BANK,
          bankTransactionRef: 'TX-1',
          amountVerified: '20000.00',
          paidAt: '2026-12-12T10:00:00.000Z',
        },
        adminUser,
      ),
    ).rejects.toThrow(ConflictException);

    const savedVerification = {
      id: 'ver-1',
      invoiceId: 'inv-1',
      responsibleDepartment: ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
      authorizedByName: 'Tariq Accounts',
      recordedByUserId: adminUser.sub,
      recordedByUser: {
        id: adminUser.sub,
        fullName: 'System Admin',
        identifier: 'admin.hms',
      },
      paymentChannel: PaymentChannel.ASKARI_BANK,
      bankTransactionRef: 'TX-2',
      amountVerified: '21000.00',
      paidAt: new Date('2026-12-12T10:00:00.000Z'),
      verifiedAt: new Date('2026-12-12T11:00:00.000Z'),
      remarks: 'Full settlement',
    };

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const inv = makeInvoice({
        dueDate: '2026-12-10',
        baseMessAmount: '20000.00',
        totalPayable: '20000.00',
      });
      const manager = {
        findOne: jest.fn().mockResolvedValue(inv),
        create: jest.fn((_cls, data) => data),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });

    mockInvoiceRepo.findOne.mockResolvedValue(
      makeInvoice({
        dueDate: '2026-12-10',
        baseMessAmount: '20000.00',
        lateFineApplied: '1000.00',
        totalPayable: '21000.00',
        status: InvoiceStatus.PAID,
      }),
    );
    mockAdjustmentRepo.find.mockResolvedValue([]);
    mockVerificationRepo.findOne.mockResolvedValue(savedVerification);

    const result = await service.verifyPayment(
      'inv-1',
      {
        authorizedByName: 'Tariq Accounts',
        paymentChannel: PaymentChannel.ASKARI_BANK,
        bankTransactionRef: 'TX-2',
        amountVerified: '21000.00',
        paidAt: '2026-12-12T10:00:00.000Z',
        remarks: 'Full settlement',
      },
      adminUser,
    );

    expect(result.status).toBe(InvoiceStatus.PAID);
    expect(result.lateFineApplied).toBe('1000.00');
    expect(result.currentTotalPayable).toBe('21000.00');
    expect(result.paymentVerification?.responsibleDepartment).toBe(
      ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
    );
    expect(mockAuditService.record).toHaveBeenCalledTimes(1);
  });
});
