import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  DayOfWeek,
  MealType,
  MessFeedbackCategory,
  MessFeedbackStatus,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { MessFeedback } from './entities/mess-feedback.entity';
import { MessMenu } from './entities/mess-menu.entity';
import { MessMenuFeedbackService } from './mess-menu-feedback.service';

describe('MessMenuFeedbackService', () => {
  let service: MessMenuFeedbackService;
  let menuRepo: { find: jest.Mock };
  let feedbackRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOneOrFail: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let hostelRepo: { findOne: jest.Mock };
  let studentRepo: { findOne: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let auditService: { record: jest.Mock };

  const hostelZak = '11111111-1111-4111-8111-111111111111';
  const hostelHaj = '22222222-2222-4222-8222-222222222222';

  const stuActor: AuthenticatedUser = {
    sub: 'user-stu-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: hostelZak,
    studentId: 'stu-1',
  };

  const mgrActor: AuthenticatedUser = {
    sub: 'user-mgr-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: hostelZak,
    studentId: null,
  };

  const adminActor: AuthenticatedUser = {
    sub: 'user-admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
    studentId: null,
  };

  beforeEach(() => {
    menuRepo = { find: jest.fn().mockResolvedValue([]) };
    feedbackRepo = {
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'fb-1', ...data })),
      findOneOrFail: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    hostelRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: hostelZak,
        name: 'Zakariya Hostel',
        code: 'ZAK',
      }),
    };
    studentRepo = { findOne: jest.fn() };
    managerMock = {
      findOne: jest.fn(),
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({
          id: data.id ?? 'menu-1',
          updatedAt: new Date('2026-12-13T16:00:00.000Z'),
          ...data,
        }),
      ),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new MessMenuFeedbackService(
      menuRepo as any,
      feedbackRepo as any,
      hostelRepo as any,
      studentRepo as any,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('scopes getMenu strictly by role and hostel', async () => {
    studentRepo.findOne.mockResolvedValue({ id: 'stu-1', hostelId: hostelZak });
    await expect(service.getMenu(hostelHaj, stuActor)).rejects.toThrow(
      ForbiddenException,
    );

    const stuMenu = await service.getMenu(undefined, stuActor);
    expect(stuMenu.hostel.code).toBe('ZAK');
    expect(Object.keys(stuMenu.weeklyMenu)).toHaveLength(7);

    await expect(service.getMenu(undefined, adminActor)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('upserts mess menu and records MESS_MENU_UPDATED audit log', async () => {
    await expect(
      service.upsertMenu(
        hostelHaj,
        DayOfWeek.MONDAY,
        MealType.BREAKFAST,
        { startTime: '07:30', endTime: '09:30', items: ['Tea'] },
        mgrActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.upsertMenu(
        hostelZak,
        DayOfWeek.MONDAY,
        MealType.BREAKFAST,
        { startTime: '09:30', endTime: '07:30', items: ['Tea'] },
        mgrActor,
      ),
    ).rejects.toThrow(BadRequestException);

    managerMock.findOne.mockResolvedValue(null);
    const saved = await service.upsertMenu(
      hostelZak,
      DayOfWeek.MONDAY,
      MealType.BREAKFAST,
      { startTime: '07:30', endTime: '09:30', items: ['Paratha', 'Tea'] },
      mgrActor,
    );

    expect(saved.items).toEqual(['Paratha', 'Tea']);
    expect(managerMock.save).toHaveBeenCalledWith(MessMenu, expect.anything());
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.MESS_MENU_UPDATED,
        hostelId: hostelZak,
      }),
      managerMock,
    );
  });

  it('rejects future mealDate on feedback submission and enforces manager hostel scope on status updates', async () => {
    await expect(
      service.createFeedback(
        {
          mealDate: '2099-01-01',
          mealType: MealType.DINNER,
          category: MessFeedbackCategory.FOOD_QUALITY,
          rating: 5,
        },
        stuActor,
      ),
    ).rejects.toThrow(BadRequestException);

    managerMock.findOne.mockResolvedValueOnce(null);
    await expect(
      service.updateFeedbackStatus(
        'missing-id',
        { status: MessFeedbackStatus.REVIEWED },
        mgrActor,
      ),
    ).rejects.toThrow(NotFoundException);

    managerMock.findOne.mockResolvedValueOnce({
      id: 'fb-1',
      hostelId: hostelHaj,
      status: MessFeedbackStatus.SUBMITTED,
    });
    await expect(
      service.updateFeedbackStatus(
        'fb-1',
        { status: MessFeedbackStatus.REVIEWED },
        mgrActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    managerMock.findOne.mockResolvedValueOnce({
      id: 'fb-1',
      hostelId: hostelZak,
      status: MessFeedbackStatus.SUBMITTED,
      staffRemarks: null,
    });
    feedbackRepo.findOneOrFail.mockResolvedValue({
      id: 'fb-1',
      studentId: 'stu-1',
      student: { id: 'stu-1', cmsId: '401001', user: { fullName: 'Ahmed' } },
      hostelId: hostelZak,
      hostel: { id: hostelZak, name: 'Zakariya Hostel', code: 'ZAK' },
      mealDate: '2026-12-13',
      mealType: MealType.DINNER,
      category: MessFeedbackCategory.FOOD_QUALITY,
      rating: 4,
      comment: 'Good',
      status: MessFeedbackStatus.ADDRESSED,
      reviewedByUser: { id: mgrActor.sub, fullName: 'Manager', staffTitle: StaffTitle.MANAGER },
      reviewedAt: new Date('2026-12-13T17:00:00.000Z'),
      staffRemarks: 'Discussed with mess contractor',
      createdAt: new Date('2026-12-13T16:00:00.000Z'),
      updatedAt: new Date('2026-12-13T17:00:00.000Z'),
    });

    const updated = await service.updateFeedbackStatus(
      'fb-1',
      {
        status: MessFeedbackStatus.ADDRESSED,
        staffRemarks: 'Discussed with mess contractor',
      },
      mgrActor,
    );

    expect(updated.status).toBe(MessFeedbackStatus.ADDRESSED);
    expect(managerMock.save).toHaveBeenCalledWith(
      MessFeedback,
      expect.objectContaining({ status: MessFeedbackStatus.ADDRESSED }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.MESS_FEEDBACK_UPDATED }),
      managerMock,
    );
  });
});
