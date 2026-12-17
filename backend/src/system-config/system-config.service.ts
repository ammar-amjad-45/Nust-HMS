import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuditAction, UserRole } from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { AttendanceConfigResponseDto } from './dto/attendance-config.response.dto';
import {
  GeoJsonPolygon,
  HostelGeofenceResponseDto,
} from './dto/hostel-geofence.response.dto';
import { isValidCalendarDate } from '../attendance/utils/attendance-time.util';
import { UpdateAcademicSessionConfigDto } from './dto/update-academic-session-config.dto';
import { UpdateAttendanceConfigDto } from './dto/update-attendance-config.dto';
import { UpdateNotificationChannelsConfigDto } from './dto/update-notification-channels-config.dto';
import { UpsertHostelGeofenceDto } from './dto/upsert-hostel-geofence.dto';
import { SystemSetting } from './entities/system-setting.entity';

const ATTENDANCE_POLICY_KEY = 'attendance_policy';
const ACADEMIC_SESSION_POLICY_KEY = 'academic_session_policy';
const NOTIFICATION_CHANNELS_POLICY_KEY = 'notification_channels_policy';

const DEFAULT_ATTENDANCE_POLICY = {
  windowStartTime: '22:30',
  windowEndTime: '23:30',
  timezone: 'Asia/Karachi',
  gpsAccuracyThresholdMeters: 50,
  maxGpsAttempts: 3,
};

const DEFAULT_ACADEMIC_SESSION_POLICY = {
  sessionName: 'Fall 2026',
  startDate: '2026-09-01',
  endDate: '2027-01-31',
  delayedClearanceDays: 7,
};

const DEFAULT_NOTIFICATION_CHANNELS_POLICY = {
  inAppEnabled: true,
  emailEnabled: false,
  smsEnabled: false,
};

export interface AcademicSessionConfigResponseDto {
  sessionName: string;
  startDate: string;
  endDate: string;
  delayedClearanceDays: number;
  updatedAt: string;
}

export interface NotificationChannelsConfigResponseDto {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  updatedAt: string;
}

interface GeofenceRow {
  id: string;
  hostel_id: string;
  boundary: GeoJsonPolygon;
  is_active: boolean;
  updated_by_user_id: string | null;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class SystemConfigService {
  constructor(
    @InjectRepository(SystemSetting)
    private readonly settingRepo: Repository<SystemSetting>,
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async getAttendanceConfig(): Promise<AttendanceConfigResponseDto> {
    const setting = await this.settingRepo.findOne({
      where: { key: ATTENDANCE_POLICY_KEY },
    });

    if (!setting) {
      return {
        ...DEFAULT_ATTENDANCE_POLICY,
        updatedAt: new Date(0).toISOString(),
      };
    }

    return this.mapSettingToConfigDto(setting);
  }

  async updateAttendanceConfig(
    dto: UpdateAttendanceConfigDto,
    currentUser: AuthenticatedUser,
  ): Promise<AttendanceConfigResponseDto> {
    if (dto.timezone !== undefined) {
      this.assertValidTimezone(dto.timezone);
    }

    const savedSetting = await this.dataSource.transaction(async (manager) => {
      let setting = await manager.findOne(SystemSetting, {
        where: { key: ATTENDANCE_POLICY_KEY },
        lock: { mode: 'pessimistic_write' },
      });

      const currentPolicy = setting
        ? this.extractPolicy(setting.value)
        : { ...DEFAULT_ATTENDANCE_POLICY };

      const mergedPolicy = {
        windowStartTime: dto.windowStartTime ?? currentPolicy.windowStartTime,
        windowEndTime: dto.windowEndTime ?? currentPolicy.windowEndTime,
        timezone: dto.timezone ?? currentPolicy.timezone,
        gpsAccuracyThresholdMeters:
          dto.gpsAccuracyThresholdMeters ??
          currentPolicy.gpsAccuracyThresholdMeters,
        maxGpsAttempts: dto.maxGpsAttempts ?? currentPolicy.maxGpsAttempts,
      };

      if (mergedPolicy.windowStartTime === mergedPolicy.windowEndTime) {
        throw new BadRequestException({
          message: 'Attendance window start and end times cannot be identical',
          code: 'INVALID_ATTENDANCE_WINDOW',
        });
      }

      if (!setting) {
        setting = manager.create(SystemSetting, {
          key: ATTENDANCE_POLICY_KEY,
          value: mergedPolicy,
          description:
            'Nightly GPS attendance window, accuracy threshold, and maximum attempts policy',
          updatedByUserId: currentUser.sub,
          effectiveFrom: new Date(),
        });
      } else {
        setting.value = mergedPolicy;
        setting.updatedByUserId = currentUser.sub;
        setting.effectiveFrom = new Date();
      }

      const saved = await manager.save(SystemSetting, setting);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.SYSTEM_CONFIG_UPDATED,
          entityType: 'system_settings',
          entityId: saved.id,
          hostelId: null,
          previousValues: currentPolicy,
          newValues: mergedPolicy,
          reason: dto.reason ?? null,
        },
        manager,
      );

      return saved;
    });

    return this.mapSettingToConfigDto(savedSetting);
  }

