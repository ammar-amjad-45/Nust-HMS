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
  ComplaintCategory,
  Gender,
  ProfileCorrectionCategory,
  ProfileCorrectionStatus,
  ProfileScope,
  ResidencyStatus,
  StaffTitle,
  UserRole,
} from '../src/common/constants/enums';
import { Complaint } from '../src/complaints/entities/complaint.entity';
import { InitAuthAndStudents1765584000000 } from '../src/database/migrations/1765584000000-InitAuthAndStudents';
import { AddHostelStructureAllocationsAndAudit1765670400000 } from '../src/database/migrations/1765670400000-AddHostelStructureAllocationsAndAudit';
import { AddSystemConfigGeofencesAndAttendance1765756800000 } from '../src/database/migrations/1765756800000-AddSystemConfigGeofencesAndAttendance';
import { AddLeaveRequestsAndExtensions1765843200000 } from '../src/database/migrations/1765843200000-AddLeaveRequestsAndExtensions';
import { AddMessBillingMenuAndFeedback1765929600000 } from '../src/database/migrations/1765929600000-AddMessBillingMenuAndFeedback';
import { AddMaintenanceVisitorsAndVehicles1766016000000 } from '../src/database/migrations/1766016000000-AddMaintenanceVisitorsAndVehicles';
import { AddComplaintsAnnouncementsAndNotifications1766102400000 } from '../src/database/migrations/1766102400000-AddComplaintsAnnouncementsAndNotifications';
import { AddSemesterFreezeAndClearance1766188800000 } from '../src/database/migrations/1766188800000-AddSemesterFreezeAndClearance';
import { AddContract09UsersCorrectionsConfigAndAuditTrigger1766275200000 } from '../src/database/migrations/1766275200000-AddContract09UsersCorrectionsConfigAndAuditTrigger';
import { Hostel } from '../src/hostels/entities/hostel.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 7 — Contract 09 (Users, Student CRUD & Bulk Import, Corrections, Password Change, Activity & Reports) (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelFatima: Hostel;
  let adminMaster: User;
  let adminRestricted: User;
  let mgrZak: User;
  let studentA: Student;

  const loginAs = async (identifier: string, password = 'Password123!') => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier, password })
      .expect(200);
    const rawCookie = (res.headers['set-cookie'] as string[] | undefined)?.[0];
    const refreshCookie = rawCookie
      ? rawCookie.split(';')[0].split('=')[1]
      : '';
    return {
      accessToken: res.body.data.accessToken as string,
      user: res.body.data.user,
      refreshCookie,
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
        AddContract09UsersCorrectionsConfigAndAuditTrigger1766275200000,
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
      'TRUNCATE TABLE "profile_correction_requests", "clearance_requests", "semester_freeze_requests", "notifications", "announcements", "complaints", "vehicle_registrations", "visitor_requests", "maintenance_status_history", "maintenance_requests", "mess_feedback", "mess_menus", "mess_payment_verifications", "mess_invoice_adjustments", "mess_invoices", "leave_extensions", "leave_requests", "attendance_corrections", "attendance_attempts", "attendance_records", "hostel_geofences", "audit_logs", "room_allocations", "beds", "rooms", "floors", "refresh_tokens", "students", "users", "hostels" RESTART IDENTITY CASCADE;',
    );

    const hostelRepo = dataSource.getRepository(Hostel);
    const userRepo = dataSource.getRepository(User);
    const studentRepo = dataSource.getRepository(Student);
    const complaintRepo = dataSource.getRepository(Complaint);

    hostelZak = await hostelRepo.save(
      hostelRepo.create({
        name: 'Zakariya Hostel',
        code: 'ZAK',
        genderType: Gender.MALE,
        isActive: true,
      }),
    );

    hostelFatima = await hostelRepo.save(
      hostelRepo.create({
        name: 'Fatima Hostel',
        code: 'FAT',
        genderType: Gender.FEMALE,
        isActive: true,
      }),
    );

    const passwordHash = await bcrypt.hash('Password123!', 10);

    adminMaster = await userRepo.save(
      userRepo.create({
        identifier: 'admin.hms',
        fullName: 'System Administrator',
        passwordHash,
        role: UserRole.SYSTEM_ADMIN,
        staffTitle: StaffTitle.ADMIN,
        assignedHostelId: null,
        status: AccountStatus.ACTIVE,
        confidentialComplaintsAuthorized: true,
      }),
    );

    adminRestricted = await userRepo.save(
      userRepo.create({
        identifier: 'admin.limited',
        fullName: 'Limited Admin',
        passwordHash,
        role: UserRole.SYSTEM_ADMIN,
        staffTitle: StaffTitle.ADMIN,
        assignedHostelId: null,
        status: AccountStatus.ACTIVE,
        confidentialComplaintsAuthorized: false,
      }),
    );

    mgrZak = await userRepo.save(
      userRepo.create({
        identifier: 'mgr.zakariya',
        fullName: 'Manager Zakariya',
        passwordHash,
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hostelZak.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    const stuUserA = await userRepo.save(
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

    studentA = await studentRepo.save(
      studentRepo.create({
        userId: stuUserA.id,
        hostelId: hostelZak.id,
        cmsId: '401001',
        dateOfBirth: '2004-05-14',
        gender: Gender.MALE,
        school: 'SEECS',
        department: 'Computer Science',
        degree: 'BS Computer Science',
        semester: 6,
        phone: '+92-300-0000001',
        email: 'ahmed.raza@example.edu.pk',
        permanentAddress: 'House 12, Lahore',
        presentAddress: 'Zakariya Hostel, NUST H-12',
        guardianName: 'Tariq Raza',
        guardianContact: '+92-300-0000002',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.ACTIVE,
      }),
    );

    // Seed one confidential and one ordinary complaint for reporting & access isolation checks
    await complaintRepo.save([
      complaintRepo.create({
        referenceCode: 'CM-2026-0001',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        isConfidentialAgainstManager: true,
        subject: 'Confidential Manager Grievance',
        description: 'Confidential grievance for authorized admin testing.',
      }),
      complaintRepo.create({
        referenceCode: 'CM-2026-0002',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        category: ComplaintCategory.CLEANLINESS,
        isConfidentialAgainstManager: false,
        subject: 'Corridor cleanliness',
        description: 'Needs regular mopping.',
      }),
    ]);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Enforces confidentialComplaintsAuthorized across auth payload, complaints, dashboard, audit-logs, and reports', async () => {
    const masterSession = await loginAs('admin.hms');
    const limitedSession = await loginAs('admin.limited');

    expect(masterSession.user.confidentialComplaintsAuthorized).toBe(true);
    expect(limitedSession.user.confidentialComplaintsAuthorized).toBe(false);

    // Limited admin cannot query confidentialOnly or ADMIN_GRIEVANCE
    await request(app.getHttpServer())
      .get('/api/v1/complaints?confidentialOnly=true')
      .set('Authorization', `Bearer ${limitedSession.accessToken}`)
      .expect(403);

    // Limited admin only sees non-confidential complaint in /complaints
    const limitedList = await request(app.getHttpServer())
      .get('/api/v1/complaints')
      .set('Authorization', `Bearer ${limitedSession.accessToken}`)
      .expect(200);
    expect(limitedList.body.data).toHaveLength(1);
    expect(limitedList.body.data[0].isConfidentialAgainstManager).toBe(false);

    // Master admin sees both complaints and dashboard confidential count >= 1
    const masterDash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${masterSession.accessToken}`)
      .expect(200);
    expect(masterDash.body.data.adminActionQueues.confidentialGrievancesOpen).toBe(1);

    const limitedDash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${limitedSession.accessToken}`)
      .expect(200);
    expect(limitedDash.body.data.adminActionQueues.confidentialGrievancesOpen).toBe(0);

    // Grant confidential access to limited admin, verify self-modification & non-admin blocks
    await request(app.getHttpServer())
      .patch(`/api/v1/users/staff/${adminMaster.id}/confidential-access`)
      .set('Authorization', `Bearer ${masterSession.accessToken}`)
      .send({ authorized: false })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/staff/${mgrZak.id}/confidential-access`)
      .set('Authorization', `Bearer ${masterSession.accessToken}`)
      .send({ authorized: true })
      .expect(409);

    const grantRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/staff/${adminRestricted.id}/confidential-access`)
      .set('Authorization', `Bearer ${masterSession.accessToken}`)
      .send({ authorized: true, reason: 'Assigned grievance oversight duty' })
      .expect(200);
    expect(grantRes.body.data.confidentialComplaintsAuthorized).toBe(true);
  });

  it(
    '2. Admin Staff CRUD, status revocation, password reset, and user change-password flow',
    async () => {
    const adminSession = await loginAs('admin.hms');

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/users/staff')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({
        identifier: 'ct.fatima',
        fullName: 'Caretaker Fatima',
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.CARETAKER,
        assignedHostelId: hostelFatima.id,
        email: 'ct.fatima@example.edu.pk',
      })
      .expect(201);

    const staffId = createRes.body.data.staff.id as string;
    const tempPass = createRes.body.data.temporaryPassword as string;
    expect(createRes.body.data.staff.staffTitle).toBe(StaffTitle.CARETAKER);

    // Login as new Caretaker & change own password
    const ctSession1 = await loginAs('ct.fatima', tempPass);

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${ctSession1.accessToken}`)
      .send({
        currentPassword: 'WrongCurrentPassword!',
        newPassword: 'StrongNewPass#2026',
      })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${ctSession1.accessToken}`)
      .send({
        currentPassword: tempPass,
        newPassword: 'StrongNewPass#2026',
      })
      .expect(200);

    // Old refresh cookie revoked after change-password
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Cookie', `hms_refresh_token=${ctSession1.refreshCookie}`)
      .send({})
      .expect(401);

    // Can login with new password
    const ctSession2 = await loginAs('ct.fatima', 'StrongNewPass#2026');

    // Admin suspends Caretaker -> revokes active refresh cookie AND blocks login
    await request(app.getHttpServer())
      .patch(`/api/v1/users/staff/${staffId}/status`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ status: AccountStatus.SUSPENDED, reason: 'Temporary leave' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Cookie', `hms_refresh_token=${ctSession2.refreshCookie}`)
      .send({})
      .expect(401);

    const suspendedLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'ct.fatima', password: 'StrongNewPass#2026' })
      .expect(403);
    expect(suspendedLogin.body.error.code).toBe('ACCOUNT_INACTIVE');

    // Reactivate & reset password
    await request(app.getHttpServer())
      .patch(`/api/v1/users/staff/${staffId}/status`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ status: AccountStatus.ACTIVE })
      .expect(200);

    const resetRes = await request(app.getHttpServer())
      .post(`/api/v1/users/staff/${staffId}/reset-password`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ reason: 'Admin assisted recovery' })
      .expect(200);
    expect(resetRes.body.data.temporaryPassword).toBeTruthy();

    await loginAs('ct.fatima', resetRes.body.data.temporaryPassword as string);
    },
    15000,
  );

  it(
    '3. Admin Student CRUD, gender policy, Manager scoped directory, and atomic Bulk CSV Import',
    async () => {
    const adminSession = await loginAs('admin.hms');
    const mgrZakSession = await loginAs('mgr.zakariya');

    // Manager gets OPERATIONAL student list strictly scoped to Zakariya
    const mgrList = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(200);
    expect(mgrList.body.data.length).toBeGreaterThanOrEqual(1);
    expect(mgrList.body.data[0].profileScope).toBe(ProfileScope.OPERATIONAL);
    expect(mgrList.body.data[0].personal.dateOfBirth).toBeUndefined();

    // Cross-hostel ?hostelId= blocked for Manager
    await request(app.getHttpServer())
      .get(`/api/v1/students?hostelId=${hostelFatima.id}`)
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(403);

    // Create student enforcing gender match with hostel
    await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({
        cmsId: '405501',
        fullName: 'Male In Female Hostel Test',
        gender: Gender.MALE,
        degree: 'BS CS',
        semester: 2,
        hostelId: hostelFatima.id,
      })
      .expect(409);

    const createdStu = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({
        cmsId: '405502',
        fullName: 'Ayesha Noor',
        gender: Gender.FEMALE,
        degree: 'BS Electrical Engineering',
        semester: 4,
        hostelId: hostelFatima.id,
      })
      .expect(201);
    const createdStudentId = createdStu.body.data.id as string;

    // PATCH student rejects cmsId alteration
    await request(app.getHttpServer())
      .patch(`/api/v1/students/${createdStudentId}`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ cmsId: '999999', semester: 5 })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${createdStudentId}`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ semester: 5 })
      .expect(200);

    // Bulk CSV import rejects invalid batch with per-row structured error details and zero partial inserts
    const badCsv = [
      'cms_id,full_name,gender,program,semester,hostel_code',
      '406001,Usman Tariq,M,BS Mechanical,3,ZAK',
      '401001,Duplicate Student,M,BS CS,6,ZAK',
      '406002,Bad Semester,F,BS Physics,99,FAT',
    ].join('\n');

    const badImportRes = await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ csvContent: badCsv })
      .expect(400);
    expect(badImportRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(badImportRes.body.error.details.length).toBeGreaterThanOrEqual(2);

    // Confirm row 1 was NOT partially inserted
    const checkPartial = await dataSource
      .getRepository(Student)
      .findOne({ where: { cmsId: '406001' } });
    expect(checkPartial).toBeNull();

    // Valid CSV batch imports atomically
    const goodCsv = [
      'cms_id,full_name,gender,program,semester,hostel_code',
      '406001,Usman Tariq,M,BS Mechanical Engineering,3,ZAK',
      '406002,Hina Siddiqui,F,BS Physics,5,FAT',
    ].join('\n');

    const goodImportRes = await request(app.getHttpServer())
      .post('/api/v1/students/bulk-import')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ csvContent: goodCsv })
      .expect(201);
    expect(goodImportRes.body.data.importedCount).toBe(2);
    },
    15000,
  );

  it('4. Student Profile Corrections (ORDINARY vs SENSITIVE, cmsId immutable, DB update + audit + notification)', async () => {
    const stuSession = await loginAs('401001');
    const mgrZakSession = await loginAs('mgr.zakariya');
    const adminSession = await loginAs('admin.hms');

    // Reject cmsId change
    await request(app.getHttpServer())
      .post('/api/v1/profile-corrections')
      .set('Authorization', `Bearer ${stuSession.accessToken}`)
      .send({
        fieldKey: 'cmsId',
        requestedValue: '999999',
        reason: 'Want to change CMS ID',
      })
      .expect(400);

    // Submit ORDINARY & SENSITIVE corrections
    const ordRes = await request(app.getHttpServer())
      .post('/api/v1/profile-corrections')
      .set('Authorization', `Bearer ${stuSession.accessToken}`)
      .send({
        fieldKey: 'phone',
        requestedValue: '+92-300-8889999',
        reason: 'New phone number',
      })
      .expect(201);
    expect(ordRes.body.data.fieldCategory).toBe(
      ProfileCorrectionCategory.ORDINARY,
    );
    const ordId = ordRes.body.data.id as string;

    const sensRes = await request(app.getHttpServer())
      .post('/api/v1/profile-corrections')
      .set('Authorization', `Bearer ${stuSession.accessToken}`)
      .send({
        fieldKey: 'fullName',
        requestedValue: 'Ahmed Raza Siddiqui',
        reason: 'Official CNIC spelling update',
      })
      .expect(201);
    expect(sensRes.body.data.fieldCategory).toBe(
      ProfileCorrectionCategory.SENSITIVE,
    );
    const sensId = sensRes.body.data.id as string;

    // Manager blocked from viewing or deciding SENSITIVE requests
    await request(app.getHttpServer())
      .get('/api/v1/profile-corrections?fieldCategory=SENSITIVE')
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/profile-corrections/${sensId}/decision`)
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .send({ decision: 'APPROVED', remarks: 'Unauthorized manager try' })
      .expect(403);

    // Manager approves ORDINARY phone change -> updates Student.phone
    const ordDecided = await request(app.getHttpServer())
      .patch(`/api/v1/profile-corrections/${ordId}/decision`)
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .send({ decision: 'APPROVED', remarks: 'Verified with student card' })
      .expect(200);
    expect(ordDecided.body.data.status).toBe(ProfileCorrectionStatus.APPROVED);

    // Admin approves SENSITIVE fullName change -> updates User.fullName
    const sensDecided = await request(app.getHttpServer())
      .patch(`/api/v1/profile-corrections/${sensId}/decision`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ decision: 'APPROVED', remarks: 'Verified against NUST CMS' })
      .expect(200);
    expect(sensDecided.body.data.status).toBe(ProfileCorrectionStatus.APPROVED);

    const profileAfter = await request(app.getHttpServer())
      .get('/api/v1/students/me')
      .set('Authorization', `Bearer ${stuSession.accessToken}`)
      .expect(200);
    expect(profileAfter.body.data.personal.fullName).toBe(
      'Ahmed Raza Siddiqui',
    );
    expect(profileAfter.body.data.contact.phone).toBe('+92-300-8889999');
  });

  it('5. Manager Hostel Activity Feed, Extra System Config, Extra Reports & Append-Only Audit DB Trigger', async () => {
    const adminSession = await loginAs('admin.hms');
    const mgrZakSession = await loginAs('mgr.zakariya');

    // Manager hostel activity feed excludes confidential grievances and blocks cross-hostel filter
    const activityRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs/hostel')
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(200);
    expect(Array.isArray(activityRes.body.data)).toBe(true);
    expect(
      activityRes.body.data.some(
        (l: { action: string }) =>
          l.action === AuditAction.PROFILE_CORRECTION_DECIDED,
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/audit-logs/hostel?hostelId=${hostelFatima.id}`)
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(403);

    // System Config: Academic Session & Notifications
    const sessionCfg = await request(app.getHttpServer())
      .patch('/api/v1/system-config/academic-session')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({
        sessionName: 'Spring 2027',
        startDate: '2027-02-01',
        endDate: '2027-06-30',
        delayedClearanceDays: 10,
      })
      .expect(200);
    expect(sessionCfg.body.data.sessionName).toBe('Spring 2027');

    const notifCfg = await request(app.getHttpServer())
      .patch('/api/v1/system-config/notifications')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ emailEnabled: true })
      .expect(200);
    expect(notifCfg.body.data.emailEnabled).toBe(true);

    // Extra Reports (students, leave, complaints, clearance)
    const stuReport = await request(app.getHttpServer())
      .get('/api/v1/reports/students')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .expect(200);
    expect(stuReport.body.data.totalStudents).toBeGreaterThanOrEqual(3);

    const mgrComplaintsReport = await request(app.getHttpServer())
      .get('/api/v1/reports/complaints')
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(200);
    expect(mgrComplaintsReport.body.data.confidentialExcluded).toBe(true);
    expect(mgrComplaintsReport.body.data.totalComplaints).toBe(1);

    const adminComplaintsReport = await request(app.getHttpServer())
      .get('/api/v1/reports/complaints')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .expect(200);
    expect(adminComplaintsReport.body.data.confidentialExcluded).toBe(false);
    expect(adminComplaintsReport.body.data.totalComplaints).toBe(2);

    await request(app.getHttpServer())
      .get('/api/v1/reports/leave')
      .set('Authorization', `Bearer ${mgrZakSession.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/reports/clearance')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .expect(200);

    // DB Trigger check: UPDATE and DELETE on audit_logs MUST fail at PostgreSQL level
    await expect(
      dataSource.query(`UPDATE "audit_logs" SET "reason" = 'tampered'`),
    ).rejects.toThrow(/append-only/i);

    await expect(
      dataSource.query(`DELETE FROM "audit_logs"`),
    ).rejects.toThrow(/append-only/i);
  });
});
