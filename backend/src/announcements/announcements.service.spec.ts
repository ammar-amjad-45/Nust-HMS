import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AnnouncementPriority,
  AnnouncementScope,
  AuditAction,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { AnnouncementsService } from './announcements.service';
import { Announcement } from './entities/announcement.entity';

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;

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

  const studentA: AuthenticatedUser = {
    sub: 'stu-a',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'student-a',
  };

  const makeAnn = (overrides: Partial<Announcement> = {}): Announcement =>
    ({
      id: 'ann-1',
      title: 'Mess Update',
      body: 'Mess dinner timing updated.',
      scope: AnnouncementScope.HOSTEL_SPECIFIC,
      hostelId: 'hostel-zak',
      priority: AnnouncementPriority.NORMAL,
      isActive: true,
      publishedAt: new Date('2026-12-13T10:00:00Z'),
      expiresAt: null,
      publishedByUserId: 'mgr-zak',
      createdAt: new Date('2026-12-13T10:00:00Z'),
      updatedAt: new Date('2026-12-13T10:00:00Z'),
      deletedAt: null,
      hostel: { id: 'hostel-zak', name: 'Zakariya', code: 'ZAK' } as Hostel,
      publishedByUser: {
        id: 'mgr-zak',
        fullName: 'Manager Zakariya',
        identifier: 'mgr.zakariya',
      },
      ...overrides,
    }) as Announcement;

  const mockAnnRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const mockHostelRepo = {
    findOne: jest.fn(),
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
        AnnouncementsService,
        { provide: getRepositoryToken(Announcement), useValue: mockAnnRepo },
        { provide: getRepositoryToken(Hostel), useValue: mockHostelRepo },
        { provide: getRepositoryToken(Student), useValue: mockStudentRepo },
        { provide: AuditService, useValue: mockAuditService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<AnnouncementsService>(AnnouncementsService);
  });

  it('blocks HOSTEL_MANAGER from publishing UNIVERSITY_WIDE or cross-hostel notices and enforces Admin scope rules', async () => {
    await expect(
      service.createAnnouncement(
        {
          title: 'Global notice',
          body: 'Should fail for manager',
          scope: AnnouncementScope.UNIVERSITY_WIDE,
        },
        managerZak,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.createAnnouncement(
        {
          title: 'Other hostel notice',
          body: 'Should fail for manager',
          scope: AnnouncementScope.HOSTEL_SPECIFIC,
          hostelId: 'hostel-haj',
        },
        managerZak,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.createAnnouncement(
        {
          title: 'Bad uni notice',
          body: 'hostelId should not be sent with UNIVERSITY_WIDE',
          scope: AnnouncementScope.UNIVERSITY_WIDE,
          hostelId: 'hostel-zak',
        },
        adminUser,
      ),
    ).rejects.toThrow(BadRequestException);

    mockHostelRepo.findOne.mockResolvedValue(null);
    await expect(
      service.createAnnouncement(
        {
          title: 'Missing hostel',
          body: 'Hostel does not exist',
          scope: AnnouncementScope.HOSTEL_SPECIFIC,
          hostelId: 'missing-hostel',
        },
        adminUser,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('prevents students and managers from querying another hostel announcements', async () => {
    mockStudentRepo.findOne.mockResolvedValue({
      id: 'student-a',
      hostelId: 'hostel-zak',
    });
    mockAnnRepo.createQueryBuilder.mockReturnValue({
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(0),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    });

    await expect(
      service.getAnnouncements({ hostelId: 'hostel-haj' }, studentA),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.getAnnouncements({ hostelId: 'hostel-haj' }, managerZak),
    ).rejects.toThrow(ForbiddenException);
  });

  it('archives announcement with ANNOUNCEMENT_ARCHIVED audit and restricts manager edits to own hostel', async () => {
    mockDataSource.transaction.mockImplementation(async (cb) => {
      const manager = {
        findOne: jest
          .fn()
          .mockResolvedValue(
            makeAnn({ scope: AnnouncementScope.UNIVERSITY_WIDE, hostelId: null }),
          ),
      };
      return cb(manager);
    });

    await expect(
      service.updateAnnouncement('ann-1', { isActive: false }, managerZak),
    ).rejects.toThrow(ForbiddenException);

    mockDataSource.transaction.mockImplementation(async (cb) => {
      const ann = makeAnn();
      const manager = {
        findOne: jest.fn().mockResolvedValue(ann),
        save: jest.fn(async (_cls, obj) => obj),
      };
      return cb(manager);
    });
    mockAnnRepo.findOne.mockResolvedValue(makeAnn({ isActive: false }));

    const updated = await service.updateAnnouncement(
      'ann-1',
      { isActive: false },
      managerZak,
    );

    expect(updated.isActive).toBe(false);
    expect(mockAuditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.ANNOUNCEMENT_ARCHIVED }),
      expect.anything(),
    );
  });
});
