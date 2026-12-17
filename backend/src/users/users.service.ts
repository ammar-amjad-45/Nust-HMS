import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import {
  AccountStatus,
  AuditAction,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { AdminResetPasswordDto } from './dto/admin-reset-password.dto';
import { CreateStaffDto } from './dto/create-staff.dto';
import { QueryStaffDto } from './dto/query-staff.dto';
import {
  StaffAccountResponseDto,
  toStaffAccountResponseDto,
} from './dto/staff.response.dto';
import { UpdateAccountStatusDto } from './dto/update-account-status.dto';
import { UpdateConfidentialAccessDto } from './dto/update-confidential-access.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { User } from './entities/user.entity';

export interface PaginatedStaffResult {
  data: StaffAccountResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async listStaff(query: QueryStaffDto): Promise<PaginatedStaffResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.userRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.assignedHostel', 'assignedHostel')
      .where('u.role IN (:...staffRoles)', {
        staffRoles: [UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN],
      })
      .orderBy('u.createdAt', 'DESC');

    if (query.role) {
      qb.andWhere('u.role = :role', { role: query.role });
    }
    if (query.staffTitle) {
      qb.andWhere('u.staffTitle = :staffTitle', {
        staffTitle: query.staffTitle,
      });
    }
    if (query.status) {
      qb.andWhere('u.status = :status', { status: query.status });
    }
    if (query.hostelId) {
      qb.andWhere('u.assignedHostelId = :hostelId', {
        hostelId: query.hostelId,
      });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(u.identifier ILIKE :term OR u.fullName ILIKE :term OR u.email ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toStaffAccountResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async createStaff(
    dto: CreateStaffDto,
    currentUser: AuthenticatedUser,
  ): Promise<{ staff: StaffAccountResponseDto; temporaryPassword: string }> {
    this.validateStaffRoleAndHostel(
      dto.role,
      dto.staffTitle,
      dto.assignedHostelId ?? null,
    );

    const temporaryPassword =
      dto.temporaryPassword ?? `Nust#${randomBytes(5).toString('hex')}`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const savedId = await this.dataSource.transaction(async (manager) => {
      const existing = await manager.findOne(User, {
        where: { identifier: dto.identifier },
        withDeleted: true,
      });
      if (existing) {
        throw new ConflictException({
          message: 'An account with this username/identifier already exists',
          code: 'STAFF_IDENTIFIER_CONFLICT',
        });
      }

      if (dto.assignedHostelId) {
        const hostel = await manager.findOne(Hostel, {
          where: { id: dto.assignedHostelId },
        });
        if (!hostel) {
          throw new NotFoundException({
            message: 'Assigned hostel not found',
            code: 'NOT_FOUND',
          });
        }
        if (!hostel.isActive) {
          throw new ConflictException({
            message: 'Cannot assign staff to an inactive hostel',
            code: 'HOSTEL_INACTIVE',
          });
        }
      }

      const entity = manager.create(User, {
        identifier: dto.identifier,
        fullName: dto.fullName,
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        passwordHash,
        role: dto.role,
        staffTitle: dto.staffTitle,
        assignedHostelId:
          dto.role === UserRole.HOSTEL_MANAGER
            ? (dto.assignedHostelId ?? null)
            : null,
        status: AccountStatus.ACTIVE,
        confidentialComplaintsAuthorized: false,
      });

      const saved = await manager.save(User, entity);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STAFF_CREATED,
          entityType: 'users',
          entityId: saved.id,
          hostelId: saved.assignedHostelId,
          newValues: {
            identifier: saved.identifier,
            fullName: saved.fullName,
            role: saved.role,
            staffTitle: saved.staffTitle,
            assignedHostelId: saved.assignedHostelId,
            status: saved.status,
          },
        },
        manager,
      );

      return saved.id;
    });

    const staff = await this.loadStaffDtoOrFail(savedId);
    return { staff, temporaryPassword };
  }

  async updateStaff(
    staffId: string,
    dto: UpdateStaffDto,
    currentUser: AuthenticatedUser,
  ): Promise<StaffAccountResponseDto> {
    const updatedId = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: staffId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user || user.role === UserRole.STUDENT) {
        throw new NotFoundException({
          message: 'Staff user not found',
          code: 'STAFF_USER_NOT_FOUND',
        });
      }

      const nextTitle = dto.staffTitle ?? user.staffTitle ?? StaffTitle.MANAGER;
      const nextHostelId =
        dto.assignedHostelId !== undefined
          ? dto.assignedHostelId
          : user.assignedHostelId;

      this.validateStaffRoleAndHostel(user.role, nextTitle, nextHostelId);

      if (dto.assignedHostelId !== undefined && dto.assignedHostelId !== null) {
        const hostel = await manager.findOne(Hostel, {
          where: { id: dto.assignedHostelId },
        });
        if (!hostel) {
          throw new NotFoundException({
            message: 'Assigned hostel not found',
            code: 'NOT_FOUND',
          });
        }
        if (!hostel.isActive) {
          throw new ConflictException({
            message: 'Cannot assign staff to an inactive hostel',
            code: 'HOSTEL_INACTIVE',
          });
        }
      }

      const previousValues = {
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        staffTitle: user.staffTitle,
        assignedHostelId: user.assignedHostelId,
      };

      if (dto.fullName !== undefined) user.fullName = dto.fullName;
      if (dto.phone !== undefined) user.phone = dto.phone;
      if (dto.email !== undefined) user.email = dto.email;
      if (dto.staffTitle !== undefined) user.staffTitle = dto.staffTitle;
      if (dto.assignedHostelId !== undefined) {
        user.assignedHostelId =
          user.role === UserRole.HOSTEL_MANAGER ? dto.assignedHostelId : null;
      }

      const saved = await manager.save(User, user);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STAFF_UPDATED,
          entityType: 'users',
          entityId: saved.id,
          hostelId: saved.assignedHostelId,
          previousValues,
          newValues: {
            fullName: saved.fullName,
            phone: saved.phone,
            email: saved.email,
            staffTitle: saved.staffTitle,
            assignedHostelId: saved.assignedHostelId,
          },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return saved.id;
    });

    return this.loadStaffDtoOrFail(updatedId);
  }

  async updateStaffStatus(
    staffId: string,
    dto: UpdateAccountStatusDto,
    currentUser: AuthenticatedUser,
  ): Promise<StaffAccountResponseDto> {
    if (staffId === currentUser.sub) {
      throw new ForbiddenException({
        message: 'Administrators cannot change their own account status',
        code: 'SELF_MODIFICATION_FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: staffId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user || user.role === UserRole.STUDENT) {
        throw new NotFoundException({
          message: 'Staff user not found',
          code: 'STAFF_USER_NOT_FOUND',
        });
      }

      const previousStatus = user.status;
      user.status = dto.status;
      await manager.save(User, user);

      if (dto.status !== AccountStatus.ACTIVE) {
        await manager.update(
          RefreshToken,
          { userId: user.id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      }

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STAFF_STATUS_UPDATED,
          entityType: 'users',
          entityId: user.id,
          hostelId: user.assignedHostelId,
          previousValues: { status: previousStatus },
          newValues: { status: dto.status },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return user.id;
    });

    return this.loadStaffDtoOrFail(updatedId);
  }

  async updateConfidentialAccess(
    staffId: string,
    dto: UpdateConfidentialAccessDto,
    currentUser: AuthenticatedUser,
  ): Promise<StaffAccountResponseDto> {
    if (currentUser.confidentialComplaintsAuthorized !== true) {
      throw new ForbiddenException({
        message:
          'Only authorized administrators can manage confidential complaint permissions',
        code: 'FORBIDDEN',
      });
    }

    if (staffId === currentUser.sub) {
      throw new ForbiddenException({
        message:
          'Administrators cannot modify their own confidential complaint access permission',
        code: 'SELF_MODIFICATION_FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: staffId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user || user.role === UserRole.STUDENT) {
        throw new NotFoundException({
          message: 'Staff user not found',
          code: 'STAFF_USER_NOT_FOUND',
        });
      }

      if (user.role !== UserRole.SYSTEM_ADMIN) {
        throw new ConflictException({
          message:
            'Confidential complaint access can only be assigned to SYSTEM_ADMIN accounts',
          code: 'INVALID_ROLE_FOR_CONFIDENTIAL_ACCESS',
        });
      }

      const previousAuthorized = Boolean(user.confidentialComplaintsAuthorized);
      user.confidentialComplaintsAuthorized = dto.authorized;
      await manager.save(User, user);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.CONFIDENTIAL_ACCESS_UPDATED,
          entityType: 'users',
          entityId: user.id,
          hostelId: null,
          previousValues: {
            confidentialComplaintsAuthorized: previousAuthorized,
          },
          newValues: {
            confidentialComplaintsAuthorized: dto.authorized,
          },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return user.id;
    });

    return this.loadStaffDtoOrFail(updatedId);
  }

  async resetStaffPassword(
    staffId: string,
    dto: AdminResetPasswordDto,
    currentUser: AuthenticatedUser,
  ): Promise<{
    userId: string;
    identifier: string;
    temporaryPassword: string;
    sessionsRevoked: boolean;
  }> {
    if (staffId === currentUser.sub) {
      throw new ForbiddenException({
        message:
          'Use /auth/change-password to change your own administrator password',
        code: 'SELF_MODIFICATION_FORBIDDEN',
      });
    }

    const temporaryPassword =
      dto.temporaryPassword ?? `Nust#${randomBytes(5).toString('hex')}`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const userIdentifier = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: staffId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user || user.role === UserRole.STUDENT) {
        throw new NotFoundException({
          message: 'Staff user not found',
          code: 'STAFF_USER_NOT_FOUND',
        });
      }

      user.passwordHash = passwordHash;
      await manager.save(User, user);

      await manager.update(
        RefreshToken,
        { userId: user.id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.STAFF_PASSWORD_RESET,
          entityType: 'users',
          entityId: user.id,
          hostelId: user.assignedHostelId,
          newValues: { sessionsRevoked: true },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return user.identifier;
    });

    return {
      userId: staffId,
      identifier: userIdentifier,
      temporaryPassword,
      sessionsRevoked: true,
    };
  }

  private validateStaffRoleAndHostel(
    role: UserRole,
    staffTitle: StaffTitle,
    assignedHostelId: string | null,
  ): void {
    if (role === UserRole.HOSTEL_MANAGER) {
      if (
        staffTitle !== StaffTitle.MANAGER &&
        staffTitle !== StaffTitle.CARETAKER
      ) {
        throw new BadRequestException({
          message:
            'HOSTEL_MANAGER accounts must have staffTitle MANAGER or CARETAKER',
          code: 'VALIDATION_ERROR',
        });
      }
      if (!assignedHostelId) {
        throw new BadRequestException({
          message: 'assignedHostelId is required for Hostel Manager/Caretaker accounts',
          code: 'VALIDATION_ERROR',
        });
      }
    } else if (role === UserRole.SYSTEM_ADMIN) {
      if (staffTitle !== StaffTitle.ADMIN) {
        throw new BadRequestException({
          message: 'SYSTEM_ADMIN accounts must have staffTitle ADMIN',
          code: 'VALIDATION_ERROR',
        });
      }
      if (assignedHostelId) {
        throw new BadRequestException({
          message: 'SYSTEM_ADMIN accounts cannot be assigned to a specific hostel',
          code: 'VALIDATION_ERROR',
        });
      }
    }
  }

  private async loadStaffDtoOrFail(
    staffId: string,
  ): Promise<StaffAccountResponseDto> {
    const user = await this.userRepo.findOne({
      where: { id: staffId },
      relations: { assignedHostel: true },
    });
    if (!user) {
      throw new NotFoundException({
        message: 'Staff user not found',
        code: 'STAFF_USER_NOT_FOUND',
      });
    }
    return toStaffAccountResponseDto(user);
  }
}
