import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  AuditAction,
  NotificationType,
  ProfileCorrectionCategory,
  ProfileCorrectionStatus,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { User } from '../users/entities/user.entity';
import { ProfileCorrectionRequest } from './entities/profile-correction-request.entity';
import { Student } from './entities/student.entity';
import { ProfileCorrectionsService } from './profile-corrections.service';

describe('ProfileCorrectionsService', () => {
  let service: ProfileCorrectionsService;
  let correctionRepo: { findOne: jest.Mock; createQueryBuilder: jest.Mock };
  let studentRepo: { findOne: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let auditService: { record: jest.Mock };
  let notificationsService: { createForUser: jest.Mock };

  const hostelZak = '11111111-1111-4111-8111-111111111111';
  const studentActor: AuthenticatedUser = {
    sub: 'stu-user-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: hostelZak,
    studentId: 'stu-1',
  };

  const managerZak: AuthenticatedUser = {
    sub: 'mgr-user-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: hostelZak,
    studentId: null,
  };

  beforeEach(() => {
    correctionRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    studentRepo = { findOne: jest.fn() };
    managerMock = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        withDeleted: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      })),
      create: jest.fn((_cls, data) => ({ id: 'pc-1', ...data })),
      save: jest.fn(async (_cls, data) => data),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };
    notificationsService = { createForUser: jest.fn().mockResolvedValue({}) };

    service = new ProfileCorrectionsService(
      correctionRepo as any,
      studentRepo as any,
      dataSource as unknown as DataSource,
      auditService as any,
      notificationsService as any,
    );
  });

  it('rejects any attempt to modify cmsId with 400 VALIDATION_ERROR', async () => {
    await expect(
      service.createCorrection(
        {
          fieldKey: 'cmsId',
          requestedValue: '999999',
          reason: 'Try to alter CMS ID',
        },
        studentActor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents Hostel Managers from deciding SENSITIVE profile corrections', async () => {
    managerMock.findOne.mockResolvedValue({
      id: 'pc-sensitive',
      studentId: 'stu-1',
      hostelId: hostelZak,
      fieldKey: 'fullName',
      fieldLabel: 'Full name',
      fieldCategory: ProfileCorrectionCategory.SENSITIVE,
      requestedValue: 'Ahmed Raza Corrected',
      status: ProfileCorrectionStatus.PENDING,
    } as ProfileCorrectionRequest);

    await expect(
      service.decideCorrection(
        'pc-sensitive',
        { decision: 'APPROVED', remarks: 'Manager attempt' },
        managerZak,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects duplicate decisions when correction is no longer PENDING', async () => {
    managerMock.findOne.mockResolvedValue({
      id: 'pc-done',
      studentId: 'stu-1',
      hostelId: hostelZak,
      fieldKey: 'phone',
      fieldCategory: ProfileCorrectionCategory.ORDINARY,
      status: ProfileCorrectionStatus.APPROVED,
    } as ProfileCorrectionRequest);

    await expect(
      service.decideCorrection(
        'pc-done',
        { decision: 'APPROVED' },
        managerZak,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('atomically updates Student, writes audit_logs and notification when Manager approves ORDINARY request', async () => {
    const reqEntity = {
      id: 'pc-ord-1',
      referenceCode: 'PC-2026-0001',
      studentId: 'stu-1',
      hostelId: hostelZak,
      fieldKey: 'phone',
      fieldLabel: 'Phone number',
      fieldCategory: ProfileCorrectionCategory.ORDINARY,
      currentValue: '+92-300-0000001',
      requestedValue: '+92-300-7778899',
      status: ProfileCorrectionStatus.PENDING,
    } as ProfileCorrectionRequest;

    const studentEntity = {
      id: 'stu-1',
      userId: 'stu-user-1',
      cmsId: '401001',
      phone: '+92-300-0000001',
    } as Student;

    const userEntity = {
      id: 'stu-user-1',
      fullName: 'Ahmed Raza',
    } as User;

    managerMock.findOne
      .mockResolvedValueOnce(reqEntity)
      .mockResolvedValueOnce(studentEntity)
      .mockResolvedValueOnce(userEntity);

    correctionRepo.findOne.mockResolvedValue({
      ...reqEntity,
      status: ProfileCorrectionStatus.APPROVED,
      student: { ...studentEntity, user: userEntity },
      hostel: { id: hostelZak, name: 'Zakariya Hostel', code: 'ZAK' },
      reviewedByUser: {
        id: managerZak.sub,
        fullName: 'Manager Zakariya',
        identifier: managerZak.identifier,
      },
      createdAt: new Date('2026-12-17T00:00:00Z'),
      updatedAt: new Date('2026-12-17T01:00:00Z'),
      reviewedAt: new Date('2026-12-17T01:00:00Z'),
    });

    const result = await service.decideCorrection(
      'pc-ord-1',
      { decision: 'APPROVED', remarks: 'Verified contact change' },
      managerZak,
    );

    expect(studentEntity.phone).toBe('+92-300-7778899');
    expect(result.status).toBe(ProfileCorrectionStatus.APPROVED);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.PROFILE_CORRECTION_DECIDED }),
      expect.anything(),
    );
    expect(notificationsService.createForUser).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.SYSTEM }),
      expect.anything(),
    );
  });
});
