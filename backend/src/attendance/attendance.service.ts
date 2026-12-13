import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  In,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AttendanceAttemptOutcome,
  AttendanceStatus,
  AttendanceVerificationMethod,
  AuditAction,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Student } from '../students/entities/student.entity';
import { SystemConfigService } from '../system-config/system-config.service';
import {
  AttendanceExceptionResponseDto,
  AttendanceHistoryResponseDto,
  AttendanceRecordResponseDto,
  TodayAttendanceResponseDto,
  toAttendanceAttemptResponseDto,
  toAttendanceRecordResponseDto,
} from './dto/attendance.response.dto';
import { CorrectAttendanceDto } from './dto/correct-attendance.dto';
import { ManualAttendanceDto } from './dto/manual-attendance.dto';
import { QueryAttendanceExceptionsDto } from './dto/query-attendance-exceptions.dto';
import { QueryAttendanceHistoryDto } from './dto/query-attendance-history.dto';
import { QueryAttendanceDto } from './dto/query-attendance.dto';
import { SubmitGpsAttendanceDto } from './dto/submit-gps-attendance.dto';
import { AttendanceAttempt } from './entities/attendance-attempt.entity';
import { AttendanceCorrection } from './entities/attendance-correction.entity';
import { AttendanceRecord } from './entities/attendance-record.entity';
import {
  countDerivedUnrecordedPastDays,
  getZonedDateAndMinutes,
  isFutureDate,
  isValidCalendarDate,
  isWithinAttendanceWindow,
} from './utils/attendance-time.util';

type GpsTxOutcome =
  | { kind: 'ALREADY_MARKED' }
  | { kind: 'EXHAUSTED' }
  | { kind: 'NO_GEOFENCE' }
  | { kind: 'FAILED_ACCURACY'; attemptNumber: number }
  | { kind: 'FAILED_OUTSIDE_GEOFENCE'; attemptNumber: number }
  | { kind: 'PASSED'; recordId: string };

export interface PaginatedAttendanceResult {
  data: AttendanceRecordResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface PaginatedAttendanceExceptionsResult {
  data: AttendanceExceptionResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(AttendanceRecord)
    private readonly recordRepo: Repository<AttendanceRecord>,
    @InjectRepository(AttendanceAttempt)
    private readonly attemptRepo: Repository<AttendanceAttempt>,
    @InjectRepository(AttendanceCorrection)
    private readonly correctionRepo: Repository<AttendanceCorrection>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly systemConfigService: SystemConfigService,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async submitGps(
    dto: SubmitGpsAttendanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<AttendanceRecordResponseDto> {
    const config = await this.systemConfigService.getAttendanceConfig();
    const now = new Date();
    const zoned = getZonedDateAndMinutes(config.timezone, now);

    if (
      !isWithinAttendanceWindow(
        zoned.minutesSinceMidnight,
        config.windowStartTime,
        config.windowEndTime,
      )
    ) {
      throw new ConflictException({
        message: 'Nightly GPS attendance window is currently closed',
        code: 'ATTENDANCE_WINDOW_CLOSED',
      });
    }

    const studentRef = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      select: { id: true, hostelId: true },
    });
    if (!studentRef) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }
    if (!studentRef.hostelId) {
      throw new ConflictException({
        message: 'No hostel is assigned to your student profile',
        code: 'STUDENT_HOSTEL_UNASSIGNED',
      });
    }

