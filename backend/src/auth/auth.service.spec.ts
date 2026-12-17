import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { DataSource, IsNull } from 'typeorm';
import {
  AccountStatus,
  PortalRoute,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';

describe('AuthService', () => {
  let service: AuthService;
  let userRepo: { findOne: jest.Mock };
  let refreshTokenRepo: { findOne: jest.Mock; update: jest.Mock };
  let studentRepo: { findOne: jest.Mock };
  let managerMock: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let jwtService: { signAsync: jest.Mock };
  let configService: { get: jest.Mock };
  let auditService: { record: jest.Mock };

  const makeUser = (overrides: Partial<User> = {}): User =>
    ({
      id: 'user-uuid-1',
      identifier: '401001',
      fullName: 'Ahmed Raza',
      passwordHash: '$2b$12$hashed',
      role: UserRole.STUDENT,
      staffTitle: null,
      assignedHostelId: 'hostel-uuid-1',
      status: AccountStatus.ACTIVE,
      lastLoginAt: null,
      ...overrides,
    }) as User;

  beforeEach(() => {
    userRepo = { findOne: jest.fn() };
    refreshTokenRepo = { findOne: jest.fn(), update: jest.fn() };
    studentRepo = { findOne: jest.fn() };
    managerMock = {
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({ id: 'new-token-uuid', ...data }),
      ),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed.jwt.token'),
    };
    configService = {
      get: jest.fn((key: string, defaultValue?: string) => {
        if (key === 'JWT_ACCESS_EXPIRES_IN') return '900';
        if (key === 'JWT_REFRESH_EXPIRES_DAYS') return '7';
        return defaultValue;
      }),
    };

    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new AuthService(
      userRepo as any,
      refreshTokenRepo as any,
      studentRepo as any,
      dataSource as unknown as DataSource,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      auditService as any,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('login', () => {
    it('authenticates a student, resolves studentId, stores hashed refresh token, and maps portal', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 4);
      const user = makeUser({ passwordHash });
      userRepo.findOne.mockResolvedValue(user);
      studentRepo.findOne.mockResolvedValue({ id: 'student-uuid-1' });

      const result = await service.login({
        identifier: '401001',
        password: 'Password123!',
      });

      expect(result.rawRefreshToken).toHaveLength(96);
      expect(result.response).toEqual({
        accessToken: 'signed.jwt.token',
        tokenType: 'Bearer',
        expiresInSeconds: 900,
        user: {
          id: 'user-uuid-1',
          identifier: '401001',
          fullName: 'Ahmed Raza',
          role: UserRole.STUDENT,
          portal: PortalRoute.STUDENT,
          staffTitle: null,
          assignedHostelId: 'hostel-uuid-1',
          studentId: 'student-uuid-1',
          confidentialComplaintsAuthorized: false,
        },
      });
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        {
          sub: 'user-uuid-1',
          identifier: '401001',
          role: UserRole.STUDENT,
          staffTitle: null,
          assignedHostelId: 'hostel-uuid-1',
          studentId: 'student-uuid-1',
          confidentialComplaintsAuthorized: false,
        },
        { expiresIn: 900 },
      );

      const expectedHash = createHash('sha256')
        .update(result.rawRefreshToken)
        .digest('hex');
      expect(managerMock.create).toHaveBeenCalledWith(
        RefreshToken,
        expect.objectContaining({
          userId: 'user-uuid-1',
          tokenHash: expectedHash,
        }),
      );
      expect(managerMock.update).toHaveBeenCalledWith(
        User,
        { id: 'user-uuid-1' },
        { lastLoginAt: expect.any(Date) },
      );
    });

    it('maps HOSTEL_MANAGER and SYSTEM_ADMIN portals with studentId=null', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 4);
      userRepo.findOne.mockResolvedValue(
        makeUser({
          identifier: 'mgr.zakariya',
          role: UserRole.HOSTEL_MANAGER,
          staffTitle: StaffTitle.MANAGER,
          passwordHash,
        }),
      );

      const mgrResult = await service.login({
        identifier: 'mgr.zakariya',
        password: 'Password123!',
      });
      expect(mgrResult.response.user.portal).toBe(PortalRoute.MANAGER);
      expect(mgrResult.response.user.studentId).toBeNull();
      expect(studentRepo.findOne).not.toHaveBeenCalled();

      userRepo.findOne.mockResolvedValue(
        makeUser({
          identifier: 'admin.hms',
          role: UserRole.SYSTEM_ADMIN,
          staffTitle: StaffTitle.ADMIN,
          assignedHostelId: null,
          passwordHash,
        }),
      );
      const adminResult = await service.login({
        identifier: 'admin.hms',
        password: 'Password123!',
      });
      expect(adminResult.response.user.portal).toBe(PortalRoute.ADMIN);
      expect(adminResult.response.user.studentId).toBeNull();
    });

    it('throws INVALID_CREDENTIALS when user is missing or password is wrong', async () => {
      userRepo.findOne.mockResolvedValue(null);
      await expect(
        service.login({ identifier: 'unknown', password: 'Password123!' }),
      ).rejects.toMatchObject({
        response: { code: 'INVALID_CREDENTIALS' },
      });

      const passwordHash = await bcrypt.hash('Password123!', 4);
      userRepo.findOne.mockResolvedValue(makeUser({ passwordHash }));
      await expect(
        service.login({ identifier: '401001', password: 'WrongPassword' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws ACCOUNT_INACTIVE when account is not ACTIVE', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 4);
      userRepo.findOne.mockResolvedValue(
        makeUser({ passwordHash, status: AccountStatus.SUSPENDED }),
      );

      await expect(
        service.login({ identifier: '401001', password: 'Password123!' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('refresh', () => {
    it('throws REFRESH_TOKEN_MISSING if cookie is absent', async () => {
      await expect(service.refresh(undefined)).rejects.toMatchObject({
        response: { code: 'REFRESH_TOKEN_MISSING' },
      });
    });

    it('throws REFRESH_TOKEN_INVALID if hash is not found', async () => {
      refreshTokenRepo.findOne.mockResolvedValue(null);
      await expect(service.refresh('raw-token')).rejects.toMatchObject({
        response: { code: 'REFRESH_TOKEN_INVALID' },
      });
    });

    it('revokes entire token family and throws REFRESH_TOKEN_REUSED when token was already revoked', async () => {
      refreshTokenRepo.findOne.mockResolvedValue({
        id: 'tok-1',
        familyId: 'fam-1',
        revokedAt: new Date('2026-01-01T00:00:00Z'),
        expiresAt: new Date(Date.now() + 100000),
        user: makeUser(),
      });

      await expect(service.refresh('raw-token')).rejects.toMatchObject({
        response: { code: 'REFRESH_TOKEN_REUSED' },
      });
      expect(refreshTokenRepo.update).toHaveBeenCalledWith(
        { familyId: 'fam-1', revokedAt: IsNull() },
        { revokedAt: expect.any(Date) },
      );
    });

    it('marks expired token revoked and throws REFRESH_TOKEN_EXPIRED', async () => {
      refreshTokenRepo.findOne.mockResolvedValue({
        id: 'tok-1',
        familyId: 'fam-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1000),
        user: makeUser(),
      });

      await expect(service.refresh('raw-token')).rejects.toMatchObject({
        response: { code: 'REFRESH_TOKEN_EXPIRED' },
      });
      expect(refreshTokenRepo.update).toHaveBeenCalledWith(
        { id: 'tok-1', revokedAt: IsNull() },
        { revokedAt: expect.any(Date) },
      );
    });

    it('revokes token family and throws ACCOUNT_INACTIVE if user is inactive', async () => {
      refreshTokenRepo.findOne.mockResolvedValue({
        id: 'tok-1',
        familyId: 'fam-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: makeUser({ status: AccountStatus.INACTIVE }),
      });

      await expect(service.refresh('raw-token')).rejects.toMatchObject({
        response: { code: 'ACCOUNT_INACTIVE' },
      });
      expect(refreshTokenRepo.update).toHaveBeenCalledWith(
        { familyId: 'fam-1', revokedAt: IsNull() },
        { revokedAt: expect.any(Date) },
      );
    });

    it('rotates refresh token inside transaction and issues new access token', async () => {
      const user = makeUser();
      refreshTokenRepo.findOne.mockResolvedValue({
        id: 'tok-1',
        userId: user.id,
        familyId: 'fam-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user,
      });
      studentRepo.findOne.mockResolvedValue({ id: 'student-uuid-1' });

      const result = await service.refresh('raw-token');

      expect(result.rawRefreshToken).toHaveLength(96);
      expect(result.response.accessToken).toBe('signed.jwt.token');
      expect(managerMock.save).toHaveBeenCalled();
      expect(managerMock.update).toHaveBeenCalledWith(
        RefreshToken,
        { id: 'tok-1', revokedAt: IsNull() },
        {
          revokedAt: expect.any(Date),
          replacedByTokenId: 'new-token-uuid',
        },
      );
    });
  });

  describe('logout', () => {
    it('revokes matching unrevoked token when present and no-ops when missing', async () => {
      await service.logout(undefined);
      expect(refreshTokenRepo.update).not.toHaveBeenCalled();

      await service.logout('my-raw-token');
      const expectedHash = createHash('sha256')
        .update('my-raw-token')
        .digest('hex');
      expect(refreshTokenRepo.update).toHaveBeenCalledWith(
        { tokenHash: expectedHash, revokedAt: IsNull() },
        { revokedAt: expect.any(Date) },
      );
    });
  });
});
