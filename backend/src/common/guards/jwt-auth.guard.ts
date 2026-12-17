import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { UserRole } from '../constants/enums';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    const token = this.extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedException({
        message: 'Authentication token is missing',
        code: 'UNAUTHORIZED',
      });
    }

    const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');

    try {
      const payload = await this.jwtService.verifyAsync<AuthenticatedUser>(
        token,
        { secret },
      );

      request.user = {
        sub: payload.sub,
        identifier: payload.identifier,
        role: payload.role,
        staffTitle: payload.staffTitle ?? null,
        assignedHostelId: payload.assignedHostelId ?? null,
        studentId: payload.studentId ?? null,
        confidentialComplaintsAuthorized:
          payload.role === UserRole.SYSTEM_ADMIN
            ? Boolean(payload.confidentialComplaintsAuthorized)
            : false,
      };
      return true;
    } catch {
      throw new UnauthorizedException({
        message: 'Invalid or expired authentication token',
        code: 'UNAUTHORIZED',
      });
    }
  }

  private extractBearerToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return null;
    }

    const [scheme, token] = authHeader.trim().split(/\s+/);
    if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
      return null;
    }

    return token;
  }
}
