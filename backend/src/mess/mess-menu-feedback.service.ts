import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import {
  isFutureDate,
  isValidCalendarDate,
} from '../attendance/utils/attendance-time.util';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  DayOfWeek,
  MealType,
  MessFeedbackStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { CreateMessFeedbackDto } from './dto/create-mess-feedback.dto';
import {
  HostelMessMenuResponseDto,
  MessFeedbackResponseDto,
  MessMenuItemDto,
  toMessFeedbackResponseDto,
  toMessMenuItemDto,
} from './dto/mess-config-menu-feedback.response.dto';
import {
  QueryMessFeedbackDto,
  QueryMyMessFeedbackDto,
} from './dto/query-mess-feedback.dto';
import { UpdateMessFeedbackStatusDto } from './dto/update-mess-feedback-status.dto';
import { UpsertMessMenuDto } from './dto/upsert-mess-menu.dto';
import { MessFeedback } from './entities/mess-feedback.entity';
import { MessMenu } from './entities/mess-menu.entity';

const ORDERED_DAYS: DayOfWeek[] = [
  DayOfWeek.MONDAY,
  DayOfWeek.TUESDAY,
  DayOfWeek.WEDNESDAY,
  DayOfWeek.THURSDAY,
  DayOfWeek.FRIDAY,
  DayOfWeek.SATURDAY,
  DayOfWeek.SUNDAY,
];

const MEAL_ORDER: Record<MealType, number> = {
  [MealType.BREAKFAST]: 0,
  [MealType.LUNCH]: 1,
  [MealType.DINNER]: 2,
};

