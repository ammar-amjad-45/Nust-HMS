import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AttendanceAttempt } from '../attendance/entities/attendance-attempt.entity';
import { AttendanceCorrection } from '../attendance/entities/attendance-correction.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import {
  InvoiceStatus,
  LateFineMode,
  MaintenanceCategory,
  MaintenanceStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ClearanceRequest } from '../clearance/entities/clearance-request.entity';
import { SemesterFreezeRequest } from '../clearance/entities/semester-freeze-request.entity';
import { Complaint } from '../complaints/entities/complaint.entity';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { MaintenanceRequest } from '../maintenance/entities/maintenance-request.entity';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import { Bed } from '../rooms/entities/bed.entity';
import { Floor } from '../rooms/entities/floor.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { ReportsService } from './reports.service';

describe('ReportsService', () => {
  let service: ReportsService;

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

  const makeMockRepo = () => ({
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    createQueryBuilder: jest.fn(),
  });

  const mockHostelRepo = makeMockRepo();
  const mockFloorRepo = makeMockRepo();
  const mockRoomRepo = makeMockRepo();
  const mockBedRepo = makeMockRepo();
  const mockStudentRepo = makeMockRepo();
  const mockAttRepo = makeMockRepo();
  const mockAttemptRepo = makeMockRepo();
  const mockCorrRepo = makeMockRepo();
  const mockInvoiceRepo = makeMockRepo();
  const mockMaintRepo = makeMockRepo();
  const mockLeaveRepo = makeMockRepo();
  const mockComplaintRepo = makeMockRepo();
  const mockClearanceRepo = makeMockRepo();
  const mockFreezeRepo = makeMockRepo();

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: getRepositoryToken(Hostel), useValue: mockHostelRepo },
        { provide: getRepositoryToken(Floor), useValue: mockFloorRepo },
        { provide: getRepositoryToken(Room), useValue: mockRoomRepo },
        { provide: getRepositoryToken(Bed), useValue: mockBedRepo },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        {
          provide: getRepositoryToken(AttendanceRecord),
          useValue: mockAttRepo,
        },
        {
          provide: getRepositoryToken(AttendanceAttempt),
          useValue: mockAttemptRepo,
        },
        {
          provide: getRepositoryToken(AttendanceCorrection),
          useValue: mockCorrRepo,
        },
        { provide: getRepositoryToken(MessInvoice), useValue: mockInvoiceRepo },
        {
          provide: getRepositoryToken(MaintenanceRequest),
          useValue: mockMaintRepo,
        },
        {
          provide: getRepositoryToken(LeaveRequest),
          useValue: mockLeaveRepo,
        },
        {
          provide: getRepositoryToken(Complaint),
          useValue: mockComplaintRepo,
        },
        {
          provide: getRepositoryToken(ClearanceRequest),
          useValue: mockClearanceRepo,
        },
        {
          provide: getRepositoryToken(SemesterFreezeRequest),
          useValue: mockFreezeRepo,
        },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  it('rejects cross-hostel report queries for HOSTEL_MANAGER and invalid date ranges', async () => {
    await expect(
      service.getOccupancyReport({ hostelId: 'hostel-haj' }, managerZak),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getAttendanceReport(
        { fromDate: '2026-12-20', toDate: '2026-12-01' },
        adminUser,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes exact PKR totals in mess-billing report and averages resolution hours in maintenance report', async () => {
    mockInvoiceRepo.createQueryBuilder.mockReturnValue({
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          hostelId: 'hostel-zak',
          hostel: { name: 'Zakariya Hostel', code: 'ZAK' },
          status: InvoiceStatus.PAID,
          dueDate: '2026-12-25',
          baseMessAmount: '15000.00',
          messOffDeduction: '5700.00',
          adjustmentsTotal: '0.00',
          refundableSecurity: '0.00',
          lateFineApplied: '0.00',
          totalPayable: '15000.00',
          hasAttendanceDiscrepancy: false,
          lateFineScheduleSnapshot: {
            mode: LateFineMode.REPLACEMENT,
            stages: [],
          },
        },
        {
          hostelId: 'hostel-zak',
          hostel: { name: 'Zakariya Hostel', code: 'ZAK' },
          status: InvoiceStatus.UNPAID,
          dueDate: '2099-12-25',
          baseMessAmount: '20700.00',
          messOffDeduction: '0.00',
          adjustmentsTotal: '-700.00',
          refundableSecurity: '0.00',
          lateFineApplied: '0.00',
          totalPayable: '20000.00',
          hasAttendanceDiscrepancy: true,
          lateFineScheduleSnapshot: {
            mode: LateFineMode.REPLACEMENT,
            stages: [],
          },
        },
      ]),
    });

    const billingReport = await service.getMessBillingReport({}, adminUser);
    expect(billingReport.invoiceCount).toBe(2);
    expect(billingReport.totalCollectedPkr).toBe('15000.00');
    expect(billingReport.totalOutstandingPkr).toBe('20000.00');
    expect(billingReport.totalBilledPkr).toBe('35000.00');
    expect(billingReport.discrepancyInvoicesCount).toBe(1);

    mockMaintRepo.createQueryBuilder.mockReturnValue({
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          category: MaintenanceCategory.ELECTRICAL,
          status: MaintenanceStatus.COMPLETED,
          studentResolutionConfirmed: true,
          reopenCount: 1,
          createdAt: new Date('2026-12-10T10:00:00Z'),
          completedAt: new Date('2026-12-10T16:00:00Z'),
        },
        {
          category: MaintenanceCategory.PLUMBING,
          status: MaintenanceStatus.PENDING,
          studentResolutionConfirmed: false,
          reopenCount: 0,
          createdAt: new Date('2026-12-11T10:00:00Z'),
          completedAt: null,
        },
      ]),
    });

    const maintReport = await service.getMaintenanceReport({}, adminUser);
    expect(maintReport.totalRequests).toBe(2);
    expect(maintReport.averageResolutionHours).toBe(6);
    expect(maintReport.reopenedTotalCount).toBe(1);
    expect(maintReport.confirmedResolutionCount).toBe(1);
  });
});
