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
import { Announcement } from '../src/announcements/entities/announcement.entity';
import { getZonedDateAndMinutes } from '../src/attendance/utils/attendance-time.util';
import {
  AccountStatus,
  AnnouncementPriority,
  AnnouncementScope,
  BedStatus,
  ComplaintCategory,
  ComplaintStatus,
  Gender,
  InvoiceStatus,
  LateFineMode,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  NotificationType,
  ResidencyStatus,
  RoomStatus,
  RoomType,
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
import { Hostel } from '../src/hostels/entities/hostel.entity';
import { MaintenanceRequest } from '../src/maintenance/entities/maintenance-request.entity';
import { MessInvoice } from '../src/mess/entities/mess-invoice.entity';
import { Notification } from '../src/notifications/entities/notification.entity';
import { Bed } from '../src/rooms/entities/bed.entity';
import { Floor } from '../src/rooms/entities/floor.entity';
import { RoomAllocation } from '../src/rooms/entities/room-allocation.entity';
import { Room } from '../src/rooms/entities/room.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 6B-2 — Role Dashboards & Operational Reports (e2e)', () => {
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
    const floorRepo = dataSource.getRepository(Floor);
    const roomRepo = dataSource.getRepository(Room);
    const bedRepo = dataSource.getRepository(Bed);
    const allocRepo = dataSource.getRepository(RoomAllocation);
    const complaintRepo = dataSource.getRepository(Complaint);
    const maintRepo = dataSource.getRepository(MaintenanceRequest);
    const invoiceRepo = dataSource.getRepository(MessInvoice);
    const annRepo = dataSource.getRepository(Announcement);
    const notifRepo = dataSource.getRepository(Notification);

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

    const studentA = await studentRepo.save(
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

    const floorZak = await floorRepo.save(
      floorRepo.create({
        hostelId: hostelZak.id,
        floorNumber: 1,
        label: 'First Floor',
      }),
    );
    const roomZak101 = await roomRepo.save(
      roomRepo.create({
        hostelId: hostelZak.id,
        floorId: floorZak.id,
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      }),
    );
    const bedZakA = await bedRepo.save(
      bedRepo.create({
        hostelId: hostelZak.id,
        roomId: roomZak101.id,
        bedLabel: 'A',
        status: BedStatus.OCCUPIED,
      }),
    );
    await bedRepo.save(
      bedRepo.create({
        hostelId: hostelZak.id,
        roomId: roomZak101.id,
        bedLabel: 'B',
        status: BedStatus.AVAILABLE,
      }),
    );
    await allocRepo.save(
      allocRepo.create({
        studentId: studentA.id,
        hostelId: hostelZak.id,
        floorId: floorZak.id,
        roomId: roomZak101.id,
        bedId: bedZakA.id,
        allocatedByUserId: adminUser.id,
        allocatedAt: new Date('2026-11-01T00:00:00Z'),
        isActive: true,
      }),
    );

    // Seed 1 routine complaint + 1 confidential grievance in Zakariya
    await complaintRepo.save(
      complaintRepo.create({
        referenceCode: 'CM-2026-0001',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        category: ComplaintCategory.CLEANLINESS,
        isConfidentialAgainstManager: false,
        subject: 'Routine Cleanliness Issue',
        description: 'Corridor cleaning needed.',
        status: ComplaintStatus.SUBMITTED,
      }),
    );
    await complaintRepo.save(
      complaintRepo.create({
        referenceCode: 'CM-2026-0002',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        isConfidentialAgainstManager: true,
        subject: 'Confidential Admin Grievance',
        description: 'Only visible to System Admin.',
        status: ComplaintStatus.SUBMITTED,
      }),
    );

    await maintRepo.save(
      maintRepo.create({
        referenceCode: 'MT-2026-0001',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        roomId: roomZak101.id,
        category: MaintenanceCategory.ELECTRICAL,
        priority: MaintenancePriority.MEDIUM,
        locationDescription: 'Room 101 Fan',
        description: 'Fan speed regulator issue',
        status: MaintenanceStatus.PENDING,
      }),
    );

    await invoiceRepo.save(
      invoiceRepo.create({
        challanNumber: 'CH-202612-0001',
        oneBillReference: '10012026120001',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        billingMonth: '2026-12',
        issueDate: '2026-12-01',
        dueDate: '2099-12-25',
        daysInMonth: 31,
        monthlyRateSnapshot: '20700.00',
        dailyRateSnapshot: '667.74',
        eligibleMessOffDays: 0,
        messOffDeduction: '0.00',
        refundableSecurity: '0.00',
        baseMessAmount: '20700.00',
        adjustmentsTotal: '0.00',
        lateFineScheduleSnapshot: {
          mode: LateFineMode.REPLACEMENT,
          stages: [],
        },
        lateFineApplied: '0.00',
        totalPayable: '20700.00',
        status: InvoiceStatus.UNPAID,
        roomNumberSnapshot: '101',
        generatedByUserId: adminUser.id,
      }),
    );

    await annRepo.save(
      annRepo.create({
        title: 'Welcome to NUST HMS',
        body: 'Welcome notice for all students.',
        scope: AnnouncementScope.UNIVERSITY_WIDE,
        hostelId: null,
        priority: AnnouncementPriority.NORMAL,
        isActive: true,
        publishedAt: new Date(),
        publishedByUserId: adminUser.id,
      }),
    );

    await notifRepo.save(
      notifRepo.create({
        userId: stuUserA.id,
        type: NotificationType.SYSTEM,
        title: 'Welcome Notification',
        message: 'Welcome to NUST HMS Portal',
        isRead: false,
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Enforces strict role isolation on /dashboard/* endpoints', async () => {
    const stuAToken = await loginToken('401001');
    const mgrToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    await request(app.getHttpServer())
      .get('/api/v1/dashboard/student')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/manager')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/dashboard/manager')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/student')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/student')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/dashboard/manager')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);
  });

  it('2. Excludes confidential ADMIN_GRIEVANCE complaints from Manager dashboard and surfaces them on Admin dashboard', async () => {
    const mgrToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    const mgrRes = await request(app.getHttpServer())
      .get('/api/v1/dashboard/manager')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);

    expect(mgrRes.body.data.pendingQueues.routineComplaintsOpen).toBe(1);
    expect(mgrRes.body.data.occupancy.occupancyRatePercentage).toBe(50);

    const adminRes = await request(app.getHttpServer())
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(adminRes.body.data.adminActionQueues.confidentialGrievancesOpen).toBe(
      1,
    );
    expect(adminRes.body.data.messBilling.totalOutstandingPkr).toBe('20700.00');
  });

  it('3. Populates unified student dashboard requests and enforces report scoping', async () => {
    const stuAToken = await loginToken('401001');
    const mgrToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    const stuDash = await request(app.getHttpServer())
      .get('/api/v1/dashboard/student')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);

    expect(stuDash.body.data.profile.currentRoom.roomNumber).toBe('101');
    expect(stuDash.body.data.unreadNotificationsCount).toBe(1);
    expect(stuDash.body.data.messBilling.totalOutstandingPkr).toBe('20700.00');
    expect(stuDash.body.data.myRequests.pendingCounts.maintenance).toBe(1);
    expect(stuDash.body.data.myRequests.pendingCounts.complaints).toBe(2);
    expect(stuDash.body.data.myRequests.recentRequests.length).toBeGreaterThanOrEqual(
      3,
    );

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;

    // Student blocked from all /reports/* endpoints
    await request(app.getHttpServer())
      .get('/api/v1/reports/occupancy')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/reports/maintenance')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    // Manager blocked from querying Hajveri reports
    await request(app.getHttpServer())
      .get(`/api/v1/reports/occupancy?hostelId=${hostelHaj.id}`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(403);

    // Manager & Admin receive valid scoped / university-wide reports
    const mgrOcc = await request(app.getHttpServer())
      .get('/api/v1/reports/occupancy')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(mgrOcc.body.data.hostels).toHaveLength(1);
    expect(mgrOcc.body.data.hostels[0].hostelId).toBe(hostelZak.id);

    const adminOcc = await request(app.getHttpServer())
      .get('/api/v1/reports/occupancy')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminOcc.body.data.hostels).toHaveLength(2);

    await request(app.getHttpServer())
      .get(`/api/v1/reports/attendance?fromDate=${todayPkt}&toDate=${todayPkt}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const messRep = await request(app.getHttpServer())
      .get('/api/v1/reports/mess-billing?billingMonth=2026-12')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(messRep.body.data.totalBilledPkr).toBe('20700.00');

    const maintRep = await request(app.getHttpServer())
      .get('/api/v1/reports/maintenance')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(maintRep.body.data.totalRequests).toBe(1);
  });
});