export interface PaginatedMessFeedbackResult {
  data: MessFeedbackResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class MessMenuFeedbackService {
  constructor(
    @InjectRepository(MessMenu)
    private readonly menuRepo: Repository<MessMenu>,
    @InjectRepository(MessFeedback)
    private readonly feedbackRepo: Repository<MessFeedback>,
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async getMenu(
    hostelIdQuery: string | undefined,
    currentUser: AuthenticatedUser,
  ): Promise<HostelMessMenuResponseDto> {
    if (hostelIdQuery !== undefined && !isUUID(hostelIdQuery, '4')) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          { field: 'hostelId', message: 'hostelId must be a valid UUID' },
        ],
      });
    }

    const targetHostelId = await this.resolveMenuHostelId(
      hostelIdQuery,
      currentUser,
    );

    const hostel = await this.hostelRepo.findOne({
      where: { id: targetHostelId },
    });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Hostel not found',
        code: 'NOT_FOUND',
      });
    }

    const menus = await this.menuRepo.find({
      where: { hostelId: targetHostelId },
    });

    const weeklyMenu = {} as Record<DayOfWeek, MessMenuItemDto[]>;
    for (const day of ORDERED_DAYS) {
      weeklyMenu[day] = [];
    }

    for (const menu of menus) {
      weeklyMenu[menu.dayOfWeek].push(toMessMenuItemDto(menu));
    }

    for (const day of ORDERED_DAYS) {
      weeklyMenu[day].sort(
        (a, b) => MEAL_ORDER[a.mealType] - MEAL_ORDER[b.mealType],
      );
    }

    const todayDayOfWeek = this.getTodayDayOfWeekPkt();

    return {
      hostel: {
        id: hostel.id,
        name: hostel.name,
        code: hostel.code,
      },
      todayDayOfWeek,
      todayMenu: weeklyMenu[todayDayOfWeek],
      weeklyMenu,
    };
  }

  async upsertMenu(
    hostelId: string,
    dayOfWeek: DayOfWeek,
    mealType: MealType,
    dto: UpsertMessMenuDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessMenuItemDto> {
    if (
      currentUser.role === UserRole.HOSTEL_MANAGER &&
      (!currentUser.assignedHostelId ||
        hostelId !== currentUser.assignedHostelId)
    ) {
      throw new ForbiddenException({
        message: 'You can only manage the mess menu of your assigned hostel',
        code: 'FORBIDDEN',
      });
    }

    if (dto.endTime <= dto.startTime) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'endTime',
            message: 'endTime must be strictly after startTime',
          },
        ],
      });
    }

    const hostel = await this.hostelRepo.findOne({ where: { id: hostelId } });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Hostel not found',
        code: 'NOT_FOUND',
      });
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      let menu = await manager.findOne(MessMenu, {
        where: { hostelId, dayOfWeek, mealType },
        lock: { mode: 'pessimistic_write' },
      });

      const previousValues = menu
        ? {
            startTime: menu.startTime,
            endTime: menu.endTime,
            items: menu.items,
            notes: menu.notes,
          }
        : null;

      if (!menu) {
        menu = manager.create(MessMenu, {
          hostelId,
          dayOfWeek,
          mealType,
          startTime: dto.startTime,
          endTime: dto.endTime,
          items: dto.items,
          notes: dto.notes ?? null,
          updatedByUserId: currentUser.sub,
        });
      } else {
        menu.startTime = dto.startTime;
        menu.endTime = dto.endTime;
        menu.items = dto.items;
        menu.notes = dto.notes ?? null;
        menu.updatedByUserId = currentUser.sub;
      }

      const persisted = await manager.save(MessMenu, menu);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MESS_MENU_UPDATED,
          entityType: 'mess_menus',
          entityId: persisted.id,
          hostelId,
          previousValues,
          newValues: {
            dayOfWeek,
            mealType,
            startTime: persisted.startTime,
            endTime: persisted.endTime,
            items: persisted.items,
            notes: persisted.notes,
          },
        },
        manager,
      );

      return persisted;
    });

    return toMessMenuItemDto(saved);
  }

  async createFeedback(
    dto: CreateMessFeedbackDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessFeedbackResponseDto> {
    if (
      !isValidCalendarDate(dto.mealDate) ||
      isFutureDate(dto.mealDate, 'Asia/Karachi')
    ) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'mealDate',
            message: 'mealDate must be a valid non-future YYYY-MM-DD date',
          },
        ],
      });
    }

    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      select: { id: true, hostelId: true },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }
    if (!student.hostelId) {
      throw new ConflictException({
        message: 'No hostel is assigned to your student profile',
        code: 'STUDENT_HOSTEL_UNASSIGNED',
      });
    }

    const created = await this.feedbackRepo.save(
      this.feedbackRepo.create({
        studentId: student.id,
        hostelId: student.hostelId,
        mealDate: dto.mealDate,
        mealType: dto.mealType,
        category: dto.category,
        rating: dto.rating,
        comment: dto.comment ?? null,
        status: MessFeedbackStatus.SUBMITTED,
      }),
    );

    const hydrated = await this.feedbackRepo.findOneOrFail({
      where: { id: created.id },
      relations: {
        student: { user: true },
        hostel: true,
        reviewedByUser: true,
      },
    });
    return toMessFeedbackResponseDto(hydrated);
  }

  async getMyFeedback(
    query: QueryMyMessFeedbackDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedMessFeedbackResult> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      select: { id: true },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.feedbackRepo
      .createQueryBuilder('fb')
      .leftJoinAndSelect('fb.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('fb.hostel', 'hostel')
      .leftJoinAndSelect('fb.reviewedByUser', 'reviewedByUser')
      .where('fb.studentId = :studentId', { studentId: student.id });

    if (query.status) {
      qb.andWhere('fb.status = :status', { status: query.status });
    }

    qb.orderBy('fb.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [rows, totalItems] = await qb.getManyAndCount();
    return {
      data: rows.map(toMessFeedbackResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / limit),
      },
    };
  }

  async findAllFeedback(
    query: QueryMessFeedbackDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedMessFeedbackResult> {
    let scopedHostelId = query.hostelId;
    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only view mess feedback for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      scopedHostelId = currentUser.assignedHostelId;
    }

    if (query.fromDate && !isValidCalendarDate(query.fromDate)) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          { field: 'fromDate', message: 'fromDate must be a valid calendar date' },
        ],
      });
    }
    if (query.toDate && !isValidCalendarDate(query.toDate)) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          { field: 'toDate', message: 'toDate must be a valid calendar date' },
        ],
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.feedbackRepo
      .createQueryBuilder('fb')
      .leftJoinAndSelect('fb.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('fb.hostel', 'hostel')
      .leftJoinAndSelect('fb.reviewedByUser', 'reviewedByUser');

    if (scopedHostelId) {
      qb.andWhere('fb.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.mealType) {
      qb.andWhere('fb.mealType = :mealType', { mealType: query.mealType });
    }
    if (query.category) {
      qb.andWhere('fb.category = :category', { category: query.category });
    }
    if (query.status) {
      qb.andWhere('fb.status = :status', { status: query.status });
    }
    if (query.fromDate) {
      qb.andWhere('fb.mealDate >= :fromDate', { fromDate: query.fromDate });
    }
    if (query.toDate) {
      qb.andWhere('fb.mealDate <= :toDate', { toDate: query.toDate });
    }
    if (query.minRating !== undefined) {
      qb.andWhere('fb.rating >= :minRating', { minRating: query.minRating });
    }
    if (query.maxRating !== undefined) {
      qb.andWhere('fb.rating <= :maxRating', { maxRating: query.maxRating });
    }

    qb.orderBy('fb.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [rows, totalItems] = await qb.getManyAndCount();
    return {
      data: rows.map(toMessFeedbackResponseDto),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / limit),
      },
    };
  }

  async updateFeedbackStatus(
    feedbackId: string,
    dto: UpdateMessFeedbackStatusDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessFeedbackResponseDto> {
    await this.dataSource.transaction(async (manager) => {
      const feedback = await manager.findOne(MessFeedback, {
        where: { id: feedbackId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!feedback) {
        throw new NotFoundException({
          message: 'Mess feedback not found',
          code: 'NOT_FOUND',
        });
      }

      if (
        currentUser.role === UserRole.HOSTEL_MANAGER &&
        (!currentUser.assignedHostelId ||
          feedback.hostelId !== currentUser.assignedHostelId)
      ) {
        throw new ForbiddenException({
          message:
            'You can only update mess feedback for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }

      const previousValues = {
        status: feedback.status,
        staffRemarks: feedback.staffRemarks,
      };

      feedback.status = dto.status;
      feedback.staffRemarks = dto.staffRemarks ?? null;
      feedback.reviewedByUserId = currentUser.sub;
      feedback.reviewedAt = new Date();
      await manager.save(MessFeedback, feedback);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MESS_FEEDBACK_UPDATED,
          entityType: 'mess_feedback',
          entityId: feedback.id,
          hostelId: feedback.hostelId,
          previousValues,
          newValues: {
            status: feedback.status,
            staffRemarks: feedback.staffRemarks,
          },
          reason: dto.staffRemarks ?? null,
        },
        manager,
      );
    });

    const hydrated = await this.feedbackRepo.findOneOrFail({
      where: { id: feedbackId },
      relations: {
        student: { user: true },
        hostel: true,
        reviewedByUser: true,
      },
    });
    return toMessFeedbackResponseDto(hydrated);
  }

  private async resolveMenuHostelId(
    hostelIdQuery: string | undefined,
    currentUser: AuthenticatedUser,
  ): Promise<string> {
    if (currentUser.role === UserRole.STUDENT) {
      const student = await this.studentRepo.findOne({
        where: { userId: currentUser.sub },
        select: { id: true, hostelId: true },
      });
      if (!student) {
        throw new NotFoundException({
          message: 'Student profile not found',
          code: 'STUDENT_PROFILE_NOT_FOUND',
        });
      }
      if (!student.hostelId) {
        throw new ConflictException({
          message: 'No hostel is assigned to your student profile',
          code: 'STUDENT_HOSTEL_UNASSIGNED',
        });
      }
      if (hostelIdQuery && hostelIdQuery !== student.hostelId) {
        throw new ForbiddenException({
          message: 'You can only view the mess menu of your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return student.hostelId;
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (hostelIdQuery && hostelIdQuery !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only view the mess menu of your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return currentUser.assignedHostelId;
    }

    if (!hostelIdQuery) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'hostelId',
            message: 'hostelId query parameter is required for System Admin',
          },
        ],
      });
    }

    return hostelIdQuery;
  }

  private getTodayDayOfWeekPkt(): DayOfWeek {
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Karachi',
      weekday: 'long',
    })
      .format(new Date())
      .toUpperCase();
    return weekday as DayOfWeek;
  }
}
