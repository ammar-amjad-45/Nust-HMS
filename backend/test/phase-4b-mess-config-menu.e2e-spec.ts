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
  AuditAction,
  DayOfWeek,
  Gender,
  MealType,
  MessFeedbackCategory,
  MessFeedbackStatus,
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

describe('Phase 4B-1 — Mess Config, Menu & Meal Feedback (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelHaj: Hostel;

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
        'mess_billing_policy',
        '{"monthlyRatePkr":"20700.00","referenceDaysPerMonth":31,"maxMessOffDaysPerMonth":12,"defaultDueDayOfMonth":10,"lateFineMode":"REPLACEMENT","lateFineStages":[{"stage":1,"daysAfterDueDate":1,"percentage":5},{"stage":2,"daysAfterDueDate":10,"percentage":10},{"stage":3,"daysAfterDueDate":20,"percentage":15}],"effectiveFrom":"2026-12-01T00:00:00.000Z"}'::jsonb,
        'Monthly mess billing policy'
      )
      ON CONFLICT ("key")
      DO UPDATE SET "value" = EXCLUDED."value", "updated_at" = now();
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

    await studentRepo.save(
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
        joiningDate: '2024-09-01',
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('enforces Admin-only billing config updates with audit logging', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const stuAToken = await loginToken('401001');

    const getRes = await request(app.getHttpServer())
      .get('/api/v1/mess/config')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(getRes.body.data.monthlyRatePkr).toBe('20700.00');
    expect(getRes.body.data.maxMessOffDaysPerMonth).toBe(12);

    await request(app.getHttpServer())
      .patch('/api/v1/mess/config')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ monthlyRatePkr: '21000.00' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/mess/config')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ monthlyRatePkr: '21000.00' })
      .expect(403);

    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/mess/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ monthlyRatePkr: '21500.00', reason: 'Annual inflation update' })
      .expect(200);
    expect(patchRes.body.data.monthlyRatePkr).toBe('21500.00');

    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.MESS_BILLING_CONFIG_UPDATED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(auditRes.body.data[0].newValues.monthlyRatePkr).toBe('21500.00');
  });

  it('enforces hostel-scoped menu upsert and reads across roles', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const stuAToken = await loginToken('401001');

    // Manager Zakariya can update Zakariya menu
    const putZak = await request(app.getHttpServer())
      .put(`/api/v1/mess/menu/${hostelZak.id}/${DayOfWeek.MONDAY}/${MealType.BREAKFAST}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        startTime: '07:30',
        endTime: '09:30',
        items: ['Paratha', 'Omelette', 'Tea'],
        notes: 'Fresh tea served until 09:30',
      })
      .expect(200);
    expect(putZak.body.data.items).toEqual(['Paratha', 'Omelette', 'Tea']);

    // Manager Zakariya cannot update Hajveri menu
    await request(app.getHttpServer())
      .put(`/api/v1/mess/menu/${hostelHaj.id}/${DayOfWeek.MONDAY}/${MealType.BREAKFAST}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        startTime: '07:30',
        endTime: '09:30',
        items: ['Bread'],
      })
      .expect(403);

    // Student A cannot upsert menu -> 403
    await request(app.getHttpServer())
      .put(`/api/v1/mess/menu/${hostelZak.id}/${DayOfWeek.MONDAY}/${MealType.LUNCH}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ startTime: '13:00', endTime: '14:30', items: ['Daal'] })
      .expect(403);

    // Student A reads own hostel menu -> 200; querying Hajveri -> 403
    const stuMenu = await request(app.getHttpServer())
      .get('/api/v1/mess/menu')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuMenu.body.data.hostel.id).toBe(hostelZak.id);
    expect(stuMenu.body.data.weeklyMenu.MONDAY).toHaveLength(1);

    await request(app.getHttpServer())
      .get(`/api/v1/mess/menu?hostelId=${hostelHaj.id}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    // Admin reads Zakariya menu by query
    const adminMenu = await request(app.getHttpServer())
      .get(`/api/v1/mess/menu?hostelId=${hostelZak.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminMenu.body.data.hostel.code).toBe('ZAK');
  });

  it('supports student meal feedback submit/list and manager/admin status review with cross-hostel isolation', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const stuAToken = await loginToken('401001');

    const { dateStr: todayPkt } = getZonedDateAndMinutes('Asia/Karachi');

    const createFb = await request(app.getHttpServer())
      .post('/api/v1/mess/feedback')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        mealDate: todayPkt,
        mealType: MealType.DINNER,
        category: MessFeedbackCategory.FOOD_QUALITY,
        rating: 4,
        comment: 'Rotis were warm and well-cooked',
      })
      .expect(201);
    const feedbackId = createFb.body.data.id as string;
    expect(createFb.body.data.status).toBe(MessFeedbackStatus.SUBMITTED);

    const myFb = await request(app.getHttpServer())
      .get('/api/v1/mess/feedback/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(myFb.body.data).toHaveLength(1);
    expect(myFb.body.meta.totalItems).toBe(1);

    // Cross-hostel Manager Hajveri denied on list & status update
    await request(app.getHttpServer())
      .get(`/api/v1/mess/feedback?hostelId=${hostelZak.id}`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/mess/feedback/${feedbackId}/status`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ status: MessFeedbackStatus.REVIEWED })
      .expect(403);

    // Manager Zakariya reviews feedback
    const reviewRes = await request(app.getHttpServer())
      .patch(`/api/v1/mess/feedback/${feedbackId}/status`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        status: MessFeedbackStatus.ADDRESSED,
        staffRemarks: 'Shared appreciation with mess supervisor',
      })
      .expect(200);
    expect(reviewRes.body.data.status).toBe(MessFeedbackStatus.ADDRESSED);

    const adminAudit = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.MESS_FEEDBACK_UPDATED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminAudit.body.data.length).toBeGreaterThanOrEqual(1);
  });
});
