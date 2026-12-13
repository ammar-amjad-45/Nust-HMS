import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { NotificationType, UserRole } from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Notification } from './entities/notification.entity';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;

  const stuUserA: AuthenticatedUser = {
    sub: 'stu-user-a',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'student-a',
  };

  const mockRepo = {
    create: jest.fn((data) => ({ id: 'notif-1', ...data })),
    save: jest.fn(async (obj) => obj),
    findOne: jest.fn(),
    count: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getRepositoryToken(Notification), useValue: mockRepo },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  it('enforces owner-only read and 404/403 checks on markAsRead', async () => {
    mockRepo.findOne.mockResolvedValue(null);
    await expect(service.markAsRead('missing', stuUserA)).rejects.toThrow(
      NotFoundException,
    );

    mockRepo.findOne.mockResolvedValue({
      id: 'notif-2',
      userId: 'stu-user-b',
      type: NotificationType.SYSTEM,
      title: 'Other user',
      message: 'Private',
      referenceType: null,
      referenceId: null,
      isRead: false,
      readAt: null,
      createdAt: new Date(),
    });
    await expect(service.markAsRead('notif-2', stuUserA)).rejects.toThrow(
      ForbiddenException,
    );

    mockRepo.findOne.mockResolvedValue({
      id: 'notif-1',
      userId: 'stu-user-a',
      type: NotificationType.COMPLAINT,
      title: 'Updated',
      message: 'Resolved',
      referenceType: 'Complaint',
      referenceId: 'cm-1',
      isRead: false,
      readAt: null,
      createdAt: new Date('2026-12-13T10:00:00Z'),
    });

    const read = await service.markAsRead('notif-1', stuUserA);
    expect(read.isRead).toBe(true);
    expect(read.readAt).toBeTruthy();
  });

  it('marks all unread notifications as read via read-all', async () => {
    const qb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 3 }),
    };
    mockRepo.createQueryBuilder.mockReturnValue(qb);

    const res = await service.markAllAsRead(stuUserA);
    expect(res.updatedCount).toBe(3);
  });
});
