import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    login: jest.Mock;
    refresh: jest.Mock;
    logout: jest.Mock;
  };
  let configService: { get: jest.Mock };
  let res: { cookie: jest.Mock; clearCookie: jest.Mock };

  beforeEach(() => {
    authService = {
      login: jest.fn(),
      refresh: jest.fn(),
      logout: jest.fn(),
    };
    configService = {
      get: jest.fn((key: string, defaultValue?: string) => {
        if (key === 'API_PREFIX') return 'api/v1';
        if (key === 'COOKIE_SECURE') return 'false';
        if (key === 'JWT_REFRESH_EXPIRES_DAYS') return '7';
        return defaultValue;
      }),
    };
    res = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };

    controller = new AuthController(
      authService as unknown as AuthService,
      configService as unknown as ConfigService,
    );
  });

  it('sets hms_refresh_token cookie on login and returns message + data', async () => {
    const mockResponse = {
      accessToken: 'jwt',
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      user: { id: 'u1' },
    };
    authService.login.mockResolvedValue({
      rawRefreshToken: 'raw-refresh',
      response: mockResponse,
    });

    const result = await controller.login(
      { identifier: '401001', password: 'Password123!' },
      res as unknown as Response,
    );

    expect(res.cookie).toHaveBeenCalledWith('hms_refresh_token', 'raw-refresh', {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/api/v1/auth',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    expect(result).toEqual({
      message: 'Login successful',
      data: mockResponse,
    });
  });

  it('rejects refresh without X-Requested-With: XMLHttpRequest', async () => {
    const req = {
      get: jest.fn().mockReturnValue(undefined),
      cookies: {},
    } as unknown as Request;

    await expect(
      controller.refresh(req, res as unknown as Response),
    ).rejects.toThrow(ForbiddenException);
    expect(authService.refresh).not.toHaveBeenCalled();
  });

  it('rotates cookie on successful refresh and clears cookie when refresh fails', async () => {
    const req = {
      get: jest.fn().mockReturnValue('xmlhttprequest'),
      cookies: { hms_refresh_token: 'old-raw' },
    } as unknown as Request;

    authService.refresh.mockResolvedValueOnce({
      rawRefreshToken: 'new-raw',
      response: { accessToken: 'new-jwt' },
    });

    const success = await controller.refresh(req, res as unknown as Response);
    expect(res.cookie).toHaveBeenCalledWith(
      'hms_refresh_token',
      'new-raw',
      expect.objectContaining({ path: '/api/v1/auth', httpOnly: true }),
    );
    expect(success).toEqual({
      message: 'Session refreshed successfully',
      data: { accessToken: 'new-jwt' },
    });

    authService.refresh.mockRejectedValueOnce(
      new UnauthorizedException({
        message: 'Invalid refresh token',
        code: 'REFRESH_TOKEN_INVALID',
      }),
    );

    await expect(
      controller.refresh(req, res as unknown as Response),
    ).rejects.toThrow(UnauthorizedException);
    expect(res.clearCookie).toHaveBeenCalledWith('hms_refresh_token', {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/api/v1/auth',
    });
  });

  it('requires X-Requested-With on logout, revokes token, and clears cookie', async () => {
    const badReq = {
      get: jest.fn().mockReturnValue('wrong'),
      cookies: {},
    } as unknown as Request;

    await expect(
      controller.logout(badReq, res as unknown as Response),
    ).rejects.toThrow(ForbiddenException);

    const goodReq = {
      get: jest.fn().mockReturnValue('XMLHttpRequest'),
      cookies: { hms_refresh_token: 'raw-token' },
    } as unknown as Request;

    const result = await controller.logout(goodReq, res as unknown as Response);
    expect(authService.logout).toHaveBeenCalledWith('raw-token');
    expect(res.clearCookie).toHaveBeenCalledWith('hms_refresh_token', {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/api/v1/auth',
    });
    expect(result).toEqual({
      message: 'Logged out successfully',
      data: null,
    });
  });

  it('forces secure=true when COOKIE_SAME_SITE=none even if COOKIE_SECURE=false, and falls back to lax on invalid values', async () => {
    authService.login.mockResolvedValue({
      rawRefreshToken: 'raw-refresh',
      response: { accessToken: 'jwt' },
    });

    configService.get.mockImplementation(
      (key: string, defaultValue?: string) => {
        if (key === 'API_PREFIX') return 'api/v1';
        if (key === 'COOKIE_SECURE') return 'false';
        if (key === 'COOKIE_SAME_SITE') return 'NONE';
        if (key === 'JWT_REFRESH_EXPIRES_DAYS') return '7';
        return defaultValue;
      },
    );

    await controller.login(
      { identifier: '401001', password: 'Password123!' },
      res as unknown as Response,
    );

    expect(res.cookie).toHaveBeenCalledWith('hms_refresh_token', 'raw-refresh', {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      path: '/api/v1/auth',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    configService.get.mockImplementation(
      (key: string, defaultValue?: string) => {
        if (key === 'API_PREFIX') return 'api/v1';
        if (key === 'COOKIE_SECURE') return 'false';
        if (key === 'COOKIE_SAME_SITE') return 'invalid-value';
        if (key === 'JWT_REFRESH_EXPIRES_DAYS') return '7';
        return defaultValue;
      },
    );

    await controller.login(
      { identifier: '401001', password: 'Password123!' },
      res as unknown as Response,
    );

    expect(res.cookie).toHaveBeenLastCalledWith(
      'hms_refresh_token',
      'raw-refresh',
      expect.objectContaining({
        sameSite: 'lax',
        secure: false,
      }),
    );
  });
});
