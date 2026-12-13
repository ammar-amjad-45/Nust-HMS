import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AnnouncementPriority,
  AnnouncementScope,
  AuditAction,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import {
  AnnouncementResponseDto,
  toAnnouncementResponseDto,
} from './dto/announcement.response.dto';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { QueryAnnouncementsDto } from './dto/query-announcements.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';
import { Announcement } from './entities/announcement.entity';

export interface PaginatedAnnouncementsResult {
  data: AnnouncementResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectRepository(Announcement)
    private readonly announcementRepo: Repository<Announcement>,
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async createAnnouncement(
    dto: CreateAnnouncementDto,
    currentUser: AuthenticatedUser,
  ): Promise<AnnouncementResponseDto> {
    let targetHostelId: string | null = null;

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (dto.scope !== AnnouncementScope.HOSTEL_SPECIFIC) {
        throw new ForbiddenException({
          message:
            'Hostel Managers can only publish HOSTEL_SPECIFIC announcements',
          code: 'FORBIDDEN',
        });
      }
      if (dto.hostelId && dto.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'Hostel Managers can only publish announcements for their assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      targetHostelId = currentUser.assignedHostelId;
    } else if (dto.scope === AnnouncementScope.UNIVERSITY_WIDE) {
      if (dto.hostelId) {
        throw new BadRequestException({
          message:
            'hostelId must not be specified for UNIVERSITY_WIDE announcements',
          code: 'INVALID_ANNOUNCEMENT_SCOPE',
        });
      }
      targetHostelId = null;
    } else {
      if (!dto.hostelId) {
        throw new BadRequestException({
          message: 'hostelId is required for HOSTEL_SPECIFIC announcements',
          code: 'INVALID_ANNOUNCEMENT_SCOPE',
        });
      }
      const hostel = await this.hostelRepo.findOne({
        where: { id: dto.hostelId },
      });
      if (!hostel) {
        throw new NotFoundException({
          message: 'Target hostel not found',
          code: 'NOT_FOUND',
        });
      }
      targetHostelId = hostel.id;
    }

    let expiresAt: Date | null = null;
    if (dto.expiresAt) {
      expiresAt = new Date(dto.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
        throw new BadRequestException({
          message: 'expiresAt must be a valid future ISO timestamp',
          code: 'VALIDATION_ERROR',
        });
      }
    }

    const savedId = await this.dataSource.transaction(async (manager) => {
      const entity = manager.create(Announcement, {
        title: dto.title,
        body: dto.body,
        scope: dto.scope,
        hostelId: targetHostelId,
        priority: dto.priority ?? AnnouncementPriority.NORMAL,
        isActive: true,
        publishedAt: new Date(),
        expiresAt,
        publishedByUserId: currentUser.sub,
      });

      const saved = await manager.save(Announcement, entity);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.ANNOUNCEMENT_PUBLISHED,
          entityType: 'Announcement',
          entityId: saved.id,
          hostelId: saved.hostelId,
          newValues: {
            title: saved.title,
            scope: saved.scope,
            priority: saved.priority,
            hostelId: saved.hostelId,
          },
        },
        manager,
      );

      return saved.id;
    });

    return this.loadDtoOrFail(savedId);
  }

  async getAnnouncements(
    query: QueryAnnouncementsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedAnnouncementsResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const now = new Date();

    const qb = this.announcementRepo
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.hostel', 'hostel')
      .leftJoinAndSelect('a.publishedByUser', 'publishedByUser')
      .orderBy('a.publishedAt', 'DESC')
      .addOrderBy('a.createdAt', 'DESC');

    if (currentUser.role === UserRole.STUDENT) {
      const student = await this.studentRepo.findOne({
        where: { userId: currentUser.sub },
      });
      if (!student) {
        throw new NotFoundException({
          message: 'Student profile not found',
          code: 'STUDENT_PROFILE_NOT_FOUND',
        });
      }

      if (query.hostelId && query.hostelId !== student.hostelId) {
        throw new ForbiddenException({
          message:
            'Students cannot filter announcements for another hostel',
          code: 'FORBIDDEN',
        });
      }

      qb.andWhere('a.isActive = true');
      qb.andWhere('(a.expiresAt IS NULL OR a.expiresAt > :now)', { now });

      if (query.hostelId) {
        qb.andWhere('a.hostelId = :studentHostelId', {
          studentHostelId: student.hostelId,
        });
      } else if (student.hostelId) {
        qb.andWhere(
          '(a.scope = :uniScope OR (a.scope = :hostelScope AND a.hostelId = :studentHostelId))',
          {
            uniScope: AnnouncementScope.UNIVERSITY_WIDE,
            hostelScope: AnnouncementScope.HOSTEL_SPECIFIC,
            studentHostelId: student.hostelId,
          },
        );
      } else {
        qb.andWhere('a.scope = :uniScope', {
          uniScope: AnnouncementScope.UNIVERSITY_WIDE,
        });
      }
    } else if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message:
            'Hostel Managers cannot filter announcements for another hostel',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId) {
        qb.andWhere('a.hostelId = :assignedHostelId', {
          assignedHostelId: currentUser.assignedHostelId,
        });
      } else {
        qb.andWhere(
          '(a.scope = :uniScope OR (a.scope = :hostelScope AND a.hostelId = :assignedHostelId))',
          {
            uniScope: AnnouncementScope.UNIVERSITY_WIDE,
            hostelScope: AnnouncementScope.HOSTEL_SPECIFIC,
            assignedHostelId: currentUser.assignedHostelId,
          },
        );
      }
      if (query.activeOnly === true) {
        qb.andWhere('a.isActive = true');
        qb.andWhere('(a.expiresAt IS NULL OR a.expiresAt > :now)', { now });
      }
    } else {
      if (query.hostelId) {
        qb.andWhere('a.hostelId = :hostelId', { hostelId: query.hostelId });
      }
      if (query.activeOnly === true) {
        qb.andWhere('a.isActive = true');
        qb.andWhere('(a.expiresAt IS NULL OR a.expiresAt > :now)', { now });
      }
    }

    if (query.scope) {
      qb.andWhere('a.scope = :scope', { scope: query.scope });
    }
    if (query.priority) {
      qb.andWhere('a.priority = :priority', { priority: query.priority });
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: items.map(toAnnouncementResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async updateAnnouncement(
    announcementId: string,
    dto: UpdateAnnouncementDto,
    currentUser: AuthenticatedUser,
  ): Promise<AnnouncementResponseDto> {
    if (currentUser.role === UserRole.HOSTEL_MANAGER && !currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const ann = await manager.findOne(Announcement, {
        where: { id: announcementId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!ann) {
        throw new NotFoundException({
          message: 'Announcement not found',
          code: 'ANNOUNCEMENT_NOT_FOUND',
        });
      }

      if (currentUser.role === UserRole.HOSTEL_MANAGER) {
        if (
          ann.scope !== AnnouncementScope.HOSTEL_SPECIFIC ||
          ann.hostelId !== currentUser.assignedHostelId
        ) {
          throw new ForbiddenException({
            message:
              'Hostel Managers can only update HOSTEL_SPECIFIC announcements for their assigned hostel',
            code: 'FORBIDDEN',
          });
        }
      }

      const previousValues = {
        title: ann.title,
        priority: ann.priority,
        isActive: ann.isActive,
        expiresAt: ann.expiresAt ? ann.expiresAt.toISOString() : null,
      };
      const wasActive = ann.isActive;

      if (dto.title !== undefined) {
        ann.title = dto.title;
      }
      if (dto.body !== undefined) {
        ann.body = dto.body;
      }
      if (dto.priority !== undefined) {
        ann.priority = dto.priority;
      }
      if (dto.isActive !== undefined) {
        ann.isActive = dto.isActive;
      }
      if (dto.expiresAt !== undefined) {
        ann.expiresAt = dto.expiresAt === null ? null : new Date(dto.expiresAt);
      }

      await manager.save(Announcement, ann);

      const action =
        wasActive && ann.isActive === false
          ? AuditAction.ANNOUNCEMENT_ARCHIVED
          : AuditAction.ANNOUNCEMENT_UPDATED;

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action,
          entityType: 'Announcement',
          entityId: ann.id,
          hostelId: ann.hostelId,
          previousValues,
          newValues: {
            title: ann.title,
            priority: ann.priority,
            isActive: ann.isActive,
            expiresAt: ann.expiresAt ? ann.expiresAt.toISOString() : null,
          },
        },
        manager,
      );

      return ann.id;
    });

    return this.loadDtoOrFail(updatedId);
  }

  private async loadDtoOrFail(
    announcementId: string,
  ): Promise<AnnouncementResponseDto> {
    const ann = await this.announcementRepo.findOne({
      where: { id: announcementId },
      relations: { hostel: true, publishedByUser: true },
    });
    if (!ann) {
      throw new NotFoundException({
        message: 'Announcement not found',
        code: 'ANNOUNCEMENT_NOT_FOUND',
      });
    }
    return toAnnouncementResponseDto(ann);
  }
}