    const activeGeofences = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT "id" FROM "hostel_geofences" WHERE "hostel_id" = $1 AND "is_active" = true LIMIT 1;`,
      [studentRef.hostelId],
    );
    if (activeGeofences.length === 0) {
      throw new ConflictException({
        message: 'Active geofence is not configured for your hostel',
        code: 'HOSTEL_GEOFENCE_NOT_CONFIGURED',
      });
    }

    let txOutcome: GpsTxOutcome;
    try {
      txOutcome = await this.dataSource.transaction(async (manager) => {
        const student = await manager.findOne(Student, {
          where: { id: studentRef.id },
          lock: { mode: 'pessimistic_write' },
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

        const existingRecord = await manager.findOne(AttendanceRecord, {
          where: { studentId: student.id, attendanceDate: zoned.dateStr },
        });
        if (existingRecord) {
          return { kind: 'ALREADY_MARKED' };
        }

        const attemptsUsed = await manager.count(AttendanceAttempt, {
          where: {
            studentId: student.id,
            attendanceDate: zoned.dateStr,
            outcome: In([
              AttendanceAttemptOutcome.FAILED_ACCURACY,
              AttendanceAttemptOutcome.FAILED_OUTSIDE_GEOFENCE,
              AttendanceAttemptOutcome.PASSED,
            ]),
          },
        });

        if (attemptsUsed >= config.maxGpsAttempts) {
          return { kind: 'EXHAUSTED' };
        }

        const nextAttemptNumber = attemptsUsed + 1;

        if (dto.accuracyMeters > config.gpsAccuracyThresholdMeters) {
          const failureMessage = `Reported accuracy ${dto.accuracyMeters}m exceeds threshold ${config.gpsAccuracyThresholdMeters}m`;
          await manager.save(
            AttendanceAttempt,
            manager.create(AttendanceAttempt, {
              studentId: student.id,
              hostelId: student.hostelId,
              attendanceDate: zoned.dateStr,
              attemptNumber: nextAttemptNumber,
              latitude: dto.latitude,
              longitude: dto.longitude,
              accuracyMeters: dto.accuracyMeters,
              outcome: AttendanceAttemptOutcome.FAILED_ACCURACY,
              failureMessage,
              attemptedAt: now,
            }),
          );
          return { kind: 'FAILED_ACCURACY', attemptNumber: nextAttemptNumber };
        }

        const coversRows = await manager.query<Array<{ is_inside: boolean }>>(
          `
          SELECT ST_Covers("boundary", ST_SetSRID(ST_MakePoint($1, $2), 4326)) AS "is_inside"
          FROM "hostel_geofences"
          WHERE "hostel_id" = $3 AND "is_active" = true
          LIMIT 1;
          `,
          [dto.longitude, dto.latitude, student.hostelId],
        );

        if (coversRows.length === 0) {
          return { kind: 'NO_GEOFENCE' };
        }

        if (!coversRows[0].is_inside) {
          const failureMessage =
            'Submitted GPS coordinates are outside your assigned hostel geofence';
          await manager.save(
            AttendanceAttempt,
            manager.create(AttendanceAttempt, {
              studentId: student.id,
              hostelId: student.hostelId,
              attendanceDate: zoned.dateStr,
              attemptNumber: nextAttemptNumber,
              latitude: dto.latitude,
              longitude: dto.longitude,
              accuracyMeters: dto.accuracyMeters,
              outcome: AttendanceAttemptOutcome.FAILED_OUTSIDE_GEOFENCE,
              failureMessage,
              attemptedAt: now,
            }),
          );
          return {
            kind: 'FAILED_OUTSIDE_GEOFENCE',
            attemptNumber: nextAttemptNumber,
          };
        }

        await manager.save(
          AttendanceAttempt,
          manager.create(AttendanceAttempt, {
            studentId: student.id,
            hostelId: student.hostelId,
            attendanceDate: zoned.dateStr,
            attemptNumber: nextAttemptNumber,
            latitude: dto.latitude,
            longitude: dto.longitude,
            accuracyMeters: dto.accuracyMeters,
            outcome: AttendanceAttemptOutcome.PASSED,
            failureMessage: null,
            attemptedAt: now,
          }),
        );

        const record = await manager.save(
          AttendanceRecord,
          manager.create(AttendanceRecord, {
            studentId: student.id,
            hostelId: student.hostelId,
            attendanceDate: zoned.dateStr,
            status: AttendanceStatus.PRESENT_GPS,
            verificationMethod: AttendanceVerificationMethod.GPS,
            submittedAt: now,
            latitude: dto.latitude,
            longitude: dto.longitude,
            accuracyMeters: dto.accuracyMeters,
            verifiedByUserId: null,
            manualReason: null,
          }),
        );

        return { kind: 'PASSED', recordId: record.id };
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError = error.driverError as { code?: string } | undefined;
        if (driverError?.code === '23505') {
          throw new ConflictException({
            message: 'Attendance has already been marked for today',
            code: 'ATTENDANCE_ALREADY_MARKED',
          });
        }
      }
      throw error;
    }

    switch (txOutcome.kind) {
      case 'ALREADY_MARKED':
        throw new ConflictException({
          message: 'Attendance has already been marked for today',
          code: 'ATTENDANCE_ALREADY_MARKED',
        });

      case 'EXHAUSTED':
        throw new ConflictException({
          message:
            'Maximum GPS attendance attempts exhausted for tonight. Please contact your Hostel Manager for manual verification.',
          code: 'GPS_ATTEMPTS_EXHAUSTED',
        });

      case 'NO_GEOFENCE':
        throw new ConflictException({
          message: 'Active geofence is not configured for your hostel',
          code: 'HOSTEL_GEOFENCE_NOT_CONFIGURED',
        });

      case 'FAILED_ACCURACY':
        if (txOutcome.attemptNumber >= config.maxGpsAttempts) {
          throw new ConflictException({
            message:
              'GPS accuracy is too low and maximum attempts are now exhausted. Contact your Hostel Manager for manual verification.',
            code: 'GPS_ATTEMPTS_EXHAUSTED',
          });
        }
        throw new ConflictException({
          message:
            'GPS accuracy is worse than the required threshold. Please move to an open area and retry.',
          code: 'GPS_ACCURACY_TOO_LOW',
        });

      case 'FAILED_OUTSIDE_GEOFENCE':
        if (txOutcome.attemptNumber >= config.maxGpsAttempts) {
          throw new ConflictException({
            message:
              'You are outside your assigned hostel geofence and maximum attempts are now exhausted. Contact your Hostel Manager for manual verification.',
            code: 'GPS_ATTEMPTS_EXHAUSTED',
          });
        }
        throw new ConflictException({
          message:
            'Your GPS coordinates are outside your assigned hostel geofence.',
          code: 'GPS_OUTSIDE_GEOFENCE',
        });

      case 'PASSED':
        return this.getHydratedRecordDto(txOutcome.recordId);
    }
  }

  async getMyToday(
    currentUser: AuthenticatedUser,
  ): Promise<TodayAttendanceResponseDto> {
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

    const config = await this.systemConfigService.getAttendanceConfig();
    const zoned = getZonedDateAndMinutes(config.timezone);
    const isWindowOpen = isWithinAttendanceWindow(
      zoned.minutesSinceMidnight,
      config.windowStartTime,
      config.windowEndTime,
    );

    const [record, attempts] = await Promise.all([
      this.recordRepo.findOne({
        where: { studentId: student.id, attendanceDate: zoned.dateStr },
        relations: {
          student: { user: true },
          hostel: true,
          verifiedByUser: true,
        },
      }),
      this.attemptRepo.find({
        where: { studentId: student.id, attendanceDate: zoned.dateStr },
        order: { attemptNumber: 'ASC' },
      }),
    ]);

    const countedOutcomes = new Set<AttendanceAttemptOutcome>([
      AttendanceAttemptOutcome.FAILED_ACCURACY,
      AttendanceAttemptOutcome.FAILED_OUTSIDE_GEOFENCE,
      AttendanceAttemptOutcome.PASSED,
    ]);
    const attemptsUsed = attempts.filter((a) =>
      countedOutcomes.has(a.outcome),
    ).length;
    const attemptsRemaining = Math.max(0, config.maxGpsAttempts - attemptsUsed);

    let recordDto: AttendanceRecordResponseDto | null = null;
    if (record) {
      const correctionsCount = await this.correctionRepo.count({
        where: { attendanceRecordId: record.id },
      });
      recordDto = toAttendanceRecordResponseDto(record, correctionsCount);
    }

    return {
      attendanceDate: zoned.dateStr,
      window: {
        windowStartTime: config.windowStartTime,
        windowEndTime: config.windowEndTime,
        timezone: config.timezone,
        isWindowOpen,
        gpsAccuracyThresholdMeters: config.gpsAccuracyThresholdMeters,
        maxGpsAttempts: config.maxGpsAttempts,
      },
      attemptsUsed,
      attemptsRemaining,
      manualVerificationRecommended:
        record === null && attemptsRemaining === 0,
      record: recordDto,
      attempts: attempts.map(toAttendanceAttemptResponseDto),
    };
  }

  async getMyHistory(
    query: QueryAttendanceHistoryDto,
    currentUser: AuthenticatedUser,
  ): Promise<AttendanceHistoryResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      select: { id: true, joiningDate: true },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const config = await this.systemConfigService.getAttendanceConfig();
    const zoned = getZonedDateAndMinutes(config.timezone);
    const month = query.month ?? zoned.month;
    const year = query.year ?? zoned.year;

    const pad = (n: number) => String(n).padStart(2, '0');
    const startDate = `${year}-${pad(month)}-01`;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const endDate = `${year}-${pad(month)}-${pad(daysInMonth)}`;

    const records = await this.recordRepo.find({
      where: {
        studentId: student.id,
        attendanceDate: Between(startDate, endDate),
      },
      relations: {
        student: { user: true },
        hostel: true,
        verifiedByUser: true,
      },
      order: { attendanceDate: 'DESC' },
    });

    const correctionCountsMap = await this.getCorrectionsCountMap(
      records.map((r) => r.id),
    );

    let totalPresentGps = 0;
    let totalPresentManual = 0;
    let recordedAbsent = 0;
    let totalOnLeave = 0;
    const recordedDates = new Set<string>();

    for (const r of records) {
      recordedDates.add(r.attendanceDate);
      if (r.status === AttendanceStatus.PRESENT_GPS) totalPresentGps += 1;
      else if (r.status === AttendanceStatus.PRESENT_MANUAL)
        totalPresentManual += 1;
      else if (r.status === AttendanceStatus.ABSENT) recordedAbsent += 1;
      else if (r.status === AttendanceStatus.ON_LEAVE) totalOnLeave += 1;
    }

    const derivedUnrecordedPastDays = countDerivedUnrecordedPastDays({
      year,
      month,
      todayDateStr: zoned.dateStr,
      joiningDate: student.joiningDate ?? null,
      recordedDates,
    });

    const totalAbsent = recordedAbsent + derivedUnrecordedPastDays;
    const totalPresent = totalPresentGps + totalPresentManual;
    const denominator = totalPresent + totalAbsent;
    const attendancePercentage =
      denominator === 0
        ? 0
        : Math.round((totalPresent / denominator) * 10000) / 100;

    return {
      month,
      year,
      timezone: config.timezone,
      summary: {
        totalPresentGps,
        totalPresentManual,
        totalAbsent,
        derivedUnrecordedPastDays,
        totalOnLeave,
        attendancePercentage,
      },
      records: records.map((r) =>
        toAttendanceRecordResponseDto(r, correctionCountsMap.get(r.id) ?? 0),
      ),
    };
  }

  async findAll(
    query: QueryAttendanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedAttendanceResult> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    if (query.date) this.assertValidCalendarDateField('date', query.date);
    if (query.fromDate)
      this.assertValidCalendarDateField('fromDate', query.fromDate);
    if (query.toDate) this.assertValidCalendarDateField('toDate', query.toDate);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.recordRepo
      .createQueryBuilder('record')
      .leftJoinAndSelect('record.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('record.hostel', 'hostel')
      .leftJoinAndSelect('record.verifiedByUser', 'verifiedByUser');

    if (scopedHostelId) {
      qb.andWhere('record.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.date) {
      qb.andWhere('record.attendanceDate = :date', { date: query.date });
    }
    if (query.fromDate) {
      qb.andWhere('record.attendanceDate >= :fromDate', {
        fromDate: query.fromDate,
      });
    }
    if (query.toDate) {
      qb.andWhere('record.attendanceDate <= :toDate', { toDate: query.toDate });
    }
    if (query.studentId) {
      qb.andWhere('record.studentId = :studentId', {
        studentId: query.studentId,
      });
    }
    if (query.status) {
      qb.andWhere('record.status = :status', { status: query.status });
    }
    if (query.verificationMethod) {
      qb.andWhere('record.verificationMethod = :verificationMethod', {
        verificationMethod: query.verificationMethod,
      });
    }
    if (query.search) {
      qb.andWhere(
        '(student.cmsId ILIKE :search OR studentUser.fullName ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    qb.orderBy('record.attendanceDate', 'DESC')
      .addOrderBy('record.submittedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [records, totalItems] = await qb.getManyAndCount();
    const correctionCountsMap = await this.getCorrectionsCountMap(
      records.map((r) => r.id),
    );
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      data: records.map((r) =>
        toAttendanceRecordResponseDto(r, correctionCountsMap.get(r.id) ?? 0),
      ),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }

  async findExceptions(
    query: QueryAttendanceExceptionsDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedAttendanceExceptionsResult> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const config = await this.systemConfigService.getAttendanceConfig();
    const zoned = getZonedDateAndMinutes(config.timezone);
    const targetDate = query.date ?? zoned.dateStr;
    this.assertValidCalendarDateField('date', targetDate);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.attemptRepo
      .createQueryBuilder('attempt')
      .leftJoinAndSelect('attempt.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('attempt.hostel', 'hostel')
      .where('attempt.outcome != :passedOutcome', {
        passedOutcome: AttendanceAttemptOutcome.PASSED,
      })
      .andWhere('attempt.attendanceDate = :targetDate', { targetDate });

    if (scopedHostelId) {
      qb.andWhere('attempt.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.outcome) {
      qb.andWhere('attempt.outcome = :outcome', { outcome: query.outcome });
    }

    qb.orderBy('attempt.attemptedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [attempts, totalItems] = await qb.getManyAndCount();

    const studentIds = Array.from(new Set(attempts.map((a) => a.studentId)));
    const recordMap = new Map<string, AttendanceRecord>();
    if (studentIds.length > 0) {
      const existingRecords = await this.recordRepo.find({
        where: {
          studentId: In(studentIds),
          attendanceDate: targetDate,
        },
      });
      for (const rec of existingRecords) {
        recordMap.set(rec.studentId, rec);
      }
    }

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      data: attempts.map((a) => {
        const rec = recordMap.get(a.studentId) ?? null;
        return {
          id: a.id,
          studentId: a.studentId,
          student: {
            id: a.student?.id ?? a.studentId,
            cmsId: a.student?.cmsId ?? '',
            fullName: a.student?.user?.fullName ?? '',
          },
          hostelId: a.hostelId ?? null,
          hostel: a.hostel
            ? {
                id: a.hostel.id,
                name: a.hostel.name,
                code: a.hostel.code,
              }
            : null,
          attendanceDate: a.attendanceDate,
          attemptNumber: a.attemptNumber,
          latitude: a.latitude,
          longitude: a.longitude,
          accuracyMeters: a.accuracyMeters,
          outcome: a.outcome,
          failureMessage: a.failureMessage ?? null,
          attemptedAt: a.attemptedAt.toISOString(),
          isResolvedManually:
            rec !== null &&
            rec.verificationMethod === AttendanceVerificationMethod.MANUAL,
          currentAttendanceStatus: rec ? rec.status : null,
        };
      }),
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
      },
    };
  }

  async manualVerify(
    dto: ManualAttendanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<AttendanceRecordResponseDto> {
    const managerHostelId = currentUser.assignedHostelId;
    if (!managerHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const config = await this.systemConfigService.getAttendanceConfig();
    const now = new Date();
    const zoned = getZonedDateAndMinutes(config.timezone, now);
    const attendanceDate = dto.attendanceDate ?? zoned.dateStr;

    this.assertValidCalendarDateField('attendanceDate', attendanceDate);
    if (isFutureDate(attendanceDate, config.timezone, now)) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: 'attendanceDate',
            message: 'attendanceDate cannot be in the future',
          },
        ],
      });
    }

    const status = dto.status ?? AttendanceStatus.PRESENT_MANUAL;

    let savedRecordId: string;
    try {
      savedRecordId = await this.dataSource.transaction(async (manager) => {
        const student = await manager.findOne(Student, {
          where: { id: dto.studentId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!student) {
          throw new NotFoundException({
            message: 'Student profile not found',
            code: 'STUDENT_PROFILE_NOT_FOUND',
          });
        }
        if (student.hostelId !== managerHostelId) {
          throw new ForbiddenException({
            message:
              'You can only verify attendance for students in your assigned hostel',
            code: 'FORBIDDEN',
          });
        }

        const existing = await manager.findOne(AttendanceRecord, {
          where: { studentId: student.id, attendanceDate },
        });
        if (existing) {
          throw new ConflictException({
            message: 'Attendance has already been marked for this date',
            code: 'ATTENDANCE_ALREADY_MARKED',
          });
        }

        const record = await manager.save(
          AttendanceRecord,
          manager.create(AttendanceRecord, {
            studentId: student.id,
            hostelId: managerHostelId,
            attendanceDate,
            status,
            verificationMethod: AttendanceVerificationMethod.MANUAL,
            submittedAt: now,
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            verifiedByUserId: currentUser.sub,
            manualReason: dto.reason,
          }),
        );

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.ATTENDANCE_MANUAL_VERIFIED,
            entityType: 'attendance_records',
            entityId: record.id,
            hostelId: managerHostelId,
            previousValues: null,
            newValues: {
              studentId: student.id,
              attendanceDate,
              status,
              verificationMethod: AttendanceVerificationMethod.MANUAL,
            },
            reason: dto.reason,
          },
          manager,
        );

        return record.id;
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError = error.driverError as { code?: string } | undefined;
        if (driverError?.code === '23505') {
          throw new ConflictException({
            message: 'Attendance has already been marked for this date',
            code: 'ATTENDANCE_ALREADY_MARKED',
          });
        }
      }
      throw error;
    }

    return this.getHydratedRecordDto(savedRecordId);
  }

  async correctAttendance(
    recordId: string,
    dto: CorrectAttendanceDto,
    currentUser: AuthenticatedUser,
  ): Promise<AttendanceRecordResponseDto> {
    const managerHostelId = currentUser.assignedHostelId;
    if (!managerHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const latestCorrection = await this.dataSource.transaction(
      async (manager) => {
        const record = await manager.findOne(AttendanceRecord, {
          where: { id: recordId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!record) {
          throw new NotFoundException({
            message: 'Attendance record not found',
            code: 'ATTENDANCE_RECORD_NOT_FOUND',
          });
        }
        if (record.hostelId !== managerHostelId) {
          throw new ForbiddenException({
            message:
              'You can only correct attendance records for your assigned hostel',
            code: 'FORBIDDEN',
          });
        }

        const previousValues = {
          status: record.status,
          verificationMethod: record.verificationMethod,
          manualReason: record.manualReason,
        };

        const correction = await manager.save(
          AttendanceCorrection,
          manager.create(AttendanceCorrection, {
            attendanceRecordId: record.id,
            correctedByUserId: currentUser.sub,
            previousStatus: record.status,
            newStatus: dto.status,
            previousVerificationMethod: record.verificationMethod,
            newVerificationMethod: AttendanceVerificationMethod.MANUAL,
            reason: dto.reason,
          }),
        );

        record.status = dto.status;
        record.verificationMethod = AttendanceVerificationMethod.MANUAL;
        record.verifiedByUserId = currentUser.sub;
        record.manualReason = dto.reason;
        await manager.save(AttendanceRecord, record);

        await this.auditService.record(
          {
            actorUserId: currentUser.sub,
            actorRole: currentUser.role,
            action: AuditAction.ATTENDANCE_CORRECTED,
            entityType: 'attendance_records',
            entityId: record.id,
            hostelId: record.hostelId,
            previousValues,
            newValues: {
              status: record.status,
              verificationMethod: record.verificationMethod,
              manualReason: record.manualReason,
            },
            reason: dto.reason,
          },
          manager,
        );

        return correction;
      },
    );

    const hydratedLatestCorrection = await this.correctionRepo.findOne({
      where: { id: latestCorrection.id },
      relations: { correctedByUser: true },
    });

    return this.getHydratedRecordDto(recordId, hydratedLatestCorrection);
  }

  private resolveScopedHostelId(
    requestedHostelId: string | undefined,
    currentUser: AuthenticatedUser,
  ): string | undefined {
    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (
        requestedHostelId &&
        requestedHostelId !== currentUser.assignedHostelId
      ) {
        throw new ForbiddenException({
          message: 'You can only view attendance for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return currentUser.assignedHostelId;
    }

    return requestedHostelId;
  }

  private assertValidCalendarDateField(field: string, value: string): void {
    if (!isValidCalendarDate(value)) {
      throw new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [{ field, message: `${field} must be a valid calendar date` }],
      });
    }
  }

  private async getCorrectionsCountMap(
    recordIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (recordIds.length === 0) {
      return map;
    }

    const rows = await this.correctionRepo
      .createQueryBuilder('corr')
      .select('corr.attendance_record_id', 'recordId')
      .addSelect('COUNT(corr.id)', 'cnt')
      .where('corr.attendance_record_id IN (:...recordIds)', { recordIds })
      .groupBy('corr.attendance_record_id')
      .getRawMany<{ recordId: string; cnt: string }>();

    for (const row of rows) {
      map.set(row.recordId, Number(row.cnt) || 0);
    }

    return map;
  }

  private async getHydratedRecordDto(
    recordId: string,
    latestCorrection: AttendanceCorrection | null = null,
  ): Promise<AttendanceRecordResponseDto> {
    const record = await this.recordRepo.findOneOrFail({
      where: { id: recordId },
      relations: {
        student: { user: true },
        hostel: true,
        verifiedByUser: true,
      },
    });
    const correctionsCount = await this.correctionRepo.count({
      where: { attendanceRecordId: recordId },
    });

    return toAttendanceRecordResponseDto(
      record,
      correctionsCount,
      latestCorrection,
    );
  }
}
