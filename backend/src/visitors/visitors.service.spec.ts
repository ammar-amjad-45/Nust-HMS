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
  AuditAction,
  UserRole,
  VisitorRequestStatus,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { VisitorRequest } from './entities/visitor-request.entity';
import { VisitorsService } from './visitors.service';

describe('VisitorsService', () => {
  let service: VisitorsService;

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

  const makeVisitor = (
    overrides: Partial<VisitorRequest> = {},
  ): VisitorRequest =>
    ({
      id: 'vs-1',
      referenceCode: 'VS-2026-0001',
      studentId: 'student-a',
      hostelId: 'hostel-zak',
      visitorName: 'Salman Tariq',
      visitorCnic: '35202-1112223-1',
      visitorPhone: '+92-300-5551234',
      relationship: 'Brother',
      visitDate: '2027-01-10',
      expectedArrivalTime: '16:00',
      purpose: 'Delivering books',
      status: VisitorRequestStatus.PENDING,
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
    }) as VisitorRequest;

  const mockVisitorRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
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
        VisitorsService,
        { provide: getRepositoryToken(VisitorRequest), useValue: mockVisitorRepo },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: AuditService, useValue: mockAuditService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<VisitorsService>(VisitorsService);
  });

  it('rejects past visitDate with VISITOR_DATE_INVALID and unassigned hostel with 409', async () => {
    await expect(
      service.createRequest(
        {
          visitorName: 'Salman',
          visitorCnic: '35202-1112223-1',
          visitorPhone: '+923005551234',
          relationship: 'Brother',
          visitDate: '2020-01-01',
          expectedArrivalTime: '15:00',
          purpose: 'Past visit',
        },
        studentA,
      ),
    ).rejects.toThrow(BadRequestException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest.fn().mockResolvedValue({ id: 'student-a', hostelId: null }),
      };
      return cb(manager);
    });

    await expect(
      service.createRequest(
        {
          visitorName: 'Salman',
          visitorCnic: '35202-1112223-1',
          visitorPhone: '+923005551234',
          relationship: 'Brother',
          visitDate: '2099-01-10',
          expectedArrivalTime: '15:00',
          purpose: 'Valid future date',
        },
        studentA,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces immediate 403 for student non-owner and cross-hostel manager isolation', async () => {
    mockVisitorRepo.findOne.mockResolvedValue(null);
    await expect(service.getRequestById('missing', studentA)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getRequestById('missing', adminUser)).rejects.toThrow(
      NotFoundException,
    );

    mockVisitorRepo.findOne.mockResolvedValue(
      makeVisitor({ hostelId: 'hostel-haj' }),
    );
    await expect(service.getRequestById('vs-1', managerZak)).rejects.toThrow(
      ForbiddenException,
    );

    await expect(
      service.getRequests({ hostelId: 'hostel-haj' }, managerZak),
    ).rejects.toThrow(ForbiddenException);
  });

  it('approves PENDING visitor request once with NUST_CAMPUS_ONLY scope and audit log', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const req = makeVisitor();
      const manager = {
        findOne: jest.fn().mockResolvedValue(req),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });
    mockVisitorRepo.findOne.mockResolvedValue(
      makeVisitor({
        status: VisitorRequestStatus.APPROVED,
        decidedByUserId: managerZak.sub,
        decidedAt: new Date('2026-12-13T11:00:00Z'),
        managerRemarks: 'Campus gate only',
      }),
    );

    const res = await service.decideRequest(
      'vs-1',
      {
        decision: VisitorRequestStatus.APPROVED,
        remarks: 'Campus gate only',
      },
      managerZak,
    );

    expect(res.entryScope).toBe('NUST_CAMPUS_ONLY');
    expect(res.status).toBe(VisitorRequestStatus.APPROVED);
    expect(mockAuditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.VISITOR_DECIDED,
      }),
      expect.anything(),
    );

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const req = makeVisitor({ status: VisitorRequestStatus.APPROVED });
      const manager = {
        findOne: jest.fn().mockResolvedValue(req),
      };
      return cb(manager);
    });

    await expect(
      service.decideRequest(
        'vs-1',
        { decision: VisitorRequestStatus.REJECTED },
        managerZak,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
