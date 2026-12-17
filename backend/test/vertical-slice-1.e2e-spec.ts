import * as dotenv from 'dotenv';
dotenv.config();
process.env.DB_NAME = 'nust_hms_test';

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import {
  AccountStatus,
  Gender,
  PortalRoute,
  ProfileScope,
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

interface SeededFixtures {
  hostelZak: Hostel;
  hostelHaj: Hostel;
  studentA: Student;
  studentB: Student;
}

function extractRefreshCookieValue(
  setCookieHeader: string | string[] | undefined,
): string | undefined {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];

  for (const cookie of cookies) {
    const match = cookie.match(/hms_refresh_token=([^;]+)/);
    if (match) {
      return match[1];
    }
  }
  return undefined;
}

function findRefreshCookieHeader(
  setCookieHeader: string | string[] | undefined,
): string | undefined {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  return cookies.find((c) => c.startsWith('hms_refresh_token='));
}

describe('Vertical Slice #1 — Auth & Student Profile (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let fixtures: SeededFixtures;

  const loginAs = async (identifier: string, password = 'Password123!') => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier, password })
      .expect(200);
    return {
      accessToken: res.body.data.accessToken as string,
      refreshCookie: extractRefreshCookieValue(res.headers['set-cookie'])!,
      body: res.body,
      headers: res.headers,
    };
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

    const dbNameRows = await dataSource.query<Array<{ db: string }>>(
      'SELECT current_database() AS db',
    );
    const activeDb = dbNameRows[0]?.db;
    if (activeDb !== 'nust_hms_test') {
      throw new Error(
        `Refusing to truncate/seed database "${activeDb}"; expected "nust_hms_test"`,
      );
    }

    await dataSource.query(
      'TRUNCATE TABLE "clearance_requests", "semester_freeze_requests", "notifications", "announcements", "complaints", "vehicle_registrations", "visitor_requests", "maintenance_status_history", "maintenance_requests", "mess_feedback", "mess_menus", "mess_payment_verifications", "mess_invoice_adjustments", "mess_invoices", "leave_extensions", "leave_requests", "attendance_corrections", "attendance_attempts", "attendance_records", "hostel_geofences", "audit_logs", "room_allocations", "beds", "rooms", "floors", "refresh_tokens", "students", "users", "hostels" RESTART IDENTITY CASCADE;',
    );

    const hostelRepo = dataSource.getRepository(Hostel);
    const userRepo = dataSource.getRepository(User);
    const studentRepo = dataSource.getRepository(Student);

    const hostelZak = await hostelRepo.save(
      hostelRepo.create({
        name: 'Zakariya Hostel',
        code: 'ZAK',
        genderType: Gender.MALE,
        isActive: true,
      }),
    );

    const hostelHaj = await hostelRepo.save(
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

    const studentAUser = await userRepo.save(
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

    const studentBUser = await userRepo.save(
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

    const studentA = await studentRepo.save(
      studentRepo.create({
        userId: studentAUser.id,
        hostelId: hostelZak.id,
        cmsId: '401001',
        photoUrl: null,
        dateOfBirth: '2004-05-14',
        gender: Gender.MALE,
        school: 'SEECS',
        department: 'Computer Science',
        degree: 'BS Computer Science',
        semester: 6,
        phone: '+92-300-0000001',
        email: 'ahmed.raza.synthetic@example.edu.pk',
        permanentAddress: 'House 12, Synthetic Street 4, Lahore',
        presentAddress: 'Zakariya Hostel, NUST H-12, Islamabad',
        guardianName: 'Tariq Raza',
        guardianContact: '+92-300-0000002',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.ACTIVE,
        joiningDate: '2024-09-01',
      }),
    );

    const studentB = await studentRepo.save(
      studentRepo.create({
        userId: studentBUser.id,
        hostelId: hostelHaj.id,
        cmsId: '401002',
        photoUrl: null,
        dateOfBirth: '2004-08-22',
        gender: Gender.MALE,
        school: 'SMME',
        department: 'Mechanical Engineering',
        degree: 'BE Mechanical Engineering',
        semester: 5,
        phone: '+92-300-0000003',
        email: 'bilal.khan.synthetic@example.edu.pk',
        permanentAddress: 'House 25, Synthetic Avenue, Rawalpindi',
        presentAddress: 'Hajveri Hostel, NUST H-12, Islamabad',
        guardianName: 'Imran Khan',
        guardianContact: '+92-300-0000004',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
        joiningDate: '2025-09-01',
      }),
    );

    fixtures = { hostelZak, hostelHaj, studentA, studentB };
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Auth Flow (login, refresh rotation & reuse detection, logout)', () => {
    it('returns 400 VALIDATION_ERROR on invalid login payload', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: '   ', password: '', unexpectedField: true })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(res.body.error.details)).toBe(true);
    });

    it('returns 401 INVALID_CREDENTIALS on wrong password', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: '401001', password: 'WrongPassword!' })
        .expect(401);

      expect(res.body).toEqual({
        success: false,
        message: 'Invalid username/CMS ID or password',
        error: {
          code: 'INVALID_CREDENTIALS',
          details: [],
        },
      });
    });

    it('logs in, sets HttpOnly cookie, enforces CSRF header, rotates token, detects reuse, and logs out', async () => {
      const loginRes = await loginAs('401001');

      expect(loginRes.body).toEqual({
        success: true,
        message: 'Login successful',
        data: {
          accessToken: expect.any(String),
          tokenType: 'Bearer',
          expiresInSeconds: 900,
          user: {
            id: fixtures.studentA.userId,
            identifier: '401001',
            fullName: 'Ahmed Raza',
            role: UserRole.STUDENT,
            portal: PortalRoute.STUDENT,
            staffTitle: null,
            assignedHostelId: fixtures.hostelZak.id,
            studentId: fixtures.studentA.id,
            confidentialComplaintsAuthorized: false,
          },
        },
      });
      expect(JSON.stringify(loginRes.body)).not.toContain('passwordHash');

      const loginCookieHeader = findRefreshCookieHeader(
        loginRes.headers['set-cookie'],
      );
      expect(loginCookieHeader).toBeDefined();
      expect(loginCookieHeader).toContain('HttpOnly');
      expect(loginCookieHeader).toContain('SameSite=Lax');
      expect(loginCookieHeader).toContain('Path=/api/v1/auth');

      const initialCookie = loginRes.refreshCookie;

      // Missing CSRF header -> 403 CSRF_HEADER_MISSING
      const csrfFailRes = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `hms_refresh_token=${initialCookie}`)
        .send({})
        .expect(403);
      expect(csrfFailRes.body.error.code).toBe('CSRF_HEADER_MISSING');

      // Valid refresh -> 200 and rotated cookie
      const refreshRes = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Cookie', `hms_refresh_token=${initialCookie}`)
        .send({})
        .expect(200);

      expect(refreshRes.body.success).toBe(true);
      expect(refreshRes.body.message).toBe('Session refreshed successfully');
      expect(refreshRes.body.data.accessToken).toEqual(expect.any(String));

      const rotatedCookie = extractRefreshCookieValue(
        refreshRes.headers['set-cookie'],
      );
      expect(rotatedCookie).toBeDefined();
      expect(rotatedCookie).not.toBe(initialCookie);

      // Reuse detection: presenting old cookie -> 401 REFRESH_TOKEN_REUSED
      const reuseRes = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Cookie', `hms_refresh_token=${initialCookie}`)
        .send({})
        .expect(401);
      expect(reuseRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // Entire family revoked: rotated cookie must now also fail with REFRESH_TOKEN_REUSED
      const familyRevokedRes = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Cookie', `hms_refresh_token=${rotatedCookie}`)
        .send({})
        .expect(401);
      expect(familyRevokedRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

      // Logout flow: fresh login -> logout revokes token & clears cookie
      const secondLogin = await loginAs('401001');
      const logoutRes = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Cookie', `hms_refresh_token=${secondLogin.refreshCookie}`)
        .send({})
        .expect(200);

      expect(logoutRes.body).toEqual({
        success: true,
        message: 'Logged out successfully',
        data: null,
      });

      const clearedCookieHeader = findRefreshCookieHeader(
        logoutRes.headers['set-cookie'],
      );
      expect(clearedCookieHeader).toBeDefined();
      expect(clearedCookieHeader).toContain('hms_refresh_token=;');

      const postLogoutRefresh = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Cookie', `hms_refresh_token=${secondLogin.refreshCookie}`)
        .send({})
        .expect(401);
      expect(postLogoutRefresh.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    });
  });

  describe('Student Profile Endpoints & Authorization Matrix', () => {
    it('rejects unauthenticated access to /students/me and /students/:id with 401 UNAUTHORIZED', async () => {
      const meRes = await request(app.getHttpServer())
        .get('/api/v1/students/me')
        .expect(401);
      expect(meRes.body.error.code).toBe('UNAUTHORIZED');

      const byIdRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentA.id}`)
        .expect(401);
      expect(byIdRes.body.error.code).toBe('UNAUTHORIZED');
    });

    it('GET /api/v1/students/me allows STUDENT and denies HOSTEL_MANAGER and SYSTEM_ADMIN', async () => {
      const studentALogin = await loginAs('401001');
      const mgrZakLogin = await loginAs('mgr.zakariya');
      const adminLogin = await loginAs('admin.hms');

      const meRes = await request(app.getHttpServer())
        .get('/api/v1/students/me')
        .set('Authorization', `Bearer ${studentALogin.accessToken}`)
        .expect(200);

      expect(meRes.body).toEqual({
        success: true,
        message: 'Student profile retrieved successfully',
        data: {
          profileScope: ProfileScope.FULL,
          id: fixtures.studentA.id,
          userId: fixtures.studentA.userId,
          residencyStatus: ResidencyStatus.ACTIVE,
          personal: {
            fullName: 'Ahmed Raza',
            cmsId: '401001',
            photoUrl: null,
            dateOfBirth: '2004-05-14',
            gender: Gender.MALE,
          },
          academic: {
            school: 'SEECS',
            department: 'Computer Science',
            degree: 'BS Computer Science',
            semester: 6,
          },
          contact: {
            phone: '+92-300-0000001',
            email: 'ahmed.raza.synthetic@example.edu.pk',
            permanentAddress: 'House 12, Synthetic Street 4, Lahore',
            presentAddress: 'Zakariya Hostel, NUST H-12, Islamabad',
          },
          guardian: {
            name: 'Tariq Raza',
            contactNumber: '+92-300-0000002',
            relationship: 'Father',
          },
          hostel: {
            hostelId: fixtures.hostelZak.id,
            hostelName: 'Zakariya Hostel',
            hostelCode: 'ZAK',
            joiningDate: '2024-09-01',
            roomAllocation: null,
          },
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        },
      });
      expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');

      const mgrMeRes = await request(app.getHttpServer())
        .get('/api/v1/students/me')
        .set('Authorization', `Bearer ${mgrZakLogin.accessToken}`)
        .expect(403);
      expect(mgrMeRes.body.error.code).toBe('FORBIDDEN');

      const adminMeRes = await request(app.getHttpServer())
        .get('/api/v1/students/me')
        .set('Authorization', `Bearer ${adminLogin.accessToken}`)
        .expect(403);
      expect(adminMeRes.body.error.code).toBe('FORBIDDEN');
    });

    it('GET /api/v1/students/:id enforces UUID validation, student self-only, hostel manager scoping, and admin access', async () => {
      const studentALogin = await loginAs('401001');
      const mgrZakLogin = await loginAs('mgr.zakariya');
      const adminLogin = await loginAs('admin.hms');

      // Malformed UUID -> 400 VALIDATION_ERROR
      const badUuidRes = await request(app.getHttpServer())
        .get('/api/v1/students/not-a-valid-uuid')
        .set('Authorization', `Bearer ${adminLogin.accessToken}`)
        .expect(400);
      expect(badUuidRes.body.error.code).toBe('VALIDATION_ERROR');

      // Student A accessing own :id -> 200 OK (FULL scope)
      const selfRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentA.id}`)
        .set('Authorization', `Bearer ${studentALogin.accessToken}`)
        .expect(200);
      expect(selfRes.body.data.id).toBe(fixtures.studentA.id);
      expect(selfRes.body.data.profileScope).toBe(ProfileScope.FULL);
      expect(selfRes.body.data.personal.dateOfBirth).toBe('2004-05-14');
      expect(selfRes.body.data.contact.permanentAddress).toBe(
        'House 12, Synthetic Street 4, Lahore',
      );
      expect(selfRes.body.data.contact.presentAddress).toBe(
        'Zakariya Hostel, NUST H-12, Islamabad',
      );

      // Student A accessing Student B's :id -> 403 FORBIDDEN
      const otherStudentRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentB.id}`)
        .set('Authorization', `Bearer ${studentALogin.accessToken}`)
        .expect(403);
      expect(otherStudentRes.body.error.code).toBe('FORBIDDEN');

      // Student A accessing random valid UUID -> 403 FORBIDDEN (no existence leak)
      const randomUuidRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${randomUUID()}`)
        .set('Authorization', `Bearer ${studentALogin.accessToken}`)
        .expect(403);
      expect(randomUuidRes.body.error.code).toBe('FORBIDDEN');

      // Manager Zakariya accessing Student A (Zakariya) -> 200 OK (OPERATIONAL scope)
      const mgrOwnHostelRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentA.id}`)
        .set('Authorization', `Bearer ${mgrZakLogin.accessToken}`)
        .expect(200);
      expect(mgrOwnHostelRes.body.data.id).toBe(fixtures.studentA.id);
      expect(mgrOwnHostelRes.body.data.profileScope).toBe(
        ProfileScope.OPERATIONAL,
      );
      expect(mgrOwnHostelRes.body.data.personal).toEqual({
        fullName: 'Ahmed Raza',
        cmsId: '401001',
        photoUrl: null,
        gender: Gender.MALE,
      });
      expect(mgrOwnHostelRes.body.data.contact).toEqual({
        phone: '+92-300-0000001',
        email: 'ahmed.raza.synthetic@example.edu.pk',
      });
      expect(mgrOwnHostelRes.body.data.academic).toBeDefined();
      expect(mgrOwnHostelRes.body.data.guardian).toEqual({
        name: 'Tariq Raza',
        contactNumber: '+92-300-0000002',
        relationship: 'Father',
      });

      // Manager Zakariya accessing Student B (Hajveri) -> 403 FORBIDDEN
      const mgrOtherHostelRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentB.id}`)
        .set('Authorization', `Bearer ${mgrZakLogin.accessToken}`)
        .expect(403);
      expect(mgrOtherHostelRes.body.error.code).toBe('FORBIDDEN');

      // System Admin accessing Student A and Student B -> 200 OK (FULL scope)
      const adminStudentARes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentA.id}`)
        .set('Authorization', `Bearer ${adminLogin.accessToken}`)
        .expect(200);
      expect(adminStudentARes.body.data.id).toBe(fixtures.studentA.id);
      expect(adminStudentARes.body.data.profileScope).toBe(ProfileScope.FULL);
      expect(adminStudentARes.body.data.personal.dateOfBirth).toBe(
        '2004-05-14',
      );
      expect(adminStudentARes.body.data.contact.permanentAddress).toBe(
        'House 12, Synthetic Street 4, Lahore',
      );
      expect(adminStudentARes.body.data.contact.presentAddress).toBe(
        'Zakariya Hostel, NUST H-12, Islamabad',
      );

      const adminStudentBRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${fixtures.studentB.id}`)
        .set('Authorization', `Bearer ${adminLogin.accessToken}`)
        .expect(200);
      expect(adminStudentBRes.body.data.id).toBe(fixtures.studentB.id);

      // System Admin accessing non-existent valid UUID -> 404 STUDENT_PROFILE_NOT_FOUND
      const missingRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${randomUUID()}`)
        .set('Authorization', `Bearer ${adminLogin.accessToken}`)
        .expect(404);
      expect(missingRes.body.error.code).toBe('STUDENT_PROFILE_NOT_FOUND');
    });
  });
});
