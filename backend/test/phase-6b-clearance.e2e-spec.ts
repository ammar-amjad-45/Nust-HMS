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
  BedStatus,
  ClearanceStageStatus,
  ClearanceStatus,
  Gender,
  InvoiceStatus,
  LateFineMode,
  PaymentChannel,
  ResidencyStatus,
  RoomStatus,
  RoomType,
  SemesterFreezeStatus,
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
import { MessInvoice } from '../src/mess/entities/mess-invoice.entity';
import { Bed } from '../src/rooms/entities/bed.entity';
import { Floor } from '../src/rooms/entities/floor.entity';
import { RoomAllocation } from '../src/rooms/entities/room-allocation.entity';
import { Room } from '../src/rooms/entities/room.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 6B-1 — Semester Freeze & Multi-Stage Final Clearance (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelHaj: Hostel;
  let studentA: Student;
  let studentB: Student;
  let roomZak101: Room;
  let bedZakA: Bed;
  let allocZakA: RoomAllocation;
  let unpaidInvoice: MessInvoice;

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
    const invoiceRepo = dataSource.getRepository(MessInvoice);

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

    studentA = await studentRepo.save(
      studentRepo.create({
        userId: stuUserA.id,
        hostelId: hostelZak.id,
        cmsId: '401001',
        gender: Gender.MALE,
        school: 'SEECS',
        department: 'BS Computer Science',
        degree: 'BSCS',
        semester: 8,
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

    const floorZak = await floorRepo.save(
      floorRepo.create({
        hostelId: hostelZak.id,
        floorNumber: 1,
        label: 'First Floor',
      }),
    );
    roomZak101 = await roomRepo.save(
      roomRepo.create({
        hostelId: hostelZak.id,
        floorId: floorZak.id,
        roomNumber: '101',
        roomType: RoomType.SINGLE,
        capacity: 1,
        status: RoomStatus.OCCUPIED,
      }),
    );
    bedZakA = await bedRepo.save(
      bedRepo.create({
        hostelId: hostelZak.id,
        roomId: roomZak101.id,
        bedLabel: 'A',
        status: BedStatus.OCCUPIED,
      }),
    );
    allocZakA = await allocRepo.save(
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

    unpaidInvoice = await invoiceRepo.save(
      invoiceRepo.create({
        challanNumber: 'CH-202612-0001',
        oneBillReference: '10012026120001',
        studentId: studentA.id,
        hostelId: hostelZak.id,
        billingMonth: '2026-12',
        issueDate: '2026-12-01',
        dueDate: '2026-12-30',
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
          stages: [
            { stage: 1, daysAfterDueDate: 1, percentage: 5 },
          ],
        },
        lateFineApplied: '0.00',
        totalPayable: '20700.00',
        status: InvoiceStatus.UNPAID,
        roomNumberSnapshot: '101',
        generatedByUserId: adminUser.id,
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Semester Freeze lifecycle: Student submit -> Manager forward -> DD Hostels Admin approve (FROZEN)', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const adminToken = await loginToken('admin.hms');

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/semester-freezes')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        leavingDate: '2026-12-22',
        expectedRejoinDate: '2027-02-15',
        reason: 'Medical semester freeze approved by department.',
      })
      .expect(201);

    expect(createRes.body.data.referenceCode).toMatch(/^SF-\d{4}-0001$/);
    expect(createRes.body.data.status).toBe(
      SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
    );
    const freezeId = createRes.body.data.id as string;

    // Duplicate open freeze rejected
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/semester-freezes')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        leavingDate: '2026-12-23',
        expectedRejoinDate: '2027-02-20',
        reason: 'Duplicate attempt',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('FREEZE_ALREADY_ACTIVE');

    // Cross-student & cross-hostel & role checks
    await request(app.getHttpServer())
      .get(`/api/v1/semester-freezes/${freezeId}`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/semester-freezes/${freezeId}/manager-review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'FORWARD_TO_DD_HOSTELS', remarks: 'Admin attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/semester-freezes/${freezeId}/manager-review`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ action: 'FORWARD_TO_DD_HOSTELS', remarks: 'Cross-hostel' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/semester-freezes/${freezeId}/final-decision`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ decision: 'APPROVED', authorizedByName: 'Manager attempt' })
      .expect(403);

    // Manager Hajveri forwards to DD Hostels
    const fwdRes = await request(app.getHttpServer())
      .patch(`/api/v1/semester-freezes/${freezeId}/manager-review`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({
        action: 'FORWARD_TO_DD_HOSTELS',
        remarks: 'Recommended for DD Hostels approval.',
      })
      .expect(200);
    expect(fwdRes.body.data.status).toBe(
      SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS,
    );

    // Admin records DD Hostels approval -> student residencyStatus becomes FROZEN
    const appRes = await request(app.getHttpServer())
      .patch(`/api/v1/semester-freezes/${freezeId}/final-decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'APPROVED',
        authorizedByName: 'Col. (R) Kamran Ahmed (DD Hostels)',
        remarks: 'Approved for Spring 2027 rejoin.',
      })
      .expect(200);
    expect(appRes.body.data.status).toBe(SemesterFreezeStatus.APPROVED);
    expect(appRes.body.data.student.residencyStatus).toBe(
      ResidencyStatus.FROZEN,
    );

    const updatedB = await dataSource
      .getRepository(Student)
      .findOneByOrFail({ id: studentB.id });
    expect(updatedB.residencyStatus).toBe(ResidencyStatus.FROZEN);
  });

  it('2. Multi-stage Clearance: Hostel stage -> unpaid mess block -> pay invoice -> Mess stage -> Fee stage auto-releases room/bed & sets CLEARED', async () => {
    const stuAToken = await loginToken('401001');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const adminToken = await loginToken('admin.hms');

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/clearance')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        plannedCheckoutDate: '2026-12-28',
        reason: 'Final degree completion and permanent checkout.',
      })
      .expect(201);

    expect(createRes.body.data.referenceCode).toMatch(/^CL-\d{4}-0001$/);
    expect(createRes.body.data.status).toBe(
      ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
    );
    expect(createRes.body.data.liveUnpaidMessSummary.unpaidInvoicesCount).toBe(
      1,
    );
    const clearanceId = createRes.body.data.id as string;

    // Duplicate open clearance rejected
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/clearance')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        plannedCheckoutDate: '2026-12-29',
        reason: 'Duplicate clearance attempt',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('CLEARANCE_ALREADY_ACTIVE');

    // Admin blocked from hostel-stage; Manager blocked from mess-stage & fee-stage
    await request(app.getHttpServer())
      .patch(`/api/v1/clearance/${clearanceId}/hostel-stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'CLEARED',
        roomConditionOk: true,
        inventoryCheckedOk: true,
        keysAndCardReturned: true,
        remarks: 'Admin attempt',
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/clearance/${clearanceId}/mess-stage`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: 'CLEARED', authorizedByName: 'Manager attempt' })
      .expect(403);

    // Stage 1: Manager Zakariya clears Hostel stage
    const s1Res = await request(app.getHttpServer())
      .patch(`/api/v1/clearance/${clearanceId}/hostel-stage`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        decision: 'CLEARED',
        roomConditionOk: true,
        inventoryCheckedOk: true,
        keysAndCardReturned: true,
        damageChargesPkr: '0.00',
        remarks: 'Room 101 inspected, keys and hostel card returned.',
      })
      .expect(200);
    expect(s1Res.body.data.status).toBe(
      ClearanceStatus.MESS_CLEARANCE_PENDING,
    );
    expect(s1Res.body.data.hostelStage.stageStatus).toBe(
      ClearanceStageStatus.CLEARED,
    );

    // Stage 2: Blocked with 409 CLEARANCE_UNPAID_MESS_DUES while invoice is unpaid
    const blockedMess = await request(app.getHttpServer())
      .patch(`/api/v1/clearance/${clearanceId}/mess-stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'CLEARED',
        authorizedByName: 'Javed Iqbal (Mess Accountant)',
        remarks: 'Attempt before payment',
      })
      .expect(409);
    expect(blockedMess.body.error.code).toBe('CLEARANCE_UNPAID_MESS_DUES');

    // Pay the mess invoice via Phase 4B-2 payment verification
    await request(app.getHttpServer())
      .post(`/api/v1/mess/invoices/${unpaidInvoice.id}/verify-payment`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        authorizedByName: 'M. Tariq (Accounts Officer)',
        paymentChannel: PaymentChannel.ASKARI_BANK,
        bankTransactionRef: 'ASK-CLEAR-2026',
        amountVerified: '20700.00',
        paidAt: '2026-12-13T12:00:00+05:00',
      })
      .expect(200);

    // Now Stage 2 (Mess) clears -> FEE_CLEARANCE_PENDING
    const s2Res = await request(app.getHttpServer())
      .patch(`/api/v1/clearance/${clearanceId}/mess-stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'CLEARED',
        authorizedByName: 'Javed Iqbal (Mess Accountant)',
        remarks: 'All mess dues settled.',
      })
      .expect(200);
    expect(s2Res.body.data.status).toBe(ClearanceStatus.FEE_CLEARANCE_PENDING);
    expect(s2Res.body.data.messStage.stageStatus).toBe(
      ClearanceStageStatus.CLEARED,
    );

    // Stage 3: Fee Section clears -> FULLY_CLEARED, allocation released, bed/room AVAILABLE, residencyStatus=CLEARED
    const s3Res = await request(app.getHttpServer())
      .patch(`/api/v1/clearance/${clearanceId}/fee-stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'CLEARED',
        authorizedByName: 'Muhammad Tariq (Fee Section)',
        securityRefundAmountPkr: '10000.00',
        remarks: 'Refund cheque issued.',
      })
      .expect(200);

    expect(s3Res.body.data.status).toBe(ClearanceStatus.FULLY_CLEARED);
    expect(s3Res.body.data.feeStage.securityRefundAmountPkr).toBe('10000.00');
    expect(s3Res.body.data.completedAt).toBeTruthy();
    expect(s3Res.body.data.student.residencyStatus).toBe(
      ResidencyStatus.CLEARED,
    );

    // Verify DB state: allocation released, bed & room AVAILABLE, student CLEARED
    const updatedAlloc = await dataSource
      .getRepository(RoomAllocation)
      .findOneByOrFail({ id: allocZakA.id });
    expect(updatedAlloc.isActive).toBe(false);
    expect(updatedAlloc.releaseReason).toBe('FINAL_CLEARANCE');

    const updatedBed = await dataSource
      .getRepository(Bed)
      .findOneByOrFail({ id: bedZakA.id });
    expect(updatedBed.status).toBe(BedStatus.AVAILABLE);

    const updatedRoom = await dataSource
      .getRepository(Room)
      .findOneByOrFail({ id: roomZak101.id });
    expect(updatedRoom.status).toBe(RoomStatus.AVAILABLE);

    const updatedStuA = await dataSource
      .getRepository(Student)
      .findOneByOrFail({ id: studentA.id });
    expect(updatedStuA.residencyStatus).toBe(ResidencyStatus.CLEARED);

    // Notifications & Audit logs persisted
    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/notifications/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(notifRes.body.data.notifications.length).toBeGreaterThanOrEqual(3);

    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.CLEARANCE_COMPLETED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
  });
});