  async getAcademicSessionConfig(): Promise<AcademicSessionConfigResponseDto> {
    const setting = await this.settingRepo.findOne({
      where: { key: ACADEMIC_SESSION_POLICY_KEY },
    });

    if (!setting) {
      return {
        ...DEFAULT_ACADEMIC_SESSION_POLICY,
        updatedAt: new Date(0).toISOString(),
      };
    }

    return {
      ...this.extractAcademicSessionPolicy(setting.value),
      updatedAt: setting.updatedAt.toISOString(),
    };
  }

  async updateAcademicSessionConfig(
    dto: UpdateAcademicSessionConfigDto,
    currentUser: AuthenticatedUser,
  ): Promise<AcademicSessionConfigResponseDto> {
    if (dto.startDate !== undefined && !isValidCalendarDate(dto.startDate)) {
      throw new BadRequestException({
        message: 'startDate must be a valid YYYY-MM-DD calendar date',
        code: 'VALIDATION_ERROR',
      });
    }
    if (dto.endDate !== undefined && !isValidCalendarDate(dto.endDate)) {
      throw new BadRequestException({
        message: 'endDate must be a valid YYYY-MM-DD calendar date',
        code: 'VALIDATION_ERROR',
      });
    }

    const savedSetting = await this.dataSource.transaction(async (manager) => {
      let setting = await manager.findOne(SystemSetting, {
        where: { key: ACADEMIC_SESSION_POLICY_KEY },
        lock: { mode: 'pessimistic_write' },
      });

      const currentPolicy = setting
        ? this.extractAcademicSessionPolicy(setting.value)
        : { ...DEFAULT_ACADEMIC_SESSION_POLICY };

      const mergedPolicy = {
        sessionName: dto.sessionName ?? currentPolicy.sessionName,
        startDate: dto.startDate ?? currentPolicy.startDate,
        endDate: dto.endDate ?? currentPolicy.endDate,
        delayedClearanceDays:
          dto.delayedClearanceDays ?? currentPolicy.delayedClearanceDays,
      };

      if (mergedPolicy.endDate <= mergedPolicy.startDate) {
        throw new BadRequestException({
          message: 'endDate must be strictly after startDate',
          code: 'VALIDATION_ERROR',
        });
      }

      if (!setting) {
        setting = manager.create(SystemSetting, {
          key: ACADEMIC_SESSION_POLICY_KEY,
          value: mergedPolicy,
          description:
            'Active academic session window and delayed clearance SLA threshold',
          updatedByUserId: currentUser.sub,
          effectiveFrom: new Date(),
        });
      } else {
        setting.value = mergedPolicy;
        setting.updatedByUserId = currentUser.sub;
        setting.effectiveFrom = new Date();
      }

      const saved = await manager.save(SystemSetting, setting);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.ACADEMIC_SESSION_CONFIG_UPDATED,
          entityType: 'system_settings',
          entityId: saved.id,
          hostelId: null,
          previousValues: currentPolicy,
          newValues: mergedPolicy,
          reason: dto.reason ?? null,
        },
        manager,
      );

      return saved;
    });

    return {
      ...this.extractAcademicSessionPolicy(savedSetting.value),
      updatedAt: savedSetting.updatedAt.toISOString(),
    };
  }

  async getNotificationChannelsConfig(): Promise<NotificationChannelsConfigResponseDto> {
    const setting = await this.settingRepo.findOne({
      where: { key: NOTIFICATION_CHANNELS_POLICY_KEY },
    });

    if (!setting) {
      return {
        ...DEFAULT_NOTIFICATION_CHANNELS_POLICY,
        updatedAt: new Date(0).toISOString(),
      };
    }

    return {
      ...this.extractNotificationChannelsPolicy(setting.value),
      updatedAt: setting.updatedAt.toISOString(),
    };
  }

  async updateNotificationChannelsConfig(
    dto: UpdateNotificationChannelsConfigDto,
    currentUser: AuthenticatedUser,
  ): Promise<NotificationChannelsConfigResponseDto> {
    const savedSetting = await this.dataSource.transaction(async (manager) => {
      let setting = await manager.findOne(SystemSetting, {
        where: { key: NOTIFICATION_CHANNELS_POLICY_KEY },
        lock: { mode: 'pessimistic_write' },
      });

      const currentPolicy = setting
        ? this.extractNotificationChannelsPolicy(setting.value)
        : { ...DEFAULT_NOTIFICATION_CHANNELS_POLICY };

      const mergedPolicy = {
        inAppEnabled: dto.inAppEnabled ?? currentPolicy.inAppEnabled,
        emailEnabled: dto.emailEnabled ?? currentPolicy.emailEnabled,
        smsEnabled: dto.smsEnabled ?? currentPolicy.smsEnabled,
      };

      if (!setting) {
        setting = manager.create(SystemSetting, {
          key: NOTIFICATION_CHANNELS_POLICY_KEY,
          value: mergedPolicy,
          description: 'System-wide notification delivery channel toggles',
          updatedByUserId: currentUser.sub,
          effectiveFrom: new Date(),
        });
      } else {
        setting.value = mergedPolicy;
        setting.updatedByUserId = currentUser.sub;
        setting.effectiveFrom = new Date();
      }

      const saved = await manager.save(SystemSetting, setting);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.NOTIFICATION_CHANNELS_CONFIG_UPDATED,
          entityType: 'system_settings',
          entityId: saved.id,
          hostelId: null,
          previousValues: currentPolicy,
          newValues: mergedPolicy,
          reason: dto.reason ?? null,
        },
        manager,
      );

      return saved;
    });

    return {
      ...this.extractNotificationChannelsPolicy(savedSetting.value),
      updatedAt: savedSetting.updatedAt.toISOString(),
    };
  }

  private extractAcademicSessionPolicy(
    raw: Record<string, unknown>,
  ): typeof DEFAULT_ACADEMIC_SESSION_POLICY {
    return {
      sessionName:
        typeof raw.sessionName === 'string'
          ? raw.sessionName
          : DEFAULT_ACADEMIC_SESSION_POLICY.sessionName,
      startDate:
        typeof raw.startDate === 'string'
          ? raw.startDate
          : DEFAULT_ACADEMIC_SESSION_POLICY.startDate,
      endDate:
        typeof raw.endDate === 'string'
          ? raw.endDate
          : DEFAULT_ACADEMIC_SESSION_POLICY.endDate,
      delayedClearanceDays:
        typeof raw.delayedClearanceDays === 'number'
          ? raw.delayedClearanceDays
          : DEFAULT_ACADEMIC_SESSION_POLICY.delayedClearanceDays,
    };
  }

  private extractNotificationChannelsPolicy(
    raw: Record<string, unknown>,
  ): typeof DEFAULT_NOTIFICATION_CHANNELS_POLICY {
    return {
      inAppEnabled:
        typeof raw.inAppEnabled === 'boolean'
          ? raw.inAppEnabled
          : DEFAULT_NOTIFICATION_CHANNELS_POLICY.inAppEnabled,
      emailEnabled:
        typeof raw.emailEnabled === 'boolean'
          ? raw.emailEnabled
          : DEFAULT_NOTIFICATION_CHANNELS_POLICY.emailEnabled,
      smsEnabled:
        typeof raw.smsEnabled === 'boolean'
          ? raw.smsEnabled
          : DEFAULT_NOTIFICATION_CHANNELS_POLICY.smsEnabled,
    };
  }

  async getHostelGeofence(
    hostelId: string,
    currentUser: AuthenticatedUser,
  ): Promise<HostelGeofenceResponseDto> {
    await this.assertGeofenceReadScope(hostelId, currentUser);

    const hostel = await this.hostelRepo.findOne({ where: { id: hostelId } });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Hostel not found',
        code: 'NOT_FOUND',
      });
    }

    const rows = await this.dataSource.query<GeofenceRow[]>(
      `
      SELECT
        "id",
        "hostel_id",
        ST_AsGeoJSON("boundary")::json AS "boundary",
        "is_active",
        "updated_by_user_id",
        "created_at",
        "updated_at"
      FROM "hostel_geofences"
      WHERE "hostel_id" = $1
      LIMIT 1;
      `,
      [hostelId],
    );

    const geofence = rows[0];
    if (!geofence) {
      throw new NotFoundException({
        message: 'Hostel geofence has not been configured yet',
        code: 'GEOFENCE_NOT_FOUND',
      });
    }

    return this.mapGeofenceRow(geofence, hostel);
  }

  async upsertHostelGeofence(
    hostelId: string,
    dto: UpsertHostelGeofenceDto,
    currentUser: AuthenticatedUser,
  ): Promise<HostelGeofenceResponseDto> {
    const hostel = await this.hostelRepo.findOne({ where: { id: hostelId } });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Hostel not found',
        code: 'NOT_FOUND',
      });
    }

    this.assertValidGeoJsonPolygonStructure(dto.boundary);
    const geoJsonString = JSON.stringify(dto.boundary);

    const validationRows = await this.dataSource.query<
      Array<{ is_valid: boolean; geom_type: string | null }>
    >(
      `
      SELECT
        ST_IsValid(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)) AS "is_valid",
        ST_GeometryType(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)) AS "geom_type";
      `,
      [geoJsonString],
    );

    const validation = validationRows[0];
    if (
      !validation ||
      !validation.is_valid ||
      validation.geom_type !== 'ST_Polygon'
    ) {
      throw new BadRequestException({
        message: 'Invalid GeoJSON Polygon geometry',
        code: 'INVALID_GEOFENCE_POLYGON',
      });
    }

    const isActive = dto.isActive ?? true;

    const savedRow = await this.dataSource.transaction(async (manager) => {
      const existingRows = await manager.query<GeofenceRow[]>(
        `
        SELECT
          "id",
          "hostel_id",
          ST_AsGeoJSON("boundary")::json AS "boundary",
          "is_active",
          "updated_by_user_id",
          "created_at",
          "updated_at"
        FROM "hostel_geofences"
        WHERE "hostel_id" = $1
        FOR UPDATE;
        `,
        [hostelId],
      );
      const previous = existingRows[0] ?? null;

      const upsertedRows = await manager.query<GeofenceRow[]>(
        `
        INSERT INTO "hostel_geofences" (
          "hostel_id",
          "boundary",
          "is_active",
          "updated_by_user_id"
        )
        VALUES (
          $1,
          ST_SetSRID(ST_GeomFromGeoJSON($2), 4326),
          $3,
          $4
        )
        ON CONFLICT ("hostel_id")
        DO UPDATE SET
          "boundary" = EXCLUDED."boundary",
          "is_active" = EXCLUDED."is_active",
          "updated_by_user_id" = EXCLUDED."updated_by_user_id",
          "updated_at" = now()
        RETURNING
          "id",
          "hostel_id",
          ST_AsGeoJSON("boundary")::json AS "boundary",
          "is_active",
          "updated_by_user_id",
          "created_at",
          "updated_at";
        `,
        [hostelId, geoJsonString, isActive, currentUser.sub],
      );

      const saved = upsertedRows[0];

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.HOSTEL_GEOFENCE_UPDATED,
          entityType: 'hostel_geofences',
          entityId: saved.id,
          hostelId,
          previousValues: previous
            ? {
                isActive: previous.is_active,
                boundary: previous.boundary,
              }
            : null,
          newValues: {
            isActive: saved.is_active,
            boundary: saved.boundary,
          },
          reason: dto.reason ?? null,
        },
        manager,
      );

      return saved;
    });

    return this.mapGeofenceRow(savedRow, hostel);
  }

  private async assertGeofenceReadScope(
    hostelId: string,
    currentUser: AuthenticatedUser,
  ): Promise<void> {
    if (currentUser.role === UserRole.SYSTEM_ADMIN) {
      return;
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (
        !currentUser.assignedHostelId ||
        hostelId !== currentUser.assignedHostelId
      ) {
        throw new ForbiddenException({
          message: 'You can only view the geofence of your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return;
    }

    if (currentUser.role === UserRole.STUDENT) {
      const student = await this.studentRepo.findOne({
        where: { userId: currentUser.sub },
        select: { id: true, hostelId: true },
      });

      if (!student || !student.hostelId || student.hostelId !== hostelId) {
        throw new ForbiddenException({
          message: 'You can only view the geofence of your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return;
    }

    throw new ForbiddenException({
      message: 'You do not have permission to access this resource',
      code: 'FORBIDDEN',
    });
  }

  private assertValidTimezone(timezone: string): void {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: timezone });
    } catch {
      throw new BadRequestException({
        message: 'Invalid IANA timezone identifier',
        code: 'INVALID_ATTENDANCE_WINDOW',
        details: [
          { field: 'timezone', message: 'timezone must be a valid IANA name' },
        ],
      });
    }
  }

  private assertValidGeoJsonPolygonStructure(polygon: GeoJsonPolygon): void {
    if (
      !polygon ||
      polygon.type !== 'Polygon' ||
      !Array.isArray(polygon.coordinates) ||
      polygon.coordinates.length < 1
    ) {
      throw new BadRequestException({
        message: 'Invalid GeoJSON Polygon geometry',
        code: 'INVALID_GEOFENCE_POLYGON',
      });
    }

    for (const ring of polygon.coordinates) {
      if (!Array.isArray(ring) || ring.length < 4) {
        throw new BadRequestException({
          message:
            'Each polygon linear ring must contain at least 4 [longitude, latitude] positions',
          code: 'INVALID_GEOFENCE_POLYGON',
        });
      }

      for (const coord of ring) {
        if (
          !Array.isArray(coord) ||
          coord.length < 2 ||
          typeof coord[0] !== 'number' ||
          typeof coord[1] !== 'number' ||
          !Number.isFinite(coord[0]) ||
          !Number.isFinite(coord[1]) ||
          coord[0] < -180 ||
          coord[0] > 180 ||
          coord[1] < -90 ||
          coord[1] > 90
        ) {
          throw new BadRequestException({
            message:
              'Polygon coordinates must contain valid [longitude, latitude] numbers within [-180..180, -90..90]',
            code: 'INVALID_GEOFENCE_POLYGON',
          });
        }
      }

      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        throw new BadRequestException({
          message: 'Polygon linear rings must be closed (first === last)',
          code: 'INVALID_GEOFENCE_POLYGON',
        });
      }
    }
  }

  private extractPolicy(
    raw: Record<string, unknown>,
  ): typeof DEFAULT_ATTENDANCE_POLICY {
    return {
      windowStartTime:
        typeof raw.windowStartTime === 'string'
          ? raw.windowStartTime
          : DEFAULT_ATTENDANCE_POLICY.windowStartTime,
      windowEndTime:
        typeof raw.windowEndTime === 'string'
          ? raw.windowEndTime
          : DEFAULT_ATTENDANCE_POLICY.windowEndTime,
      timezone:
        typeof raw.timezone === 'string'
          ? raw.timezone
          : DEFAULT_ATTENDANCE_POLICY.timezone,
      gpsAccuracyThresholdMeters:
        typeof raw.gpsAccuracyThresholdMeters === 'number'
          ? raw.gpsAccuracyThresholdMeters
          : DEFAULT_ATTENDANCE_POLICY.gpsAccuracyThresholdMeters,
      maxGpsAttempts:
        typeof raw.maxGpsAttempts === 'number'
          ? raw.maxGpsAttempts
          : DEFAULT_ATTENDANCE_POLICY.maxGpsAttempts,
    };
  }

  private mapSettingToConfigDto(
    setting: SystemSetting,
  ): AttendanceConfigResponseDto {
    const policy = this.extractPolicy(setting.value);
    return {
      ...policy,
      updatedAt: setting.updatedAt.toISOString(),
    };
  }

  private mapGeofenceRow(
    row: GeofenceRow,
    hostel: Hostel,
  ): HostelGeofenceResponseDto {
    return {
      id: row.id,
      hostelId: row.hostel_id,
      hostelName: hostel.name,
      hostelCode: hostel.code,
      boundary: row.boundary,
      isActive: row.is_active,
      updatedByUserId: row.updated_by_user_id ?? null,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : new Date(row.created_at).toISOString(),
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : new Date(row.updated_at).toISOString(),
    };
  }
}
