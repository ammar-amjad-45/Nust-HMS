import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AccountStatus,
  AuditAction,
  PortalRoute,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Student } from '../students/entities/student.entity';
import { User } from '../users/entities/user.entity';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshToken } from './entities/refresh-token.entity';

export interface AuthUserSummary {
  id: string;
  identifier: string;
  fullName: string;
  role: UserRole;
  portal: PortalRoute;
  staffTitle: StaffTitle | null;
  assignedHostelId: string | null;
  studentId: string | null;
  confidentialComplaintsAuthorized: boolean;
}

export interface AuthSessionResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  user: AuthUserSummary;
}

export interface AuthTokenResult {
  rawRefreshToken: string;
  response: AuthSessionResponse;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepo: Repository<RefreshToken>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async login(dto: LoginDto): Promise<AuthTokenResult> {
    const user = await this.userRepo.findOne({
      where: { identifier: dto.identifier },
    });

    const isPasswordValid = user
      ? await bcrypt.compare(dto.password, user.passwordHash)
      : false;

    if (!user || !isPasswordValid) {
      throw new UnauthorizedException({
        message: 'Invalid username/CMS ID or password',
        code: 'INVALID_CREDENTIALS',
      });
    }

    if (user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({
        message: 'Your account is currently inactive or suspended',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const now = new Date();
    const { rawRefreshToken, tokenHash } = this.generateRefreshTokenPair();
    const expiresAt = this.computeRefreshExpiry(now);

    await this.dataSource.transaction(async (manager) => {
      const refreshToken = manager.create(RefreshToken, {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash,
        expiresAt,
      });
      await manager.save(RefreshToken, refreshToken);
      await manager.update(User, { id: user.id }, { lastLoginAt: now });
    });

    const response = await this.buildSessionResponse(user);
    return { rawRefreshToken, response };
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AuthTokenResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        message: 'Refresh token is missing',
        code: 'REFRESH_TOKEN_MISSING',
      });
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const storedToken = await this.refreshTokenRepo.findOne({
      where: { tokenHash },
      relations: { user: true },
    });

    if (!storedToken) {
      throw new UnauthorizedException({
        message: 'Invalid refresh token',
        code: 'REFRESH_TOKEN_INVALID',
      });
    }

    const now = new Date();

    if (storedToken.revokedAt !== null) {
      await this.revokeFamily(storedToken.familyId, now);
      throw new UnauthorizedException({
        message: 'Refresh token reuse detected. Please sign in again.',
        code: 'REFRESH_TOKEN_REUSED',
      });
    }

    if (storedToken.expiresAt <= now) {
      await this.refreshTokenRepo.update(
        { id: storedToken.id, revokedAt: IsNull() },
        { revokedAt: now },
      );
      throw new UnauthorizedException({
        message: 'Refresh token has expired. Please sign in again.',
        code: 'REFRESH_TOKEN_EXPIRED',
      });
    }

    const user = storedToken.user;
    if (!user || user.status !== AccountStatus.ACTIVE) {
      await this.revokeFamily(storedToken.familyId, now);
      throw new ForbiddenException({
        message: 'Your account is currently inactive or suspended',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const { rawRefreshToken: newRawRefreshToken, tokenHash: newTokenHash } =
      this.generateRefreshTokenPair();
    const expiresAt = this.computeRefreshExpiry(now);

    const rotated = await this.dataSource
      .transaction(async (manager) => {
        const replacement = manager.create(RefreshToken, {
          userId: storedToken.userId,
          familyId: storedToken.familyId,
          tokenHash: newTokenHash,
          expiresAt,
        });
        const savedReplacement = await manager.save(RefreshToken, replacement);

        const updateResult = await manager.update(
          RefreshToken,
          { id: storedToken.id, revokedAt: IsNull() },
          { revokedAt: now, replacedByTokenId: savedReplacement.id },
        );

        if (updateResult.affected === 0) {
          throw new Error('REFRESH_TOKEN_RACE_DETECTED');
        }

        return true;
      })
      .catch(async (err: unknown) => {
        if (
          err instanceof Error &&
          err.message === 'REFRESH_TOKEN_RACE_DETECTED'
        ) {
          await this.revokeFamily(storedToken.familyId, now);
          return false;
        }
        throw err;
      });

    if (!rotated) {
      await this.revokeFamily(storedToken.familyId, now);
      throw new UnauthorizedException({
        message: 'Refresh token reuse detected. Please sign in again.',
        code: 'REFRESH_TOKEN_REUSED',
      });
    }

    const response = await this.buildSessionResponse(user);
    return { rawRefreshToken: newRawRefreshToken, response };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    await this.refreshTokenRepo.update(
      { tokenHash, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  async changePassword(
    dto: ChangePasswordDto,
    currentUser: AuthenticatedUser,
  ): Promise<{ changedAt: string; sessionsRevoked: boolean }> {
    const user = await this.userRepo.findOne({
      where: { id: currentUser.sub },
    });

    if (!user || user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({
        message: 'Your account is currently inactive or suspended',
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const matchesCurrent = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!matchesCurrent) {
      throw new UnauthorizedException({
        message: 'Current password is incorrect',
        code: 'INVALID_CURRENT_PASSWORD',
      });
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({
        message: 'New password must be different from your current password',
        code: 'SAME_PASSWORD_NOT_ALLOWED',
      });
    }

    const newHash = await bcrypt.hash(dto.newPassword, 12);
    const now = new Date();

    await this.dataSource.transaction(async (manager) => {
      await manager.update(User, { id: user.id }, { passwordHash: newHash });
      await manager.update(
        RefreshToken,
        { userId: user.id, revokedAt: IsNull() },
        { revokedAt: now },
      );

      await this.auditService.record(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: AuditAction.PASSWORD_CHANGED,
          entityType: 'users',
          entityId: user.id,
          hostelId: user.assignedHostelId,
          newValues: { sessionsRevoked: true },
        },
        manager,
      );
    });

    return {
      changedAt: now.toISOString(),
      sessionsRevoked: true,
    };
  }

  private async buildSessionResponse(user: User): Promise<AuthSessionResponse> {
    let studentId: string | null = null;
    if (user.role === UserRole.STUDENT) {
      const student = await this.studentRepo.findOne({
        where: { userId: user.id },
        select: { id: true },
      });
      studentId = student?.id ?? null;
    }

    const confidentialComplaintsAuthorized =
      user.role === UserRole.SYSTEM_ADMIN
        ? Boolean(user.confidentialComplaintsAuthorized)
        : false;

    const expiresInSeconds = this.getAccessExpiresInSeconds();
    const payload: AuthenticatedUser = {
      sub: user.id,
      identifier: user.identifier,
      role: user.role,
      staffTitle: user.staffTitle,
      assignedHostelId: user.assignedHostelId,
      studentId,
      confidentialComplaintsAuthorized,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: expiresInSeconds,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresInSeconds,
      user: {
        id: user.id,
        identifier: user.identifier,
        fullName: user.fullName,
        role: user.role,
        portal: this.mapRoleToPortal(user.role),
        staffTitle: user.staffTitle,
        assignedHostelId: user.assignedHostelId,
        studentId,
        confidentialComplaintsAuthorized,
      },
    };
  }

  private async revokeFamily(familyId: string, revokedAt: Date): Promise<void> {
    await this.refreshTokenRepo.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt },
    );
  }

  private generateRefreshTokenPair(): {
    rawRefreshToken: string;
    tokenHash: string;
  } {
    const rawRefreshToken = randomBytes(48).toString('hex');
    return {
      rawRefreshToken,
      tokenHash: this.hashToken(rawRefreshToken),
    };
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getAccessExpiresInSeconds(): number {
    const raw = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '900');
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 900;
  }

  private computeRefreshExpiry(from: Date): Date {
    const raw = this.configService.get<string>('JWT_REFRESH_EXPIRES_DAYS', '7');
    const days = Number(raw);
    const validDays = Number.isFinite(days) && days > 0 ? days : 7;
    return new Date(from.getTime() + validDays * 24 * 60 * 60 * 1000);
  }

  private mapRoleToPortal(role: UserRole): PortalRoute {
    switch (role) {
      case UserRole.STUDENT:
        return PortalRoute.STUDENT;
      case UserRole.HOSTEL_MANAGER:
        return PortalRoute.MANAGER;
      case UserRole.SYSTEM_ADMIN:
        return PortalRoute.ADMIN;
    }
  }
}
