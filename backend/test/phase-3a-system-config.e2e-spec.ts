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
import {
  AccountStatus,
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

describe('Phase 3A-1 — System Config & PostGIS Geofences (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelHaj: Hostel;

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

    await dataSource.query(`
      INSERT INTO "system_settings" ("key", "value", "description")
      VALUES (
        'attendance_policy',
        '{"windowStartTime":"22:30","windowEndTime":"23:30","timezone":"Asia/Karachi","gpsAccuracyThresholdMeters":50,"maxGpsAttempts":3}'::jsonb,
        'Nightly GPS attendance policy'
      )
      ON CONFLICT ("key")
      DO UPDATE SET
        "value" = EXCLUDED."value",
        "updated_by_user_id" = NULL,
        "updated_at" = now();
    `);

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

    await userRepo.save(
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

    const stuUser = await userRepo.save(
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

    await studentRepo.save(
      studentRepo.create({
        userId: stuUser.id,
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
        joiningDate: '2024-09-01',
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('allows all authenticated roles to read attendance config and restricts PATCH to SYSTEM_ADMIN with audit logging', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrToken = await loginToken('mgr.zakariya');
    const stuToken = await loginToken('401001');

    const stuRead = await request(app.getHttpServer())
      .get('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${stuToken}`)
      .expect(200);
    expect(stuRead.body.data).toMatchObject({
      windowStartTime: '22:30',
      windowEndTime: '23:30',
      timezone: 'Asia/Karachi',
      gpsAccuracyThresholdMeters: 50,
      maxGpsAttempts: 3,
    });

    await request(app.getHttpServer())
      .patch('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ gpsAccuracyThresholdMeters: 40 })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${stuToken}`)
      .send({ gpsAccuracyThresholdMeters: 40 })
      .expect(403);

    const invalidWin = await request(app.getHttpServer())
      .patch('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ windowStartTime: '22:30', windowEndTime: '22:30' })
      .expect(400);
    expect(invalidWin.body.error.code).toBe('INVALID_ATTENDANCE_WINDOW');

    const updateRes = await request(app.getHttpServer())
      .patch('/api/v1/system-config/attendance')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ gpsAccuracyThresholdMeters: 45, reason: 'Tighten accuracy' })
      .expect(200);
    expect(updateRes.body.data.gpsAccuracyThresholdMeters).toBe(45);

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?action=SYSTEM_CONFIG_UPDATED')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(auditRes.body.data[0].newValues.gpsAccuracyThresholdMeters).toBe(45);
  });

  it('enforces geofence RBAC, rejects self-intersecting polygons via PostGIS, and verifies ST_Covers containment', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrToken = await loginToken('mgr.zakariya');
    const stuToken = await loginToken('401001');

    // Manager & Student cannot PUT geofence
    await request(app.getHttpServer())
      .put(`/api/v1/hostels/${hostelZak.id}/geofence`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ boundary: zakPolygon })
      .expect(403);

    await request(app.getHttpServer())
      .put(`/api/v1/hostels/${hostelZak.id}/geofence`)
      .set('Authorization', `Bearer ${stuToken}`)
      .send({ boundary: zakPolygon })
      .expect(403);

    // Self-intersecting bowtie polygon -> 400 INVALID_GEOFENCE_POLYGON
    const bowtieRes = await request(app.getHttpServer())
      .put(`/api/v1/hostels/${hostelZak.id}/geofence`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        boundary: {
          type: 'Polygon',
          coordinates: [
            [
              [72.989, 33.6415],
              [72.991, 33.643],
              [72.989, 33.643],
              [72.991, 33.6415],
              [72.989, 33.6415],
            ],
          ],
        },
      })
      .expect(400);
    expect(bowtieRes.body.error.code).toBe('INVALID_GEOFENCE_POLYGON');

    // Valid Zakariya & Hajveri polygon upserts -> 200
    const putZak = await request(app.getHttpServer())
      .put(`/api/v1/hostels/${hostelZak.id}/geofence`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ boundary: zakPolygon, reason: 'Initial Zakariya perimeter' })
      .expect(200);
    expect(putZak.body.data.hostelCode).toBe('ZAK');
    expect(putZak.body.data.boundary).toEqual(zakPolygon);

    await request(app.getHttpServer())
      .put(`/api/v1/hostels/${hostelHaj.id}/geofence`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ boundary: hajPolygon, reason: 'Initial Hajveri perimeter' })
      .expect(200);

    // Student A & Manager Zakariya can read Zakariya geofence, denied on Hajveri
    const stuZak = await request(app.getHttpServer())
      .get(`/api/v1/hostels/${hostelZak.id}/geofence`)
      .set('Authorization', `Bearer ${stuToken}`)
      .expect(200);
    expect(stuZak.body.data.boundary).toEqual(zakPolygon);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${hostelZak.id}/geofence`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${hostelHaj.id}/geofence`)
      .set('Authorization', `Bearer ${stuToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${hostelHaj.id}/geofence`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(403);

    // Audit log recorded HOSTEL_GEOFENCE_UPDATED
    const auditGeo = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.HOSTEL_GEOFENCE_UPDATED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditGeo.body.data.length).toBeGreaterThanOrEqual(2);

    // PostGIS ST_Covers boundary-inclusive sanity check
    const coversCheck = await dataSource.query<
      Array<{ inside: boolean; on_edge: boolean; outside: boolean }>
    >(
      `
      SELECT
        ST_Covers("boundary", ST_SetSRID(ST_MakePoint(72.9900, 33.6422), 4326)) AS "inside",
        ST_Covers("boundary", ST_SetSRID(ST_MakePoint(72.9890, 33.6415), 4326)) AS "on_edge",
        ST_Covers("boundary", ST_SetSRID(ST_MakePoint(72.9850, 33.6400), 4326)) AS "outside"
      FROM "hostel_geofences"
      WHERE "hostel_id" = $1;
      `,
      [hostelZak.id],
    );
    expect(coversCheck[0]).toEqual({
      inside: true,
      on_edge: true,
      outside: false,
    });
  });
});
