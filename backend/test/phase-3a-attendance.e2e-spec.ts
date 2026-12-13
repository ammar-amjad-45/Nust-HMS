import * as dotenv from 'dotenv';
dotenv.config();
process.env.DB_NAME = 'nust_hms_test';

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { getZonedDateAndMinutes } from '../src/attendance/utils/attendance-time.util';
import {
  AccountStatus,
  AttendanceStatus,
  AttendanceVerificationMethod,
  AuditAction,
  Gender,
  ResidencyStatus,
  StaffTitle,
  UserRole,
} from '../src/common/constants/enums';
import { InitAuthAndStudents1765584000000 } from '../src/database/migrations/1765584000000-InitAuthAndStudents';
import { AddHostelStructureAllocationsAndAudit1765670400000 } from '../src/database/migrations/1765670400000-AddHostelStructureAllocationsAndAudit';
import { AddSystemConfigGeofencesAndAttendance1765756800000 } from '../src/database/migrations/1765756800000-AddSystemConfigGeofencesAndAttendance';
import { AddLeaveRequestsAndExtensions1765843200000 } from '../src/database/migrations/1765843200000-AddLeaveRequestsAndExtensions';
import { AddMessBillingMenuAndFeedback1765929600000 } from '../src/database/migrations/1765929600000-AddMessBillingMenuAndFeedback';
import { AddMaintenanceVisitorsAndVehicles1766016000000 } from '../src/database/migrations/1766016000000-AddMaintenanceVisitorsAndVehicles';
import { AddComplaintsAnnouncementsAndNotifications1766102400000 } from '../src/database/migrations/1766102400000-AddComplaintsAnnouncementsAndNotifications';
import { AddSemesterFreezeAndClearance1766188800000 } from '../src/database/migrations/1766188800000-AddSemesterFreezeAndClearance';
import { Hostel } from '../src/hostels/entities/hostel.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 3A-2 — Nightly GPS Attendance & Manual Verification (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelHaj: Hostel;
  let studentA: Student;
  let studentB: Student;

  const zakPolygon = {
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

  const hajPolygon = {
    type: 'Polygon' as const,
    coordinates: [
      [
        [72.992, 33.6415],
        [72.994, 33.6415],
        [72.994, 33.643],
        [72.992, 33.643],
        [72.992, 33.6415],
      ],
    ],
  };

  const loginToken = async (identifier: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier, password: 'Password123!' })
      .expect(200);
    return res.body.data.accessToken as string;
  };

  const formatHm = (totalMinutes: number): string => {
    const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
    const h = String(Math.floor(wrapped / 60)).padStart(2, '0');
    const m = String(wrapped % 60).padStart(2, '0');
    return `${h}:${m}`;
  };

  beforeAll(async () => {
    if (process.env.DB_NAME !== 'nust_hms_test') {
      throw new Error('E2E tests must only run against nust_hms_test');
    }

    const migrationDataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? '5432'),
      username: process.env.DB_USERNAME ?? 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      database: 'nust_hms_test',
      migrations: [
        InitAuthAndStudents1765584000000,
        AddHostelStructureAllocationsAndAudit1765670400000,
        AddSystemConfigGeofencesAndAttendance1765756800000,
        AddLeaveRequestsAndExtensions1765843200000,
        AddMessBillingMenuAndFeedback1765929600000,
        AddMaintenanceVisitorsAndVehicles1766016000000,
        AddComplaintsAnnouncementsAndNotifications1766102400000,
        AddSemesterFreezeAndClearance1766188800000,
      ],
      synchronize: false,
    });

    await migrationDataSource.initialize();
    try {
      await migrationDataSource.runMigrations();
    } finally {
      await migrationDataSource.destroy();
    }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    dataSource = app.get(DataSource);
    const dbCheck = await dataSource.query<Array<{ db: string }>>(
      'SELECT current_database() AS db',
    );
    if (dbCheck[0]?.db !== 'nust_hms_test') {
      throw new Error(
        `Refusing to truncate database "${dbCheck[0]?.db}"; expected "nust_hms_test"`,
      );
    }

    await dataSource.query(
      'TRUNCATE TABLE "clearance_requests", "semester_freeze_requests", "notifications", "announcements", "complaints", "vehicle_registrations", "visitor_requests", "maintenance_status_history", "maintenance_requests", "mess_feedback", "mess_menus", "mess_payment_verifications", "mess_invoice_adjustments", "mess_invoices", "leave_extensions", "leave_requests", "attendance_corrections", "attendance_attempts", "attendance_records", "hostel_geofences", "audit_logs", "room_allocations", "beds", "rooms", "floors", "refresh_tokens", "students", "users", "hostels" RESTART IDENTITY CASCADE;',
    );

    const hostelRepo = dataSource.getRepository(Hostel);
    const userRepo = dataSource.getRepository(User);
    const studentRepo = dataSource.getRepository(Student);

    hostelZak = await hostelRepo.save(
      hostelRepo.create({
        name: 'Zakariya Hostel',
        code: 'ZAK',
        genderType: Gender.MALE,
        isActive: true,
      }),
    );

    hostelHaj = await hostelRepo.save(
      hostelRepo.create({
        name: 'Hajveri Hostel',
        code: 'HAJ',
        genderType: Gender.MALE,
        isActive: true,
      }),
    );

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const adminUser = await userRepo.save(
      userRepo.create({
        identifier: 'admin.hms',
        fullName: 'System Administrator',
        passwordHash,
        role: UserRole.SYSTEM_ADMIN,
        staffTitle: StaffTitle.ADMIN,
        assignedHostelId: null,
        status: AccountStatus.ACTIVE,
      }),
    );

    await userRepo.save(
      userRepo.create({
        identifier: 'mgr.zakariya',
        fullName: 'Zakariya Hostel Manager',
        passwordHash,
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hostelZak.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    await userRepo.save(
      userRepo.create({
        identifier: 'mgr.hajveri',
        fullName: 'Hajveri Hostel Manager',
        passwordHash,
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hostelHaj.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    const userA = await userRepo.save(
      userRepo.create({
        identifier: '401001',
        fullName: 'Ahmed Raza',
        passwordHash,
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: hostelZak.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    const userB = await userRepo.save(
      userRepo.create({
        identifier: '401002',
        fullName: 'Bilal Khan',
        passwordHash,
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: hostelHaj.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    const { dateStr: todayPkt } = getZonedDateAndMinutes('Asia/Karachi');

    studentA = await studentRepo.save(
      studentRepo.create({
        userId: userA.id,
        hostelId: hostelZak.id,
        cmsId: '401001',
        dateOfBirth: '2004-05-14',
        gender: Gender.MALE,
        school: 'SEECS',
        department: 'Computer Science',
        degree: 'BS Computer Science',
        semester: 6,
        phone: '+92-300-0000001',
        email: 'ahmed@example.edu.pk',
        permanentAddress: 'Lahore',
        presentAddress: 'Zakariya Hostel',
        guardianName: 'Tariq Raza',
        guardianContact: '+92-300-0000002',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.ACTIVE,
        joiningDate: todayPkt,
      }),
    );

    studentB = await studentRepo.save(
      studentRepo.create({
        userId: userB.id,
        hostelId: hostelHaj.id,
        cmsId: '401002',
        dateOfBirth: '2004-08-22',
        gender: Gender.MALE,
        school: 'SMME',
        department: 'Mechanical Engineering',
        degree: 'BE Mechanical Engineering',
        semester: 5,
        phone: '+92-300-0000003',
        email: 'bilal@example.edu.pk',
        permanentAddress: 'Rawalpindi',
        presentAddress: 'Hajveri Hostel',
        guardianName: 'Imran Khan',
        guardianContact: '+92-300-0000004',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.ACTIVE,
        joiningDate: todayPkt,
      }),
    );

    // Seed PostGIS geofences for Zakariya and Hajveri
    await dataSource.query(
      `
      INSERT INTO "hostel_geofences" ("hostel_id", "boundary", "is_active", "updated_by_user_id")
      VALUES
        ($1, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326), true, $5),
        ($3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), true, $5);
      `,
      [
        hostelZak.id,
        JSON.stringify(zakPolygon),
        hostelHaj.id,
        JSON.stringify(hajPolygon),
        adminUser.id,
      ],
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Rejects GPS attendance with 409 ATTENDANCE_WINDOW_CLOSED when window is closed and consumes 0 attempts', async () => {
    const adminToken = await loginToken('admin.hms');
    const studentAToken = await loginToken('401001');

    // Compute a 5-minute window guaranteed NOT to contain current PKT time (e.g., 12 hours ahead)
    const { minutesSinceMidnight } = getZonedDateAndMinutes('Asia/Karachi');
    const closedStart = formatHm(minutesSinceMidnight + 12 * 60);
    const closedEnd = formatHm(minutesSinceMidnight + 12 * 60 + 5);

    await request(app.getHttpServer())
      .patch('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        windowStartTime: closedStart,
        windowEndTime: closedEnd,
        timezone: 'Asia/Karachi',
        gpsAccuracyThresholdMeters: 50,
        maxGpsAttempts: 3,
      })
      .expect(200);

    const closedRes = await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ latitude: 33.6422, longitude: 72.99, accuracyMeters: 12 })
      .expect(409);
    expect(closedRes.body.error.code).toBe('ATTENDANCE_WINDOW_CLOSED');

    const todayRes = await request(app.getHttpServer())
      .get('/api/v1/attendance/me/today')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(todayRes.body.data.window.isWindowOpen).toBe(false);
    expect(todayRes.body.data.attemptsUsed).toBe(0);
    expect(todayRes.body.data.record).toBeNull();
  });

  it('2. Enforces accuracy, PostGIS outside/boundary ST_Covers, duplicate lock, and 3-attempt exhaustion', async () => {
    const adminToken = await loginToken('admin.hms');
    const studentAToken = await loginToken('401001');
    const studentBToken = await loginToken('401002');

    // Open attendance window across full day
    await request(app.getHttpServer())
      .patch('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        windowStartTime: '00:00',
        windowEndTime: '23:59',
        timezone: 'Asia/Karachi',
        gpsAccuracyThresholdMeters: 50,
        maxGpsAttempts: 3,
      })
      .expect(200);

    // Attempt 1 (Student A): poor accuracy 75m -> 409 GPS_ACCURACY_TOO_LOW
    const attempt1 = await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ latitude: 33.6422, longitude: 72.99, accuracyMeters: 75 })
      .expect(409);
    expect(attempt1.body.error.code).toBe('GPS_ACCURACY_TOO_LOW');

    let todayA = await request(app.getHttpServer())
      .get('/api/v1/attendance/me/today')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(todayA.body.data.attemptsUsed).toBe(1);
    expect(todayA.body.data.attemptsRemaining).toBe(2);
    expect(todayA.body.data.record).toBeNull();

    // Attempt 2 (Student A): coordinates inside Hajveri polygon (outside Zakariya) -> 409 GPS_OUTSIDE_GEOFENCE
    const attempt2 = await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ latitude: 33.6422, longitude: 72.993, accuracyMeters: 12 })
      .expect(409);
    expect(attempt2.body.error.code).toBe('GPS_OUTSIDE_GEOFENCE');

    todayA = await request(app.getHttpServer())
      .get('/api/v1/attendance/me/today')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(todayA.body.data.attemptsUsed).toBe(2);
    expect(todayA.body.data.attemptsRemaining).toBe(1);
    expect(todayA.body.data.record).toBeNull();

    // Attempt 3 (Student A): exact Zakariya polygon boundary edge -> 201 PRESENT_GPS (ST_Covers boundary-inclusive)
    const attempt3 = await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ latitude: 33.6415, longitude: 72.989, accuracyMeters: 10 })
      .expect(201);
    expect(attempt3.body.data.status).toBe(AttendanceStatus.PRESENT_GPS);
    expect(attempt3.body.data.verificationMethod).toBe(
      AttendanceVerificationMethod.GPS,
    );

    // Duplicate submission -> 409 ATTENDANCE_ALREADY_MARKED
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ latitude: 33.6422, longitude: 72.99, accuracyMeters: 10 })
      .expect(409);
    expect(dupRes.body.error.code).toBe('ATTENDANCE_ALREADY_MARKED');

    // Student B (Hajveri): 3 outside-polygon attempts -> 3rd returns GPS_ATTEMPTS_EXHAUSTED, never auto-marked ABSENT
    await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentBToken}`)
      .send({ latitude: 33.6422, longitude: 72.99, accuracyMeters: 12 })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentBToken}`)
      .send({ latitude: 33.6422, longitude: 72.99, accuracyMeters: 12 })
      .expect(409);

    const bThird = await request(app.getHttpServer())
      .post('/api/v1/attendance/gps')
      .set('Authorization', `Bearer ${studentBToken}`)
      .send({ latitude: 33.6422, longitude: 72.99, accuracyMeters: 12 })
      .expect(409);
    expect(bThird.body.error.code).toBe('GPS_ATTEMPTS_EXHAUSTED');

    const todayB = await request(app.getHttpServer())
      .get('/api/v1/attendance/me/today')
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(200);
    expect(todayB.body.data.attemptsUsed).toBe(3);
    expect(todayB.body.data.attemptsRemaining).toBe(0);
    expect(todayB.body.data.manualVerificationRecommended).toBe(true);
    expect(todayB.body.data.record).toBeNull();
  });

  it('3. Enforces manual verification, correction history, audit trail, student history, and hostel scoping', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const studentAToken = await loginToken('401001');

    // Admin attempting manual verification -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        studentId: studentB.id,
        reason: 'Admin should not manually verify',
      })
      .expect(403);

    // Manager Zakariya attempting manual verification for Student B (Hajveri) -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        studentId: studentB.id,
        reason: 'Cross-hostel attempt',
      })
      .expect(403);

    // Exceptions endpoint scoping
    const hajExceptions = await request(app.getHttpServer())
      .get('/api/v1/attendance/exceptions')
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(200);
    expect(hajExceptions.body.data.length).toBeGreaterThanOrEqual(3);
    expect(hajExceptions.body.data[0].studentId).toBe(studentB.id);

    await request(app.getHttpServer())
      .get(`/api/v1/attendance/exceptions?hostelId=${hostelHaj.id}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    // Manager Hajveri manually verifies Student B -> 201 PRESENT_MANUAL
    const manualRes = await request(app.getHttpServer())
      .post('/api/v1/attendance/manual')
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({
        studentId: studentB.id,
        reason: 'Phone GPS malfunction verified in office',
      })
      .expect(201);
    expect(manualRes.body.data.status).toBe(AttendanceStatus.PRESENT_MANUAL);
    expect(manualRes.body.data.verificationMethod).toBe(
      AttendanceVerificationMethod.MANUAL,
    );
    const studentBRecordId = manualRes.body.data.id as string;

    // Manager Hajveri corrects record to ABSENT -> 200 + immutable correction row
    const correctRes = await request(app.getHttpServer())
      .patch(`/api/v1/attendance/${studentBRecordId}/correct`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({
        status: AttendanceStatus.ABSENT,
        reason: 'Student did not return after check',
      })
      .expect(200);
    expect(correctRes.body.data.status).toBe(AttendanceStatus.ABSENT);
    expect(correctRes.body.data.correctionsCount).toBe(1);
    expect(correctRes.body.data.latestCorrection).toMatchObject({
      previousStatus: AttendanceStatus.PRESENT_MANUAL,
      newStatus: AttendanceStatus.ABSENT,
      reason: 'Student did not return after check',
    });

    const corrRows = await dataSource.query<Array<{ id: string }>>(
      'SELECT "id" FROM "attendance_corrections" WHERE "attendance_record_id" = $1',
      [studentBRecordId],
    );
    expect(corrRows).toHaveLength(1);

    // Audit trail contains ATTENDANCE_MANUAL_VERIFIED & ATTENDANCE_CORRECTED
    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const actions = new Set(
      (auditRes.body.data as Array<{ action: string }>).map((a) => a.action),
    );
    expect(actions.has(AuditAction.ATTENDANCE_MANUAL_VERIFIED)).toBe(true);
    expect(actions.has(AuditAction.ATTENDANCE_CORRECTED)).toBe(true);

    // Student A monthly history -> PRESENT_GPS = 1
    const histRes = await request(app.getHttpServer())
      .get('/api/v1/attendance/me/history')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(histRes.body.data.summary.totalPresentGps).toBe(1);
    expect(histRes.body.data.records).toHaveLength(1);

    // Admin sees both Zakariya and Hajveri records; Manager Zakariya sees ONLY Zakariya records
    const adminList = await request(app.getHttpServer())
      .get('/api/v1/attendance')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const adminHostels = new Set(
      (adminList.body.data as Array<{ hostelId: string }>).map(
        (r) => r.hostelId,
      ),
    );
    expect(adminHostels.has(hostelZak.id)).toBe(true);
    expect(adminHostels.has(hostelHaj.id)).toBe(true);

    const mgrZakList = await request(app.getHttpServer())
      .get('/api/v1/attendance')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);
    expect(mgrZakList.body.data).toHaveLength(1);
    expect(mgrZakList.body.data[0].hostelId).toBe(hostelZak.id);
    expect(mgrZakList.body.data[0].studentId).toBe(studentA.id);
  });
});
