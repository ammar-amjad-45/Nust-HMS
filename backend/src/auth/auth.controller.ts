import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

const REFRESH_COOKIE_NAME = 'hms_refresh_token';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate with CMS ID or staff username and issue tokens',
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { rawRefreshToken, response } = await this.authService.login(dto);
    res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, this.getCookieOptions());

    return {
      message: 'Login successful',
      data: response,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate HttpOnly refresh cookie and issue a new access token',
  })
  @ApiHeader({
    name: 'X-Requested-With',
    required: true,
    description: 'CSRF protection header',
    schema: { type: 'string', default: 'XMLHttpRequest' },
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.assertCsrfHeader(req);

    const rawRefreshToken = this.extractRefreshCookie(req);

    try {
      const { rawRefreshToken: rotatedToken, response } =
        await this.authService.refresh(rawRefreshToken);

      res.cookie(REFRESH_COOKIE_NAME, rotatedToken, this.getCookieOptions());

      return {
        message: 'Session refreshed successfully',
        data: response,
      };
    } catch (error) {
      res.clearCookie(REFRESH_COOKIE_NAME, this.getClearCookieOptions());
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke current refresh token and clear refresh cookie',
  })
  @ApiHeader({
    name: 'X-Requested-With',
    required: true,
    description: 'CSRF protection header',
    schema: { type: 'string', default: 'XMLHttpRequest' },
  })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertCsrfHeader(req);

    const rawRefreshToken = this.extractRefreshCookie(req);
    await this.authService.logout(rawRefreshToken);
    res.clearCookie(REFRESH_COOKIE_NAME, this.getClearCookieOptions());

    return {
      message: 'Logged out successfully',
      data: null,
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Change authenticated user password and revoke all active refresh sessions',
  })
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.authService.changePassword(dto, currentUser);
    res.clearCookie(REFRESH_COOKIE_NAME, this.getClearCookieOptions());
    return {
      message:
        'Password changed successfully. Please sign in again with your new password.',
      data,
    };
  }

  private assertCsrfHeader(req: Request): void {
    const headerValue = req.get('x-requested-with');
    if (!headerValue || headerValue.trim().toLowerCase() !== 'xmlhttprequest') {
      throw new ForbiddenException({
        message: 'Missing or invalid X-Requested-With header',
        code: 'CSRF_HEADER_MISSING',
      });
    }
  }

  private extractRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[REFRESH_COOKIE_NAME];
    return typeof token === 'string' && token.length > 0 ? token : undefined;
  }

  private resolveCookieSameSite(): 'lax' | 'strict' | 'none' {
    const raw = this.configService
      .get<string>('COOKIE_SAME_SITE', 'lax')
      .trim()
      .toLowerCase();

    if (raw === 'lax' || raw === 'strict' || raw === 'none') {
      return raw;
    }

    return 'lax';
  }

  private getClearCookieOptions(): CookieOptions {
    const rawPrefix = this.configService.get<string>('API_PREFIX', 'api/v1');
    const normalizedPrefix = rawPrefix.replace(/^\/+|\/+$/g, '');
    const path = normalizedPrefix ? `/${normalizedPrefix}/auth` : '/auth';
    const sameSite = this.resolveCookieSameSite();
    const secure =
      sameSite === 'none'
        ? true
        : this.configService.get<string>('COOKIE_SECURE', 'false') === 'true';

    return {
      httpOnly: true,
      sameSite,
      secure,
      path,
    };
  }

  private getCookieOptions(): CookieOptions {
    const rawDays = this.configService.get<string>(
      'JWT_REFRESH_EXPIRES_DAYS',
      '7',
    );
    const days = Number(rawDays);
    const validDays = Number.isFinite(days) && days > 0 ? days : 7;

    return {
      ...this.getClearCookieOptions(),
      maxAge: validDays * 24 * 60 * 60 * 1000,
    };
  }
}
