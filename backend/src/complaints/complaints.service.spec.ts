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
  ComplaintCategory,
  ComplaintStatus,
  NotificationType,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { Student } from '../students/entities/student.entity';
import { ComplaintsService } from './complaints.service';
import { Complaint } from './entities/complaint.entity';

describe('ComplaintsService', () => {
  let service: ComplaintsService;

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
    confidentialComplaintsAuthorized: true,
  };

  const makeComplaint = (overrides: Partial<Complaint> = {}): Complaint =>
    ({
      id: 'cm-1',
      referenceCode: 'CM-2026-0001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      category: ComplaintCategory.CLEANLINESS,
      isConfidentialAgainstManager: false,
      subject: 'Corridor cleanliness',
      description: 'Corridor needs sweeping',
      attachmentUrls: [],
      status: ComplaintStatus.SUBMITTED,
      handledByUserId: null,
      handledAt: null,
      resolutionRemarks: null,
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
      handledByUser: null,
      ...overrides,
    }) as Complaint;

  const mockComplaintRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockStudentRepo = {
    findOne: jest.fn(),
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
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ComplaintsService,
        { provide: getRepositoryToken(Complaint), useValue: mockComplaintRepo },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: AuditService, useValue: mockAuditService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<ComplaintsService>(ComplaintsService);
  });

  it('sets isConfidentialAgainstManager=true for ADMIN_GRIEVANCE and blocks unassigned students', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 'student-a', hostelId: null }),
      };
      return cb(manager);
    });

    await expect(
      service.createComplaint(
        {
          category: ComplaintCategory.ADMIN_GRIEVANCE,
          subject: 'Admin grievance',
          description: 'Confidential grievance description',
        },
        studentA,
      ),
    ).rejects.toThrow(ConflictException);

    let capturedCreateData: Record<string, unknown> | undefined;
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
          .mockResolvedValue({ id: 'student-a', hostelId: 'hostel-zak' }),
        createQueryBuilder: jest.fn(() => qb),
        create: jest.fn((_cls, data: Record<string, unknown>) => {
          capturedCreateData = data;
          return { id: 'cm-conf', ...data };
        }),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });
    mockComplaintRepo.findOne.mockResolvedValue(
      makeComplaint({
        id: 'cm-conf',
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        isConfidentialAgainstManager: true,
      }),
    );

    const created = await service.createComplaint(
      {
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        subject: 'Admin grievance',
        description: 'Confidential grievance description',
      },
      studentA,
    );

    expect(capturedCreateData?.isConfidentialAgainstManager).toBe(true);
    expect(created.isConfidentialAgainstManager).toBe(true);
  });

  it('strictly blocks HOSTEL_MANAGER from listing, reading, or updating confidential grievances', async () => {
    await expect(
      service.getComplaints({ confidentialOnly: true }, managerZak),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getComplaints(
        { category: ComplaintCategory.ADMIN_GRIEVANCE },
        managerZak,
      ),
    ).rejects.toThrow(ForbiddenException);

    const confidential = makeComplaint({
      category: ComplaintCategory.ADMIN_GRIEVANCE,
      isConfidentialAgainstManager: true,
    });
    mockComplaintRepo.findOne.mockResolvedValue(confidential);

    await expect(
      service.getComplaintById('cm-1', managerZak),
    ).rejects.toThrow(ForbiddenException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue(confidential),
      };
      return cb(manager);
    });

    await expect(
      service.updateStatus(
        'cm-1',
        {
          status: ComplaintStatus.RESOLVED,
          resolutionRemarks: 'Manager trying to close confidential grievance',
        },
        managerZak,
      ),
    ).rejects.toThrow(ForbiddenException);

    mockComplaintRepo.findOne.mockResolvedValue(null);
    await expect(
      service.getComplaintById('missing', studentA),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.getComplaintById('missing', adminUser),
    ).rejects.toThrow(NotFoundException);
  });

  it('allows SYSTEM_ADMIN to resolve confidential complaint and emits in-app notification + audit', async () => {
    const confidential = makeComplaint({
      category: ComplaintCategory.ADMIN_GRIEVANCE,
      isConfidentialAgainstManager: true,
    });

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(confidential)
          .mockResolvedValueOnce({ id: 'student-a', userId: 'stu-user-a' }),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });

    mockComplaintRepo.findOne.mockResolvedValue(
      makeComplaint({
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        isConfidentialAgainstManager: true,
        status: ComplaintStatus.RESOLVED,
        handledByUserId: adminUser.sub,
        handledAt: new Date('2026-12-13T12:00:00Z'),
        resolutionRemarks: 'Resolved by Admin',
      }),
    );

    const res = await service.updateStatus(
      'cm-1',
      {
        status: ComplaintStatus.RESOLVED,
        resolutionRemarks: 'Resolved by Admin',
      },
      adminUser,
    );

    expect(res.status).toBe(ComplaintStatus.RESOLVED);
    expect(mockAuditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.COMPLAINT_UPDATED }),
      expect.anything(),
    );
    expect(mockNotificationsService.createForUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'stu-user-a',
        type: NotificationType.COMPLAINT,
      }),
      expect.anything(),
    );
  });
});
