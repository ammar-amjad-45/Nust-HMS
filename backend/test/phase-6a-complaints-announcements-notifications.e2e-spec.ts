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
  AnnouncementPriority,
  AnnouncementScope,
  AuditAction,
  ComplaintCategory,
  ComplaintStatus,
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

describe('Phase 6A — Confidential Complaints, Announcements & Notifications (e2e)', () => {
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
        confidentialComplaintsAuthorized: true,
      }),
    );

    await userRepo.save(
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

    await userRepo.save(
      userRepo.create({
        identifier: 'mgr.hajveri',
        fullName: 'Manager Hajveri',
        passwordHash,
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hostelHaj.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    const stuUserA = await userRepo.save(
      userRepo.create({
        identifier: '401001',
        fullName: 'Ali Hamza',
        passwordHash,
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: hostelZak.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    await studentRepo.save(
      studentRepo.create({
        userId: stuUserA.id,
        hostelId: hostelZak.id,
        cmsId: '401001',
        gender: Gender.MALE,
        school: 'SEECS',
        department: 'BS Computer Science',
        degree: 'BSCS',
        semester: 5,
        phone: '+923001112233',
        email: 'ali.hamza@student.nust.edu.pk',
        permanentAddress: 'Lahore',
        presentAddress: 'NUST H-12',
        guardianName: 'Tariq Mahmood',
        guardianContact: '+923009998877',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.ACTIVE,
      }),
    );

    const stuUserB = await userRepo.save(
      userRepo.create({
        identifier: '401002',
        fullName: 'Bilal Ahmed',
        passwordHash,
        role: UserRole.STUDENT,
        staffTitle: null,
        assignedHostelId: hostelHaj.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    await studentRepo.save(
      studentRepo.create({
        userId: stuUserB.id,
        hostelId: hostelHaj.id,
        cmsId: '401002',
        gender: Gender.MALE,
        school: 'SCEE',
        department: 'BS Civil Engineering',
        degree: 'BSCE',
        semester: 3,
        phone: '+923011112233',
        email: 'bilal.ahmed@student.nust.edu.pk',
        permanentAddress: 'Multan',
        presentAddress: 'NUST H-12',
        guardianName: 'Khalid Ahmed',
        guardianContact: '+923019998877',
        guardianRelationship: 'Father',
        residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Confidential ADMIN_GRIEVANCE strictly hidden from Hostel Manager and resolved by Admin with notification', async () => {
    const stuAToken = await loginToken('401001');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    const confRes = await request(app.getHttpServer())
      .post('/api/v1/complaints')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        subject: 'Escalated Hostel Management Concern',
        description:
          'Confidential concern regarding local management conduct for Admin review.',
      })
      .expect(201);

    expect(confRes.body.data.referenceCode).toMatch(/^CM-\d{4}-0001$/);
    expect(confRes.body.data.isConfidentialAgainstManager).toBe(true);
    const confId = confRes.body.data.id as string;

    // Manager Zakariya CANNOT see confidential complaint in list or counts
    const mgrList = await request(app.getHttpServer())
      .get('/api/v1/complaints')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);
    expect(mgrList.body.data).toHaveLength(0);
    expect(mgrList.body.meta.totalItems).toBe(0);

    // Filtering confidentialOnly or ADMIN_GRIEVANCE as Manager -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .get('/api/v1/complaints?confidentialOnly=true')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/complaints?category=${ComplaintCategory.ADMIN_GRIEVANCE}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    // Direct detail or status update as Manager -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .get(`/api/v1/complaints/${confId}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/complaints/${confId}/status`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        status: ComplaintStatus.DISMISSED,
        resolutionRemarks: 'Unauthorized manager dismissal attempt',
      })
      .expect(403);

    // Admin sees confidential complaint & resolves it -> triggers Student A notification
    const adminList = await request(app.getHttpServer())
      .get('/api/v1/complaints?confidentialOnly=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminList.body.data).toHaveLength(1);
    expect(adminList.body.data[0].id).toBe(confId);

    const resolvedRes = await request(app.getHttpServer())
      .patch(`/api/v1/complaints/${confId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: ComplaintStatus.RESOLVED,
        resolutionRemarks: 'Investigated confidentially by DD Hostels.',
      })
      .expect(200);
    expect(resolvedRes.body.data.status).toBe(ComplaintStatus.RESOLVED);

    // Student A received in-app notification
    const unreadRes = await request(app.getHttpServer())
      .get('/api/v1/notifications/me/unread-count')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(unreadRes.body.data.unreadCount).toBe(1);
  });

  it('2. Routine complaint resolved by assigned Manager while cross-hostel Manager & Student B get 403', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');

    const routineRes = await request(app.getHttpServer())
      .post('/api/v1/complaints')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        category: ComplaintCategory.CLEANLINESS,
        subject: 'Corridor Water Cooler Cleaning',
        description: 'Corridor water cooler tray needs daily cleaning.',
      })
      .expect(201);
    expect(routineRes.body.data.isConfidentialAgainstManager).toBe(false);
    const routineId = routineRes.body.data.id as string;

    // Student B and Manager Hajveri get 403
    await request(app.getHttpServer())
      .get(`/api/v1/complaints/${routineId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/complaints/${routineId}`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/complaints/${routineId}/status`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({
        status: ComplaintStatus.UNDER_REVIEW,
        resolutionRemarks: 'Cross-hostel attempt',
      })
      .expect(403);

    // Manager Zakariya sees ONLY the routine complaint (not confidential CM-2026-0001) and resolves it
    const mgrList = await request(app.getHttpServer())
      .get('/api/v1/complaints')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);
    expect(mgrList.body.data).toHaveLength(1);
    expect(mgrList.body.data[0].id).toBe(routineId);

    const resolveRes = await request(app.getHttpServer())
      .patch(`/api/v1/complaints/${routineId}/status`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        status: ComplaintStatus.RESOLVED,
        resolutionRemarks: 'Sanitation supervisor cleaned and sanitized unit.',
      })
      .expect(200);
    expect(resolveRes.body.data.status).toBe(ComplaintStatus.RESOLVED);
  });

  it('3. Enforces Announcements scope permissions & student hostel filtering', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    // Manager Zakariya blocked from UNIVERSITY_WIDE or Hajveri announcements
    await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        title: 'Unauthorized Campus Notice',
        body: 'Managers cannot publish university-wide notices.',
        scope: AnnouncementScope.UNIVERSITY_WIDE,
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        title: 'Unauthorized Hajveri Notice',
        body: 'Managers cannot publish for another hostel.',
        scope: AnnouncementScope.HOSTEL_SPECIFIC,
        hostelId: hostelHaj.id,
      })
      .expect(403);

    // Admin publishes UNIVERSITY_WIDE announcement
    await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Winter Break Hostel Guidelines',
        body: 'All hostels remain open for registered winter students.',
        scope: AnnouncementScope.UNIVERSITY_WIDE,
        priority: AnnouncementPriority.IMPORTANT,
      })
      .expect(201);

    // Manager Zakariya publishes Zakariya-specific announcement
    const zakAnnRes = await request(app.getHttpServer())
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        title: 'Zakariya Hot Water Schedule',
        body: 'Geysers active 06:00-09:00 and 18:00-23:00.',
        scope: AnnouncementScope.HOSTEL_SPECIFIC,
      })
      .expect(201);
    const zakAnnId = zakAnnRes.body.data.id as string;

    // Student A (Zakariya) sees both notices; Student B (Hajveri) sees ONLY UNIVERSITY_WIDE
    const stuAList = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuAList.body.data).toHaveLength(2);

    const stuBList = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(200);
    expect(stuBList.body.data).toHaveLength(1);
    expect(stuBList.body.data[0].scope).toBe(AnnouncementScope.UNIVERSITY_WIDE);

    // Archive Zakariya notice -> no longer visible to Student A
    await request(app.getHttpServer())
      .patch(`/api/v1/announcements/${zakAnnId}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ isActive: false })
      .expect(200);

    const stuAAfterArchive = await request(app.getHttpServer())
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(stuAAfterArchive.body.data).toHaveLength(1);

    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.ANNOUNCEMENT_ARCHIVED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('4. Notifications unread-count, single read, read-all & cross-student 403 isolation', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');

    // From tests 1 and 2, Student A has 2 unread complaint notifications
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/notifications/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);

    expect(listRes.body.data.unreadCount).toBe(2);
    expect(listRes.body.data.notifications).toHaveLength(2);
    const notif1Id = listRes.body.data.notifications[0].id as string;

    // Student B cannot mark Student A's notification read -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notif1Id}/read`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    // Student A marks single notification read
    const readOne = await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notif1Id}/read`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(readOne.body.data.isRead).toBe(true);

    const unreadAfterOne = await request(app.getHttpServer())
      .get('/api/v1/notifications/me/unread-count')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(unreadAfterOne.body.data.unreadCount).toBe(1);

    // Mark all read
    const readAll = await request(app.getHttpServer())
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(readAll.body.data.updatedCount).toBe(1);

    const unreadAfterAll = await request(app.getHttpServer())
      .get('/api/v1/notifications/me/unread-count')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(unreadAfterAll.body.data.unreadCount).toBe(0);
  });
});
