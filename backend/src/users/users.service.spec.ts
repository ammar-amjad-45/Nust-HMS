import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  AccountStatus,
  AuditAction,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let userRepo: { findOne: jest.Mock; createQueryBuilder: jest.Mock };
  let hostelRepo: { findOne: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let auditService: { record: jest.Mock };

  const adminAuthorized: AuthenticatedUser = {
    sub: 'admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
    studentId: null,
    confidentialComplaintsAuthorized: true,
  };

  const adminUnauthorized: AuthenticatedUser = {
    ...adminAuthorized,
    sub: 'admin-2',
    identifier: 'admin.junior',
    confidentialComplaintsAuthorized: false,
  };

  beforeEach(() => {
    userRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    hostelRepo = { findOne: jest.fn() };
    managerMock = {
      findOne: jest.fn(),
      create: jest.fn((_cls, data) => ({ id: 'new-staff-1', ...data })),
      save: jest.fn(async (_cls, data) => data),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new UsersService(
      userRepo as any,
      hostelRepo as any,
      dataSource as unknown as DataSource,
      auditService as any,
    );
  });

  it('requires assignedHostelId and MANAGER/CARETAKER title for HOSTEL_MANAGER accounts', async () => {
    await expect(
      service.createStaff(
        {
          identifier: 'mgr.bad',
          fullName: 'Missing Hostel Manager',
          role: UserRole.HOSTEL_MANAGER,
          staffTitle: StaffTitle.MANAGER,
          assignedHostelId: null,
        },
        adminAuthorized,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createStaff(
        {
          identifier: 'mgr.badtitle',
          fullName: 'Wrong Title',
          role: UserRole.HOSTEL_MANAGER,
          staffTitle: StaffTitle.ADMIN,
          assignedHostelId: '11111111-1111-4111-8111-111111111111',
        },
        adminAuthorized,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a Caretaker user bound to an active hostel and records STAFF_CREATED audit', async () => {
    const hostelId = '11111111-1111-4111-8111-111111111111';
    managerMock.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: hostelId, name: 'Zakariya Hostel', isActive: true } as Hostel);

    userRepo.findOne.mockResolvedValue({
      id: 'new-staff-1',
      identifier: 'ct.zakariya',
      fullName: 'Caretaker ZAK',
      phone: null,
      email: null,
      role: UserRole.HOSTEL_MANAGER,
      staffTitle: StaffTitle.CARETAKER,
      assignedHostelId: hostelId,
      assignedHostel: { id: hostelId, name: 'Zakariya Hostel', code: 'ZAK' },
      status: AccountStatus.ACTIVE,
      confidentialComplaintsAuthorized: false,
      lastLoginAt: null,
      createdAt: new Date('2026-12-17T00:00:00Z'),
      updatedAt: new Date('2026-12-17T00:00:00Z'),
    } as unknown as User);

    const result = await service.createStaff(
      {
        identifier: 'ct.zakariya',
        fullName: 'Caretaker ZAK',
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.CARETAKER,
        assignedHostelId: hostelId,
      },
      adminAuthorized,
    );

    expect(result.staff.identifier).toBe('ct.zakariya');
    expect(result.staff.staffTitle).toBe(StaffTitle.CARETAKER);
    expect(result.temporaryPassword).toMatch(/^Nust#[a-f0-9]{10}$/);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.STAFF_CREATED }),
      expect.anything(),
    );
  });

  it('blocks self-modification on status, confidential access, and password reset', async () => {
    await expect(
      service.updateStaffStatus(
        adminAuthorized.sub,
        { status: AccountStatus.SUSPENDED },
        adminAuthorized,
      ),
    ).rejects.toMatchObject({
      response: { code: 'SELF_MODIFICATION_FORBIDDEN' },
    });

    await expect(
      service.updateConfidentialAccess(
        adminAuthorized.sub,
        { authorized: false },
        adminAuthorized,
      ),
    ).rejects.toMatchObject({
      response: { code: 'SELF_MODIFICATION_FORBIDDEN' },
    });

    await expect(
      service.resetStaffPassword(adminAuthorized.sub, {}, adminAuthorized),
    ).rejects.toMatchObject({
      response: { code: 'SELF_MODIFICATION_FORBIDDEN' },
    });
  });

  it('blocks unauthorized admins from modifying confidential access and blocks granting to Managers', async () => {
    await expect(
      service.updateConfidentialAccess(
        'other-admin',
        { authorized: true },
        adminUnauthorized,
      ),
    ).rejects.toThrow(ForbiddenException);

    managerMock.findOne.mockResolvedValue({
      id: 'mgr-1',
      role: UserRole.HOSTEL_MANAGER,
    });

    await expect(
      service.updateConfidentialAccess(
        'mgr-1',
        { authorized: true },
        adminAuthorized,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
