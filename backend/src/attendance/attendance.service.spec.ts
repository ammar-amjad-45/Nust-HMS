import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AttendanceAttemptOutcome,
  AttendanceStatus,
  AttendanceVerificationMethod,
  AuditAction,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { SystemConfigService } from '../system-config/system-config.service';
import { AttendanceService } from './attendance.service';
import { AttendanceAttempt } from './entities/attendance-attempt.entity';
import { AttendanceCorrection } from './entities/attendance-correction.entity';
import { AttendanceRecord } from './entities/attendance-record.entity';

describe('AttendanceService', () => {
  let service: AttendanceService;
  let recordRepo: {
    findOne: jest.Mock;
    findOneOrFail: jest.Mock;
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let attemptRepo: {
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let correctionRepo: {
    count: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let studentRepo: { findOne: jest.Mock };
  let systemConfigService: { getAttendanceConfig: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    query: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
    query: jest.Mock;
  };
  let auditService: { record: jest.Mock };

  const studentActor: AuthenticatedUser = {
    sub: 'user-stu-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'stu-1',
  };

  const managerActor: AuthenticatedUser = {
    sub: 'user-mgr-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  const openConfig = {
    windowStartTime: '00:00',
    windowEndTime: '23:59',
    timezone: 'Asia/Karachi',
    gpsAccuracyThresholdMeters: 50,
    maxGpsAttempts: 3,
    updatedAt: '2026-12-13T10:00:00.000Z',
  };

  const makeHydratedRecord = (
    overrides: Partial<AttendanceRecord> = {},
  ): AttendanceRecord =>
    ({
      id: 'rec-1',
      studentId: 'stu-1',
      student: {
        id: 'stu-1',
        cmsId: '401001',
        user: { fullName: 'Ahmed Raza' },
      },
      hostelId: 'hostel-zak',
      hostel: { id: 'hostel-zak', name: 'Zakariya Hostel', code: 'ZAK' },
      attendanceDate: '2026-12-13',
      status: AttendanceStatus.PRESENT_GPS,
      verificationMethod: AttendanceVerificationMethod.GPS,
      submittedAt: new Date('2026-12-13T18:00:00.000Z'),
      latitude: 33.642,
      longitude: 72.99,
      accuracyMeters: 15,
      verifiedByUser: null,
      manualReason: null,
      createdAt: new Date('2026-12-13T18:00:00.000Z'),
      updatedAt: new Date('2026-12-13T18:00:00.000Z'),
      ...overrides,
    }) as AttendanceRecord;

  beforeEach(() => {
    recordRepo = {
      findOne: jest.fn(),
      findOneOrFail: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    attemptRepo = {
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    correctionRepo = {
      count: jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockResolvedValue(null),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      }),
    };
    studentRepo = { findOne: jest.fn() };
    systemConfigService = {
      getAttendanceConfig: jest.fn().mockResolvedValue(openConfig),
    };
    managerMock = {
      findOne: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({ id: data.id ?? 'saved-id', ...data }),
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

    service = new AttendanceService(
      recordRepo as any,
      attemptRepo as any,
      correctionRepo as any,
      studentRepo as any,
      systemConfigService as unknown as SystemConfigService,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  describe('submitGps', () => {
    it('commits FAILED_ACCURACY attempt and throws GPS_ACCURACY_TOO_LOW (or GPS_ATTEMPTS_EXHAUSTED on 3rd)', async () => {
      studentRepo.findOne.mockResolvedValue({
        id: 'stu-1',
        hostelId: 'hostel-zak',
      });
      dataSource.query.mockResolvedValue([{ id: 'geo-1' }]);
      managerMock.findOne
        .mockResolvedValueOnce({ id: 'stu-1', hostelId: 'hostel-zak' }) // locked student
        .mockResolvedValueOnce(null); // no existing record
      managerMock.count.mockResolvedValueOnce(0); // 0 prior attempts

      await expect(
        service.submitGps(
          { latitude: 33.642, longitude: 72.99, accuracyMeters: 75 },
          studentActor,
        ),
      ).rejects.toMatchObject({ response: { code: 'GPS_ACCURACY_TOO_LOW' } });

      expect(managerMock.save).toHaveBeenCalledWith(
        AttendanceAttempt,
        expect.objectContaining({
          attemptNumber: 1,
          outcome: AttendanceAttemptOutcome.FAILED_ACCURACY,
        }),
      );

      // 3rd failed attempt -> GPS_ATTEMPTS_EXHAUSTED
      managerMock.findOne
        .mockResolvedValueOnce({ id: 'stu-1', hostelId: 'hostel-zak' })
        .mockResolvedValueOnce(null);
      managerMock.count.mockResolvedValueOnce(2);

      await expect(
        service.submitGps(
          { latitude: 33.642, longitude: 72.99, accuracyMeters: 75 },
          studentActor,
        ),
      ).rejects.toMatchObject({
        response: { code: 'GPS_ATTEMPTS_EXHAUSTED' },
      });
    });

    it('commits FAILED_OUTSIDE_GEOFENCE when ST_Covers returns false', async () => {
      studentRepo.findOne.mockResolvedValue({
        id: 'stu-1',
        hostelId: 'hostel-zak',
      });
      dataSource.query.mockResolvedValue([{ id: 'geo-1' }]);
      managerMock.findOne
        .mockResolvedValueOnce({ id: 'stu-1', hostelId: 'hostel-zak' })
        .mockResolvedValueOnce(null);
      managerMock.count.mockResolvedValueOnce(1);
      managerMock.query.mockResolvedValueOnce([{ is_inside: false }]);

      await expect(
        service.submitGps(
          { latitude: 33.642, longitude: 72.993, accuracyMeters: 12 },
          studentActor,
        ),
      ).rejects.toMatchObject({ response: { code: 'GPS_OUTSIDE_GEOFENCE' } });

      expect(managerMock.query).toHaveBeenCalledWith(
        expect.stringContaining('ST_Covers'),
        [72.993, 33.642, 'hostel-zak'],
      );
      expect(managerMock.save).toHaveBeenCalledWith(
        AttendanceAttempt,
        expect.objectContaining({
          attemptNumber: 2,
          outcome: AttendanceAttemptOutcome.FAILED_OUTSIDE_GEOFENCE,
        }),
      );
    });

    it('marks PRESENT_GPS when ST_Covers returns true', async () => {
      studentRepo.findOne.mockResolvedValue({
        id: 'stu-1',
        hostelId: 'hostel-zak',
      });
      dataSource.query.mockResolvedValue([{ id: 'geo-1' }]);
      managerMock.findOne
        .mockResolvedValueOnce({ id: 'stu-1', hostelId: 'hostel-zak' })
        .mockResolvedValueOnce(null);
      managerMock.count.mockResolvedValueOnce(0);
      managerMock.query.mockResolvedValueOnce([{ is_inside: true }]);
      recordRepo.findOneOrFail.mockResolvedValue(makeHydratedRecord());

      const res = await service.submitGps(
        { latitude: 33.642, longitude: 72.99, accuracyMeters: 12 },
        studentActor,
      );

      expect(res.status).toBe(AttendanceStatus.PRESENT_GPS);
      expect(res.verificationMethod).toBe(AttendanceVerificationMethod.GPS);
      expect(managerMock.save).toHaveBeenCalledWith(
        AttendanceRecord,
        expect.objectContaining({ status: AttendanceStatus.PRESENT_GPS }),
      );
    });
  });

  describe('manualVerify & correctAttendance', () => {
    it('rejects future date on manualVerify', async () => {
      await expect(
        service.manualVerify(
          {
            studentId: 'stu-1',
            attendanceDate: '2099-01-01',
            reason: 'Future date test',
          },
          managerActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('denies cross-hostel manualVerify and records ATTENDANCE_MANUAL_VERIFIED on success', async () => {
      managerMock.findOne.mockResolvedValueOnce({
        id: 'stu-other',
        hostelId: 'hostel-haj',
      });
      await expect(
        service.manualVerify(
          { studentId: 'stu-other', reason: 'Verified in office' },
          managerActor,
        ),
      ).rejects.toThrow(ForbiddenException);

      managerMock.findOne
        .mockResolvedValueOnce({ id: 'stu-1', hostelId: 'hostel-zak' })
        .mockResolvedValueOnce(null);
      recordRepo.findOneOrFail.mockResolvedValue(
        makeHydratedRecord({
          status: AttendanceStatus.PRESENT_MANUAL,
          verificationMethod: AttendanceVerificationMethod.MANUAL,
          manualReason: 'Verified in office',
        }),
      );

      const res = await service.manualVerify(
        { studentId: 'stu-1', reason: 'Verified in office' },
        managerActor,
      );
      expect(res.status).toBe(AttendanceStatus.PRESENT_MANUAL);
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.ATTENDANCE_MANUAL_VERIFIED,
        }),
        managerMock,
      );
    });

    it('appends AttendanceCorrection and writes ATTENDANCE_CORRECTED audit log', async () => {
      managerMock.findOne.mockResolvedValueOnce(null);
      await expect(
        service.correctAttendance(
          'missing-id',
          { status: AttendanceStatus.ABSENT, reason: 'No show' },
          managerActor,
        ),
      ).rejects.toThrow(NotFoundException);

      managerMock.findOne.mockResolvedValueOnce({
        id: 'rec-1',
        hostelId: 'hostel-zak',
        status: AttendanceStatus.PRESENT_MANUAL,
        verificationMethod: AttendanceVerificationMethod.MANUAL,
        manualReason: 'Initial',
      });
      correctionRepo.findOne.mockResolvedValue({
        id: 'corr-1',
        previousStatus: AttendanceStatus.PRESENT_MANUAL,
        newStatus: AttendanceStatus.ABSENT,
        reason: 'Did not return after check',
        createdAt: new Date('2026-12-13T18:30:00.000Z'),
        correctedByUser: { fullName: 'Zakariya Hostel Manager' },
      });
      correctionRepo.count.mockResolvedValue(1);
      recordRepo.findOneOrFail.mockResolvedValue(
        makeHydratedRecord({
          status: AttendanceStatus.ABSENT,
          verificationMethod: AttendanceVerificationMethod.MANUAL,
          manualReason: 'Did not return after check',
        }),
      );

      const corrected = await service.correctAttendance(
        'rec-1',
        { status: AttendanceStatus.ABSENT, reason: 'Did not return after check' },
        managerActor,
      );

      expect(corrected.status).toBe(AttendanceStatus.ABSENT);
      expect(corrected.correctionsCount).toBe(1);
      expect(corrected.latestCorrection?.newStatus).toBe(
        AttendanceStatus.ABSENT,
      );
      expect(managerMock.save).toHaveBeenCalledWith(
        AttendanceCorrection,
        expect.objectContaining({
          previousStatus: AttendanceStatus.PRESENT_MANUAL,
          newStatus: AttendanceStatus.ABSENT,
        }),
      );
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.ATTENDANCE_CORRECTED }),
        managerMock,
      );
    });

    it('prevents HOSTEL_MANAGER from querying another hostel via findAll', async () => {
      await expect(
        service.findAll({ hostelId: 'hostel-haj' }, managerActor),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects duplicate manual attendance with ATTENDANCE_ALREADY_MARKED', async () => {
      managerMock.findOne
        .mockResolvedValueOnce({ id: 'stu-1', hostelId: 'hostel-zak' })
        .mockResolvedValueOnce({ id: 'existing-rec' });

      await expect(
        service.manualVerify(
          { studentId: 'stu-1', reason: 'Duplicate check' },
          managerActor,
        ),
      ).rejects.toMatchObject({
        response: { code: 'ATTENDANCE_ALREADY_MARKED' },
      });
    });
  });
});
