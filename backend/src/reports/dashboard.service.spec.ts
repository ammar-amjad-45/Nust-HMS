import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { Announcement } from '../announcements/entities/announcement.entity';
import { AttendanceAttempt } from '../attendance/entities/attendance-attempt.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { ClearanceRequest } from '../clearance/entities/clearance-request.entity';
import { SemesterFreezeRequest } from '../clearance/entities/semester-freeze-request.entity';
import { Gender, ResidencyStatus, UserRole } from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Complaint } from '../complaints/entities/complaint.entity';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveExtension } from '../leaves/entities/leave-extension.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { MaintenanceRequest } from '../maintenance/entities/maintenance-request.entity';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { Bed } from '../rooms/entities/bed.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { SystemConfigService } from '../system-config/system-config.service';
import { VehicleRegistration } from '../vehicles/entities/vehicle-registration.entity';
import { VisitorRequest } from '../visitors/entities/visitor-request.entity';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;

  const studentUser: AuthenticatedUser = {
    sub: 'stu-user-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'student-a',
  };

  const unassignedManager: AuthenticatedUser = {
    sub: 'mgr-unassigned',
    identifier: 'mgr.none',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: null,
    assignedHostelId: null,
    studentId: null,
  };

  const assignedManager: AuthenticatedUser = {
    sub: 'mgr-zak',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  const makeMockRepo = () => ({
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    createQueryBuilder: jest.fn(() => ({
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(0),
      getMany: jest.fn().mockResolvedValue([]),
    })),
  });

  const mockStudentRepo = makeMockRepo();
  const mockHostelRepo = makeMockRepo();
  const mockComplaintRepo = makeMockRepo();
  const mockRoomRepo = makeMockRepo();
  const mockBedRepo = makeMockRepo();
  const mockAllocRepo = makeMockRepo();
  const mockAttRepo = makeMockRepo();
  const mockAttemptRepo = makeMockRepo();
  const mockLeaveRepo = makeMockRepo();
  const mockLeaveExtRepo = makeMockRepo();
  const mockInvoiceRepo = makeMockRepo();
  const mockMaintRepo = makeMockRepo();
  const mockVisitorRepo = makeMockRepo();
  const mockVehicleRepo = makeMockRepo();
  const mockAnnRepo = makeMockRepo();
  const mockNotifRepo = makeMockRepo();
  const mockFreezeRepo = makeMockRepo();
  const mockClearanceRepo = makeMockRepo();
  const mockAuditRepo = makeMockRepo();
  const mockSysConfig = {
    getAttendanceConfig: jest.fn().mockResolvedValue({
      windowStartTime: '22:30',
      windowEndTime: '23:30',
      timezone: 'Asia/Karachi',
      gpsAccuracyThresholdMeters: 50,
      maxGpsAttempts: 3,
    }),
  };
  const mockDataSource = {
    query: jest.fn().mockResolvedValue([{ cnt: '0' }]),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockDataSource.query.mockResolvedValue([{ cnt: '0' }]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: getRepositoryToken(Hostel), useValue: mockHostelRepo },
        { provide: getRepositoryToken(Room), useValue: mockRoomRepo },
        { provide: getRepositoryToken(Bed), useValue: mockBedRepo },
        {
          provide: getRepositoryToken(RoomAllocation),
          useValue: mockAllocRepo,
        },
        {
          provide: getRepositoryToken(AttendanceRecord),
          useValue: mockAttRepo,
        },
        {
          provide: getRepositoryToken(AttendanceAttempt),
          useValue: mockAttemptRepo,
        },
        { provide: getRepositoryToken(LeaveRequest), useValue: mockLeaveRepo },
        {
          provide: getRepositoryToken(LeaveExtension),
          useValue: mockLeaveExtRepo,
        },
        { provide: getRepositoryToken(MessInvoice), useValue: mockInvoiceRepo },
        {
          provide: getRepositoryToken(MaintenanceRequest),
          useValue: mockMaintRepo,
        },
        {
          provide: getRepositoryToken(VisitorRequest),
          useValue: mockVisitorRepo,
        },
        {
          provide: getRepositoryToken(VehicleRegistration),
          useValue: mockVehicleRepo,
        },
        { provide: getRepositoryToken(Complaint), useValue: mockComplaintRepo },
        { provide: getRepositoryToken(Announcement), useValue: mockAnnRepo },
        { provide: getRepositoryToken(Notification), useValue: mockNotifRepo },
        {
          provide: getRepositoryToken(SemesterFreezeRequest),
          useValue: mockFreezeRepo,
        },
        {
          provide: getRepositoryToken(ClearanceRequest),
          useValue: mockClearanceRepo,
        },
        { provide: getRepositoryToken(AuditLog), useValue: mockAuditRepo },
        { provide: SystemConfigService, useValue: mockSysConfig },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  it('throws 404 STUDENT_PROFILE_NOT_FOUND for missing student and 403 for unassigned manager', async () => {
    mockStudentRepo.findOne.mockResolvedValue(null);
    await expect(service.getStudentDashboard(studentUser)).rejects.toThrow(
      NotFoundException,
    );

    await expect(
      service.getManagerDashboard(unassignedManager),
    ).rejects.toThrow(ForbiddenException);
  });

  it('filters routineComplaintsOpen with isConfidentialAgainstManager=false on manager dashboard', async () => {
    mockHostelRepo.findOne.mockResolvedValue({
      id: 'hostel-zak',
      name: 'Zakariya Hostel',
      code: 'ZAK',
      genderType: Gender.MALE,
    });
    mockComplaintRepo.count.mockResolvedValueOnce(2);

    const res = await service.getManagerDashboard(assignedManager);

    expect(res.pendingQueues.routineComplaintsOpen).toBe(2);
    expect(mockComplaintRepo.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          hostelId: 'hostel-zak',
          isConfidentialAgainstManager: false,
        }),
      }),
    );
  });

  it('sorts unified student recentRequests across modules descending by createdAt', async () => {
    mockStudentRepo.findOne.mockResolvedValue({
      id: 'student-a',
      cmsId: '401001',
      residencyStatus: ResidencyStatus.ACTIVE,
      hostelId: 'hostel-zak',
      user: { fullName: 'Ali Hamza' },
      hostel: { id: 'hostel-zak', name: 'Zakariya', code: 'ZAK' },
    });
    mockLeaveRepo.find.mockResolvedValue([
      {
        id: 'l-1',
        referenceCode: 'LV-2026-0001',
        destination: 'Lahore',
        status: 'PENDING',
        createdAt: new Date('2026-12-10T10:00:00Z'),
      },
    ]);
    mockMaintRepo.find.mockResolvedValue([
      {
        id: 'm-1',
        referenceCode: 'MT-2026-0001',
        locationDescription: 'Room 101 Fan',
        status: 'PENDING',
        createdAt: new Date('2026-12-12T10:00:00Z'),
      },
    ]);

    const res = await service.getStudentDashboard(studentUser);
    expect(res.myRequests.recentRequests.map((r) => r.referenceCode)).toEqual([
      'MT-2026-0001',
      'LV-2026-0001',
    ]);
  });
});
