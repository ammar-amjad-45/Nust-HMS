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
import { AttendanceRecord } from '../src/attendance/entities/attendance-record.entity';
import {
  AccountStatus,
  AttendanceStatus,
  AttendanceVerificationMethod,
  AuditAction,
  BedStatus,
  Gender,
  InvoiceStatus,
  LateFineMode,
  LeaveCancellationStatus,
  LeaveReturnStatus,
  LeaveStatus,
  PaymentChannel,
  ResidencyStatus,
  ResponsibleDepartment,
  RoomStatus,
  RoomType,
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
import { Bed } from '../src/rooms/entities/bed.entity';
import { Floor } from '../src/rooms/entities/floor.entity';
import { RoomAllocation } from '../src/rooms/entities/room-allocation.entity';
import { Room } from '../src/rooms/entities/room.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 4B-2 — Mess Invoices, Adjustments, Payment Verification & PDF Challan (e2e)', () => {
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
    const floorRepo = dataSource.getRepository(Floor);
    const roomRepo = dataSource.getRepository(Room);
    const bedRepo = dataSource.getRepository(Bed);
    const allocRepo = dataSource.getRepository(RoomAllocation);
    const leaveRepo = dataSource.getRepository(LeaveRequest);
    const attRepo = dataSource.getRepository(AttendanceRecord);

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
        fullName: 'Manager Zakariya',
        passwordHash,
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.HOSTEL_MANAGER,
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

    studentA = await studentRepo.save(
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

    const floor = await floorRepo.save(
      floorRepo.create({
        hostelId: hostelZak.id,
        floorNumber: 1,
        label: 'Floor 1',
      }),
    );
    const room = await roomRepo.save(
      roomRepo.create({
        hostelId: hostelZak.id,
        floorId: floor.id,
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      }),
    );
    const bed = await bedRepo.save(
      bedRepo.create({
        hostelId: hostelZak.id,
        roomId: room.id,
        bedLabel: 'A',
        status: BedStatus.OCCUPIED,
      }),
    );
    await allocRepo.save(
      allocRepo.create({
        studentId: studentA.id,
        hostelId: hostelZak.id,
        floorId: floor.id,
        roomId: room.id,
        bedId: bed.id,
        allocatedByUserId: adminUser.id,
        allocatedAt: new Date('2026-11-01T00:00:00.000Z'),
        isActive: true,
      }),
    );

    // Approved leave spanning 2026-12-02 -> 2026-12-19 => 16 full days strictly inside Dec (03..18), capped at 12
    await leaveRepo.save(
      leaveRepo.create({
        referenceCode: 'LV-2026-9001',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        departureAt: new Date('2026-12-02T10:00:00+05:00'),
        expectedReturnAt: new Date('2026-12-19T18:00:00+05:00'),
        destination: 'Lahore',
        reason: 'Family wedding + winter break',
        status: LeaveStatus.APPROVED,
        returnStatus: LeaveReturnStatus.AWAITING_RETURN,
        cancellationStatus: LeaveCancellationStatus.NONE,
        decidedByUserId: adminUser.id,
        decidedAt: new Date('2026-12-01T12:00:00+05:00'),
      }),
    );

    // Non-punitive discrepancy record during mess-off dates
    await attRepo.save(
      attRepo.create({
        studentId: studentA.id,
        hostelId: hostelZak.id,
        attendanceDate: '2026-12-05',
        status: AttendanceStatus.PRESENT_GPS,
        verificationMethod: AttendanceVerificationMethod.GPS,
        submittedAt: new Date('2026-12-05T22:45:00+05:00'),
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

    studentB = await studentRepo.save(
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

  let studentAInvoiceId: string;
  let studentBInvoiceId: string;

  it('1. Generates monthly invoices idempotently with 12-day mess-off cap & discrepancy flag (RBAC)', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrToken = await loginToken('mgr.zakariya');

    // Manager blocked from generating invoices
    await request(app.getHttpServer())
      .post('/api/v1/mess/invoices/generate')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ billingMonth: '2026-12' })
      .expect(403);

    // Admin generates 2026-12 invoices (explicit issue/dueDate before due for clean baseline)
    const genRes = await request(app.getHttpServer())
      .post('/api/v1/mess/invoices/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        billingMonth: '2026-12',
        issueDate: '2026-12-01',
        dueDate: '2026-12-10',
      })
      .expect(201);

    expect(genRes.body.data.generatedCount).toBe(2);
    expect(genRes.body.data.skippedCount).toBe(0);

    const invoices = genRes.body.data.invoices as Array<Record<string, any>>;
    const invA = invoices.find((i) => i.student.cmsId === '401001')!;
    const invB = invoices.find((i) => i.student.cmsId === '401002')!;

    expect(invA).toBeDefined();
    expect(invA.eligibleMessOffDays).toBe(12);
    expect(invA.roomNumberSnapshot).toBe('101');
    expect(invA.hasAttendanceDiscrepancy).toBe(true);
    expect(invA.discrepancyCount).toBe(1);
    // 20700 / 31 = 667.74; 667.74 * 12 = 8012.88; 20700 - 8012.88 = 12687.12
    expect(invA.dailyRateSnapshot).toBe('667.74');
    expect(invA.messOffDeduction).toBe('8012.88');
    expect(invA.baseMessAmount).toBe('12687.12');

    expect(invB).toBeDefined();
    expect(invB.eligibleMessOffDays).toBe(0);
    expect(invB.baseMessAmount).toBe('20700.00');
    expect(invB.hasAttendanceDiscrepancy).toBe(false);

    studentAInvoiceId = invA.id;
    studentBInvoiceId = invB.id;

    // Repeat generation -> idempotent skip
    const repeatRes = await request(app.getHttpServer())
      .post('/api/v1/mess/invoices/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        billingMonth: '2026-12',
        issueDate: '2026-12-01',
        dueDate: '2026-12-10',
      })
      .expect(201);

    expect(repeatRes.body.data.generatedCount).toBe(0);
    expect(repeatRes.body.data.skippedCount).toBe(2);
  });

  it('2. Enforces student/manager scoping & downloads 3-copy PDF challan', async () => {
    const stuAToken = await loginToken('401001');
    const mgrToken = await loginToken('mgr.zakariya');

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/mess/invoices/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);

    expect(meRes.body.data.overview.totalInvoices).toBe(1);
    expect(meRes.body.data.overview.unpaidCount).toBe(1);
    expect(meRes.body.data.invoices).toHaveLength(1);
    expect(meRes.body.data.invoices[0].id).toBe(studentAInvoiceId);

    // Student A cannot view Student B invoice or random UUID
    await request(app.getHttpServer())
      .get(`/api/v1/mess/invoices/${studentBInvoiceId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/mess/invoices/11111111-1111-4111-8111-111111111111')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    // Manager scoped to Zakariya only
    const mgrList = await request(app.getHttpServer())
      .get('/api/v1/mess/invoices')
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(200);
    expect(mgrList.body.data).toHaveLength(1);
    expect(mgrList.body.data[0].id).toBe(studentAInvoiceId);

    await request(app.getHttpServer())
      .get(`/api/v1/mess/invoices?hostelId=${hostelHaj.id}`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .expect(403);

    // Download 3-copy PDF challan
    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/mess/invoices/${studentAInvoiceId}/challan-pdf`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    const pdfText = (pdfRes.body as Buffer).toString('latin1');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('BANK COPY');
    expect(pdfText).toContain('OFFICE COPY');
    expect(pdfText).toContain('STUDENT COPY');
  });

  it('3. Records auditable adjustments and blocks negative balances or manager edits', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrToken = await loginToken('mgr.zakariya');

    await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/adjustments`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ amountDelta: '-500.00', reason: 'Manager attempt' })
      .expect(403);

    const negRes = await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountDelta: '-99999.00', reason: 'Invalid negative balance' })
      .expect(409);
    expect(negRes.body.error.code).toBe('INVALID_INVOICE_ADJUSTMENT');

    // Apply -687.12 credit => baseMessAmount 12687.12 + adjustmentsTotal -687.12 => principal 12000.00
    const adjRes = await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amountDelta: '-687.12',
        reason: 'Special mess rebate adjustment',
      })
      .expect(201);

    expect(adjRes.body.data.adjustmentsTotal).toBe('-687.12');
    expect(adjRes.body.data.adjustments).toHaveLength(1);
    expect(adjRes.body.data.adjustments[0].reason).toBe(
      'Special mess rebate adjustment',
    );
  });

  it('4. Handles pending verification and Accounts full-payment-only verification with frozen late fine', async () => {
    const stuAToken = await loginToken('401001');
    const mgrToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    const pendRes = await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/mark-pending-verification`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        paymentChannel: PaymentChannel.ONE_BILL,
        submittedReference: '1BILL-551122',
      })
      .expect(200);
    expect(pendRes.body.data.status).toBe(InvoiceStatus.PENDING_VERIFICATION);

    // Hostel Manager cannot verify payments
    await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/verify-payment`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        authorizedByName: 'Manager Attempt',
        paymentChannel: PaymentChannel.ASKARI_BANK,
        bankTransactionRef: 'REF-1',
        amountVerified: '12000.00',
        paidAt: '2026-12-12T10:00:00+05:00',
      })
      .expect(403);

    // Settled on 2026-12-12 (+2 days after dueDate 2026-12-10 => Stage 1 5% on principal 12000.00 = 600.00 => 12600.00)
    // Partial payment (12000.00 without late fine) rejected
    const partialRes = await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/verify-payment`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        authorizedByName: 'M. Tariq (Accounts)',
        paymentChannel: PaymentChannel.ASKARI_BANK,
        bankTransactionRef: 'ASK-20261212-01',
        amountVerified: '12000.00',
        paidAt: '2026-12-12T10:00:00+05:00',
      })
      .expect(409);
    expect(partialRes.body.error.code).toBe('PARTIAL_OR_MISMATCHED_PAYMENT');

    // Exact full payment verified by Accounts Department
    const paidRes = await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/verify-payment`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        authorizedByName: 'M. Tariq (Accounts)',
        paymentChannel: PaymentChannel.ASKARI_BANK,
        bankTransactionRef: 'ASK-20261212-01',
        amountVerified: '12600.00',
        paidAt: '2026-12-12T10:00:00+05:00',
        remarks: 'Verified against Askari scroll',
      })
      .expect(200);

    expect(paidRes.body.data.status).toBe(InvoiceStatus.PAID);
    expect(paidRes.body.data.lateFineApplied).toBe('600.00');
    expect(paidRes.body.data.currentTotalPayable).toBe('12600.00');
    expect(paidRes.body.data.paymentVerification.responsibleDepartment).toBe(
      ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
    );

    // Further mutation rejected on PAID invoice
    const paidAdjRes = await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${studentAInvoiceId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountDelta: '100.00', reason: 'Post-paid adjustment attempt' })
      .expect(409);
    expect(paidAdjRes.body.error.code).toBe('INVOICE_ALREADY_PAID');

    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.MESS_PAYMENT_VERIFIED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('5. Keeps already-issued invoices immutable when Admin updates mess billing policy', async () => {
    const adminToken = await loginToken('admin.hms');

    await request(app.getHttpServer())
      .patch('/api/v1/mess/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        monthlyRatePkr: '25000.00',
        lateFineMode: LateFineMode.CUMULATIVE,
        reason: 'New rate for January',
      })
      .expect(200);

    // Existing Dec 2026 unpaid invoice for Student B retains frozen 20700.00 and REPLACEMENT mode
    const oldInvRes = await request(app.getHttpServer())
      .get(`/api/v1/mess/invoices/${studentBInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(oldInvRes.body.data.monthlyRateSnapshot).toBe('20700.00');
    expect(oldInvRes.body.data.lateFineSchedule.mode).toBe(
      LateFineMode.REPLACEMENT,
    );

    // Newly generated Jan 2027 invoices pick up updated 25000.00 & CUMULATIVE policy
    const janRes = await request(app.getHttpServer())
      .post('/api/v1/mess/invoices/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        billingMonth: '2027-01',
        issueDate: '2027-01-01',
        dueDate: '2027-01-10',
      })
      .expect(201);

    const janInvB = (janRes.body.data.invoices as Array<Record<string, any>>).find(
      (i) => i.student.id === studentB.id,
    )!;
    expect(janInvB.monthlyRateSnapshot).toBe('25000.00');
    expect(janInvB.lateFineSchedule.mode).toBe(LateFineMode.CUMULATIVE);
  });
});
