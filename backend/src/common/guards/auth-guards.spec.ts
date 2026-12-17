import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../constants/enums';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

describe('JwtAuthGuard & RolesGuard', () => {
  const createHttpContext = (request: Record<string, any>): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as unknown as ExecutionContext;

  describe('JwtAuthGuard', () => {
    let guard: JwtAuthGuard;
    let jwtService: { verifyAsync: jest.Mock };
    let configService: { getOrThrow: jest.Mock };

    beforeEach(() => {
      jwtService = { verifyAsync: jest.fn() };
      configService = { getOrThrow: jest.fn().mockReturnValue('secret-key') };
      guard = new JwtAuthGuard(
        jwtService as unknown as JwtService,
        configService as unknown as ConfigService,
      );
    });

    it('throws UNAUTHORIZED when Authorization header is missing or malformed', async () => {
      await expect(
        guard.canActivate(createHttpContext({ headers: {} })),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        guard.canActivate(
          createHttpContext({ headers: { authorization: 'Basic abc' } }),
        ),
      ).rejects.toMatchObject({ response: { code: 'UNAUTHORIZED' } });
    });

    it('throws UNAUTHORIZED when verifyAsync rejects', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(
        guard.canActivate(
          createHttpContext({
            headers: { authorization: 'Bearer bad.token' },
          }),
        ),
      ).rejects.toMatchObject({ response: { code: 'UNAUTHORIZED' } });
    });

    it('attaches verified AuthenticatedUser to request.user', async () => {
      const request: Record<string, any> = {
        headers: { authorization: 'Bearer valid.jwt.token' },
      };
      jwtService.verifyAsync.mockResolvedValue({
        sub: 'u1',
        identifier: '401001',
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: 'h1',
        studentId: 's1',
      });

      const allowed = await guard.canActivate(createHttpContext(request));
      expect(allowed).toBe(true);
      expect(jwtService.verifyAsync).toHaveBeenCalledWith('valid.jwt.token', {
        secret: 'secret-key',
      });
      expect(request.user).toEqual({
        sub: 'u1',
        identifier: '401001',
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: 'h1',
        studentId: 's1',
        confidentialComplaintsAuthorized: false,
      });
    });
  });

  describe('RolesGuard', () => {
    let reflector: { getAllAndOverride: jest.Mock };
    let guard: RolesGuard;

    beforeEach(() => {
      reflector = { getAllAndOverride: jest.fn() };
      guard = new RolesGuard(reflector as unknown as Reflector);
    });

    it('allows access when no roles metadata is set', () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      expect(guard.canActivate(createHttpContext({}))).toBe(true);
    });

    it('throws FORBIDDEN when user is missing or role does not match', () => {
      reflector.getAllAndOverride.mockReturnValue([UserRole.SYSTEM_ADMIN]);
      expect(() => guard.canActivate(createHttpContext({}))).toThrow(
        ForbiddenException,
      );

      expect(() =>
        guard.canActivate(
          createHttpContext({ user: { role: UserRole.STUDENT } }),
        ),
      ).toThrow(ForbiddenException);
    });

    it('allows access when user role is included', () => {
      reflector.getAllAndOverride.mockReturnValue([
        UserRole.HOSTEL_MANAGER,
        UserRole.SYSTEM_ADMIN,
      ]);
      expect(
        guard.canActivate(
          createHttpContext({ user: { role: UserRole.HOSTEL_MANAGER } }),
        ),
      ).toBe(true);
    });
  });
});
