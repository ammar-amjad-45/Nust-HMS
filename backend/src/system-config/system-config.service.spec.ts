import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { SystemSetting } from './entities/system-setting.entity';
import { SystemConfigService } from './system-config.service';

describe('SystemConfigService', () => {
  let service: SystemConfigService;
  let settingRepo: { findOne: jest.Mock };
  let hostelRepo: { findOne: jest.Mock };
  let studentRepo: { findOne: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    query: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
    query: jest.Mock;
  };
  let auditService: { record: jest.Mock };

  const adminActor: AuthenticatedUser = {
    sub: 'admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
    studentId: null,
  };

  const studentActor: AuthenticatedUser = {
    sub: 'stu-user-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'stu-1',
  };

  const validPolygon = {
    type: 'Polygon' as const,
    coordinates: [
      [
        [72.989, 33.6415],
        [72.991, 33.6415],
        [72.991, 33.643],
        [72.989, 33.643],
        [72.989, 33.6415],
      ],
    ],
  };

  beforeEach(() => {
    settingRepo = { findOne: jest.fn() };
    hostelRepo = { findOne: jest.fn() };
    studentRepo = { findOne: jest.fn() };
    managerMock = {
      findOne: jest.fn(),
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({
          id: data.id ?? 'setting-1',
          updatedAt: new Date('2026-12-13T14:00:00.000Z'),
          ...data,
        }),
      ),
      query: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
      query: jest.fn(),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new SystemConfigService(
      settingRepo as any,
      hostelRepo as any,
      studentRepo as any,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('returns default attendance config when no setting row exists yet', async () => {
    settingRepo.findOne.mockResolvedValue(null);
    const config = await service.getAttendanceConfig();
    expect(config).toMatchObject({
      windowStartTime: '22:30',
      windowEndTime: '23:30',
      timezone: 'Asia/Karachi',
      gpsAccuracyThresholdMeters: 50,
      maxGpsAttempts: 3,
    });
  });

  it('rejects invalid timezone or identical window start/end times', async () => {
    await expect(
      service.updateAttendanceConfig(
        { timezone: 'Not/A_Timezone' },
        adminActor,
      ),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_ATTENDANCE_WINDOW' },
    });

    managerMock.findOne.mockResolvedValue({
      id: 'setting-1',
      value: {
        windowStartTime: '22:30',
        windowEndTime: '23:30',
        timezone: 'Asia/Karachi',
        gpsAccuracyThresholdMeters: 50,
        maxGpsAttempts: 3,
      },
    });

    await expect(
      service.updateAttendanceConfig(
        { windowStartTime: '23:30', windowEndTime: '23:30' },
        adminActor,
      ),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_ATTENDANCE_WINDOW' },
    });
  });

  it('updates attendance config and writes SYSTEM_CONFIG_UPDATED audit log', async () => {
    managerMock.findOne.mockResolvedValue({
      id: 'setting-1',
      value: {
        windowStartTime: '22:30',
        windowEndTime: '23:30',
        timezone: 'Asia/Karachi',
        gpsAccuracyThresholdMeters: 50,
        maxGpsAttempts: 3,
      },
    });

    const updated = await service.updateAttendanceConfig(
      { gpsAccuracyThresholdMeters: 45, reason: 'Tighten threshold' },
      adminActor,
    );

    expect(updated.gpsAccuracyThresholdMeters).toBe(45);
    expect(managerMock.save).toHaveBeenCalledWith(
      SystemSetting,
      expect.anything(),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.SYSTEM_CONFIG_UPDATED,
        previousValues: expect.objectContaining({
          gpsAccuracyThresholdMeters: 50,
        }),
        newValues: expect.objectContaining({
          gpsAccuracyThresholdMeters: 45,
        }),
        reason: 'Tighten threshold',
      }),
      managerMock,
    );
  });

  it('verifies student hostel ownership against students table for getHostelGeofence', async () => {
    studentRepo.findOne.mockResolvedValue({
      id: 'stu-1',
      hostelId: 'hostel-haj',
    });

    await expect(
      service.getHostelGeofence('hostel-zak', studentActor),
    ).rejects.toThrow(ForbiddenException);

    studentRepo.findOne.mockResolvedValue({
      id: 'stu-1',
      hostelId: 'hostel-zak',
    });
    hostelRepo.findOne.mockResolvedValue({
      id: 'hostel-zak',
      name: 'Zakariya Hostel',
      code: 'ZAK',
    });
    dataSource.query.mockResolvedValue([]);

    await expect(
      service.getHostelGeofence('hostel-zak', studentActor),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects unclosed or invalid GeoJSON polygons before/during PostGIS check', async () => {
    hostelRepo.findOne.mockResolvedValue({
      id: 'hostel-zak',
      name: 'Zakariya Hostel',
      code: 'ZAK',
    });

    await expect(
      service.upsertHostelGeofence(
        'hostel-zak',
        {
          boundary: {
            type: 'Polygon',
            coordinates: [
              [
                [72.989, 33.6415],
                [72.991, 33.6415],
                [72.991, 33.643],
                [72.989, 33.643],
              ],
            ],
          },
        },
        adminActor,
      ),
    ).rejects.toThrow(BadRequestException);

    dataSource.query.mockResolvedValueOnce([
      { is_valid: false, geom_type: 'ST_Polygon' },
    ]);

    await expect(
      service.upsertHostelGeofence(
        'hostel-zak',
        { boundary: validPolygon },
        adminActor,
      ),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_GEOFENCE_POLYGON' },
    });
  });

  it('upserts valid geofence and writes HOSTEL_GEOFENCE_UPDATED audit log', async () => {
    hostelRepo.findOne.mockResolvedValue({
      id: 'hostel-zak',
      name: 'Zakariya Hostel',
      code: 'ZAK',
    });
    dataSource.query.mockResolvedValueOnce([
      { is_valid: true, geom_type: 'ST_Polygon' },
    ]);
    managerMock.query
      .mockResolvedValueOnce([]) // no previous
      .mockResolvedValueOnce([
        {
          id: 'geo-1',
          hostel_id: 'hostel-zak',
          boundary: validPolygon,
          is_active: true,
          updated_by_user_id: adminActor.sub,
          created_at: new Date('2026-12-13T14:00:00.000Z'),
          updated_at: new Date('2026-12-13T14:00:00.000Z'),
        },
      ]);

    const res = await service.upsertHostelGeofence(
      'hostel-zak',
      { boundary: validPolygon, reason: 'Initial polygon' },
      adminActor,
    );

    expect(res.hostelCode).toBe('ZAK');
    expect(res.boundary).toEqual(validPolygon);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.HOSTEL_GEOFENCE_UPDATED,
        hostelId: 'hostel-zak',
        previousValues: null,
      }),
      managerMock,
    );
  });
});
