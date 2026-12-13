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
import { AttendanceRecord } from '../src/attendance/entities/attendance-record.entity';
import { getZonedDateAndMinutes } from '../src/attendance/utils/attendance-time.util';
import {
  AccountStatus,
  AttendanceStatus,
  AttendanceVerificationMethod,
  AuditAction,
  Gender,
  LeaveCancellationStatus,
  LeaveExtensionStatus,
  LeaveReturnStatus,
  LeaveStatus,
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
import { LeaveRequest } from '../src/leaves/entities/leave-request.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 4A-2 — Leave & Out-Pass Workflows (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelHaj: Hostel;
  let studentA: Student;
  let studentB: Student;

  const loginToken = async (identifier: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier, password: 'Password123!' })
      .expect(200);
    return res.body.data.accessToken as string;
  };

  const pktDatePlusDays = (daysOffset: number, timeStr: string): string => {
    const { year, month, day } = getZonedDateAndMinutes('Asia/Karachi');
    const dt = new Date(Date.UTC(year, month - 1, day + daysOffset));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}T${timeStr}+05:00`;
  };

  const pktDateStrPlusDays = (daysOffset: number): string => {
    const { year, month, day } = getZonedDateAndMinutes('Asia/Karachi');
    const dt = new Date(Date.UTC(year, month - 1, day + daysOffset));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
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
        joiningDate: '2024-09-01',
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
        joiningDate: '2025-09-01',
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1-5. Covers apply, overlap, RBAC, Tier-1 cancel, approval, extension, early return & Tier-2 cancel', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');

    // 1. Student A applies for leave (+10d .. +15d -> 4 complete mess-off days)
    const depA = pktDatePlusDays(10, '10:00:00');
    const retA = pktDatePlusDays(15, '18:00:00');

    const createARes = await request(app.getHttpServer())
      .post('/api/v1/leaves')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        departureAt: depA,
        expectedReturnAt: retA,
        destination: 'Lahore',
        reason: 'Family wedding ceremony',
      })
      .expect(201);

    const leaveAId = createARes.body.data.id as string;
    expect(createARes.body.data.status).toBe(LeaveStatus.PENDING);
    expect(createARes.body.data.messOffSummary.rawDays).toBe(4);
    expect(createARes.body.data.referenceCode).toMatch(/^LV-\d{4}-\d{4}$/);

    // Overlapping leave -> 409 LEAVE_DATE_OVERLAP
    const overlapRes = await request(app.getHttpServer())
      .post('/api/v1/leaves')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        departureAt: pktDatePlusDays(12, '10:00:00'),
        expectedReturnAt: pktDatePlusDays(16, '18:00:00'),
        destination: 'Multan',
        reason: 'Overlap check',
      })
      .expect(409);
    expect(overlapRes.body.error.code).toBe('LEAVE_DATE_OVERLAP');

    // 2. RBAC & Hostel Scope
    await request(app.getHttpServer())
      .patch(`/api/v1/leaves/${leaveAId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/leaves/${leaveAId}/decision`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/leaves/${leaveAId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/leaves/${randomUUID()}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/leaves?hostelId=${hostelHaj.id}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    // 3. Tier-1 Instant Cancel (Student B creates PENDING leave and cancels)
    const createBRes = await request(app.getHttpServer())
      .post('/api/v1/leaves')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        departureAt: pktDatePlusDays(20, '10:00:00'),
        expectedReturnAt: pktDatePlusDays(24, '18:00:00'),
        destination: 'Rawalpindi',
        reason: 'Pending leave to cancel',
      })
      .expect(201);
    const leaveBTempId = createBRes.body.data.id as string;

    const tier1Cancel = await request(app.getHttpServer())
      .post(`/api/v1/leaves/${leaveBTempId}/cancel`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({ reason: 'No longer travelling' })
      .expect(200);
    expect(tier1Cancel.body.data.status).toBe(LeaveStatus.CANCELLED);
    expect(tier1Cancel.body.data.messOffSummary.rawDays).toBe(0);

    // 4. Approval, Extension, and Early Return Mess-Off Recalculation
    const approveARes = await request(app.getHttpServer())
      .patch(`/api/v1/leaves/${leaveAId}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: 'APPROVED', remarks: 'Approved for 4 days' })
      .expect(200);
    expect(approveARes.body.data.status).toBe(LeaveStatus.APPROVED);
    expect(approveARes.body.data.returnStatus).toBe(
      LeaveReturnStatus.AWAITING_RETURN,
    );

    // Request extension (+2 days -> +17d)
    const extReqRes = await request(app.getHttpServer())
      .post(`/api/v1/leaves/${leaveAId}/extensions`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        requestedReturnAt: pktDatePlusDays(17, '18:00:00'),
        reason: 'Extended family stay',
      })
      .expect(201);
    expect(extReqRes.body.data.extensions).toHaveLength(1);
    expect(extReqRes.body.data.extensions[0].status).toBe(
      LeaveExtensionStatus.PENDING,
    );
    const extId = extReqRes.body.data.extensions[0].id as string;

    // Second simultaneous extension -> 409 LEAVE_EXTENSION_ALREADY_PENDING
    const dupExtRes = await request(app.getHttpServer())
      .post(`/api/v1/leaves/${leaveAId}/extensions`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        requestedReturnAt: pktDatePlusDays(18, '18:00:00'),
        reason: 'Second simultaneous request',
      })
      .expect(409);
    expect(dupExtRes.body.error.code).toBe('LEAVE_EXTENSION_ALREADY_PENDING');

    // Manager Zakariya approves extension -> messOffSummary.rawDays increases by 2 (4 -> 6)
    const extDecideRes = await request(app.getHttpServer())
      .patch(`/api/v1/leaves/${leaveAId}/extensions/${extId}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: 'APPROVED', remarks: 'Extension approved' })
      .expect(200);
    expect(extDecideRes.body.data.messOffSummary.rawDays).toBe(6);

    // Manager Zakariya records early return (+13d -> 2 complete days: +11d, +12d)
    const earlyRetRes = await request(app.getHttpServer())
      .post(`/api/v1/leaves/${leaveAId}/return`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        actualReturnAt: pktDatePlusDays(13, '15:00:00'),
        remarks: 'Student returned early in person',
      })
      .expect(200);
    expect(earlyRetRes.body.data.returnStatus).toBe(
      LeaveReturnStatus.RETURNED,
    );
    expect(earlyRetRes.body.data.messOffSummary.rawDays).toBe(2);

    // Cancelling already-returned leave -> 409 LEAVE_ALREADY_RETURNED
    const cancelReturnedRes = await request(app.getHttpServer())
      .post(`/api/v1/leaves/${leaveAId}/cancel`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ reason: 'Cannot cancel' })
      .expect(409);
    expect(cancelReturnedRes.body.error.code).toBe('LEAVE_ALREADY_RETURNED');

    // 5. Tier-2 Pre-Departure Cancellation Approval
    const futureLeaveRes = await request(app.getHttpServer())
      .post('/api/v1/leaves')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        departureAt: pktDatePlusDays(25, '10:00:00'),
        expectedReturnAt: pktDatePlusDays(29, '18:00:00'),
        destination: 'Karachi',
        reason: 'Conference trip',
      })
      .expect(201);
    const futureLeaveId = futureLeaveRes.body.data.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/leaves/${futureLeaveId}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: 'APPROVED' })
      .expect(200);

    const cancelReqRes = await request(app.getHttpServer())
      .post(`/api/v1/leaves/${futureLeaveId}/cancel`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ reason: 'Conference postponed' })
      .expect(200);
    expect(cancelReqRes.body.data.cancellationStatus).toBe(
      LeaveCancellationStatus.PENDING,
    );

    const cancelApproveRes = await request(app.getHttpServer())
      .patch(`/api/v1/leaves/${futureLeaveId}/cancellation-decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: 'APPROVED', remarks: 'Cancellation verified' })
      .expect(200);
    expect(cancelApproveRes.body.data.status).toBe(LeaveStatus.CANCELLED);
    expect(cancelApproveRes.body.data.cancellationStatus).toBe(
      LeaveCancellationStatus.APPROVED,
    );
    expect(cancelApproveRes.body.data.messOffSummary.rawDays).toBe(0);
  });

  it('6-7. Surfaces overdue & attendance discrepancies (no auto-penalty) and records full audit trail', async () => {
    const adminToken = await loginToken('admin.hms');

    // Seed past-due APPROVED leave for Student B (-5d .. -1d) + PRESENT_GPS on -3d
    const leaveRepo = dataSource.getRepository(LeaveRequest);
    const attendanceRepo = dataSource.getRepository(AttendanceRecord);

    const overdueLeave = await leaveRepo.save(
      leaveRepo.create({
        referenceCode: 'LV-2026-9001',
        studentId: studentB.id,
        hostelId: hostelHaj.id,
        departureAt: new Date(pktDatePlusDays(-5, '10:00:00')),
        expectedReturnAt: new Date(pktDatePlusDays(-1, '18:00:00')),
        destination: 'Peshawar',
        reason: 'Overdue leave discrepancy fixture',
        status: LeaveStatus.APPROVED,
        returnStatus: LeaveReturnStatus.AWAITING_RETURN,
        cancellationStatus: LeaveCancellationStatus.NONE,
      }),
    );

    const discrepancyDate = pktDateStrPlusDays(-3);
    await attendanceRepo.save(
      attendanceRepo.create({
        studentId: studentB.id,
        hostelId: hostelHaj.id,
        attendanceDate: discrepancyDate,
        status: AttendanceStatus.PRESENT_GPS,
        verificationMethod: AttendanceVerificationMethod.GPS,
        submittedAt: new Date(),
        latitude: 33.6422,
        longitude: 72.993,
        accuracyMeters: 12,
      }),
    );

    const overdueRes = await request(app.getHttpServer())
      .get('/api/v1/leaves?overdueOnly=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const foundOverdue = (
      overdueRes.body.data as Array<{
        id: string;
        isOverdue: boolean;
        status: LeaveStatus;
        hasAttendanceDiscrepancy: boolean;
        attendanceDiscrepancyDates: string[];
      }>
    ).find((l) => l.id === overdueLeave.id);

    expect(foundOverdue).toBeDefined();
    expect(foundOverdue?.isOverdue).toBe(true);
    expect(foundOverdue?.status).toBe(LeaveStatus.APPROVED);
    expect(foundOverdue?.hasAttendanceDiscrepancy).toBe(true);
    expect(foundOverdue?.attendanceDiscrepancyDates).toEqual([discrepancyDate]);

    const discrepancyRes = await request(app.getHttpServer())
      .get('/api/v1/leaves?hasDiscrepancyOnly=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (discrepancyRes.body.data as Array<{ id: string }>).some(
        (l) => l.id === overdueLeave.id,
      ),
    ).toBe(true);

    // Verify all Leave audit actions were persisted
    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=50')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const actions = new Set(
      (auditRes.body.data as Array<{ action: string }>).map((a) => a.action),
    );
    expect(actions.has(AuditAction.LEAVE_APPROVED)).toBe(true);
    expect(actions.has(AuditAction.LEAVE_CANCELLED)).toBe(true);
    expect(actions.has(AuditAction.LEAVE_CANCELLATION_DECIDED)).toBe(true);
    expect(actions.has(AuditAction.LEAVE_EXTENSION_DECIDED)).toBe(true);
    expect(actions.has(AuditAction.LEAVE_RETURN_RECORDED)).toBe(true);
  });
});
