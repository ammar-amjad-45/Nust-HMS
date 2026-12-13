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
  BedStatus,
  Gender,
  ResidencyStatus,
  RoomStatus,
  RoomType,
  StaffTitle,
  UserRole,
  VehicleStatus,
  VehicleType,
  VisitorRequestStatus,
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
import { Bed } from '../src/rooms/entities/bed.entity';
import { Floor } from '../src/rooms/entities/floor.entity';
import { RoomAllocation } from '../src/rooms/entities/room-allocation.entity';
import { Room } from '../src/rooms/entities/room.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 5B — Visitors & Vehicle Registrations (e2e)', () => {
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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Visitors lifecycle, NUST_CAMPUS_ONLY scope, privacy isolation & RBAC', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const adminToken = await loginToken('admin.hms');

    const { year, month, day } = getZonedDateAndMinutes('Asia/Karachi');
    const tomorrowDt = new Date(Date.UTC(year, month - 1, day + 1));
    const tomorrowStr = `${tomorrowDt.getUTCFullYear()}-${String(tomorrowDt.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrowDt.getUTCDate()).padStart(2, '0')}`;

    // Past visitDate -> 400 VISITOR_DATE_INVALID
    const pastRes = await request(app.getHttpServer())
      .post('/api/v1/visitors')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        visitorName: 'Salman Tariq',
        visitorCnic: '35202-1112223-1',
        visitorPhone: '+923005551234',
        relationship: 'Brother',
        visitDate: '2020-01-01',
        expectedArrivalTime: '16:00',
        purpose: 'Past visit attempt',
      })
      .expect(400);
    expect(pastRes.body.error.code).toBe('VISITOR_DATE_INVALID');

    // Valid submission -> 201 PENDING with NUST_CAMPUS_ONLY
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/visitors')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        visitorName: 'Salman Tariq',
        visitorCnic: '35202-1112223-1',
        visitorPhone: '+923005551234',
        relationship: 'Brother',
        visitDate: tomorrowStr,
        expectedArrivalTime: '16:00',
        purpose: 'Delivering books at NUST gate',
      })
      .expect(201);

    expect(createRes.body.data.referenceCode).toMatch(/^VS-\d{4}-0001$/);
    expect(createRes.body.data.status).toBe(VisitorRequestStatus.PENDING);
    expect(createRes.body.data.entryScope).toBe('NUST_CAMPUS_ONLY');
    const visitorId = createRes.body.data.id as string;

    // Student B cannot view Student A's visitor or random UUID (403)
    await request(app.getHttpServer())
      .get(`/api/v1/visitors/${visitorId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/visitors/11111111-1111-4111-8111-111111111111')
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    // Admin cannot decide visitor requests
    await request(app.getHttpServer())
      .patch(`/api/v1/visitors/${visitorId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VisitorRequestStatus.APPROVED })
      .expect(403);

    // Manager Hajveri cannot query Zakariya or decide Student A's visitor
    await request(app.getHttpServer())
      .get(`/api/v1/visitors?hostelId=${hostelZak.id}`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/visitors/${visitorId}/decision`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ decision: VisitorRequestStatus.APPROVED })
      .expect(403);

    // Manager Zakariya approves
    const approveRes = await request(app.getHttpServer())
      .patch(`/api/v1/visitors/${visitorId}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        decision: VisitorRequestStatus.APPROVED,
        remarks: 'Campus entry allowed 16:00-18:00',
      })
      .expect(200);
    expect(approveRes.body.data.status).toBe(VisitorRequestStatus.APPROVED);
    expect(approveRes.body.data.entryScope).toBe('NUST_CAMPUS_ONLY');

    // Second decision rejected -> 409 VISITOR_REQUEST_NOT_PENDING
    const repeatDec = await request(app.getHttpServer())
      .patch(`/api/v1/visitors/${visitorId}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: VisitorRequestStatus.REJECTED })
      .expect(409);
    expect(repeatDec.body.error.code).toBe('VISITOR_REQUEST_NOT_PENDING');

    // Admin sees university-wide visitor list + audit log
    const adminList = await request(app.getHttpServer())
      .get('/api/v1/visitors')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminList.body.data).toHaveLength(1);
    expect(adminList.body.data[0].entryScope).toBe('NUST_CAMPUS_ONLY');

    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.VISITOR_DECIDED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('2. Vehicles lifecycle, plate uniqueness across active/pending rows, rejection re-submit & RBAC', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const adminToken = await loginToken('admin.hms');

    // Student A submits lowercase plate ict-9999 -> normalized ICT-9999, roomNumber 101
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        registrationNumber: 'ict-9999',
        vehicleType: VehicleType.MOTORCYCLE,
        makeModel: 'Honda CG 125 (2025)',
        colour: 'Red',
        ownershipInfo: 'Father (Tariq Mahmood)',
        drivingLicenceNumber: 'ISB-DL-100200',
        parkingReason: 'Daily classes',
      })
      .expect(201);

    expect(createRes.body.data.referenceCode).toMatch(/^VH-\d{4}-0001$/);
    expect(createRes.body.data.registrationNumber).toBe('ICT-9999');
    expect(createRes.body.data.student.roomNumber).toBe('101');
    expect(createRes.body.data.status).toBe(VehicleStatus.PENDING);
    const vehicleId1 = createRes.body.data.id as string;

    // Duplicate plate by Student B while PENDING -> 409 VEHICLE_REG_NUMBER_CONFLICT
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({
        registrationNumber: 'ICT-9999',
        vehicleType: VehicleType.CAR,
        makeModel: 'Suzuki Alto',
        colour: 'White',
        ownershipInfo: 'Self',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('VEHICLE_REG_NUMBER_CONFLICT');

    // Student B cannot read Student A's vehicle
    await request(app.getHttpServer())
      .get(`/api/v1/vehicles/${vehicleId1}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    // Admin and cross-hostel Manager Hajveri cannot decide
    await request(app.getHttpServer())
      .patch(`/api/v1/vehicles/${vehicleId1}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VehicleStatus.APPROVED })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/vehicles/${vehicleId1}/decision`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ decision: VehicleStatus.APPROVED })
      .expect(403);

    // Manager Zakariya rejects first registration -> 200 REJECTED
    const rejRes = await request(app.getHttpServer())
      .patch(`/api/v1/vehicles/${vehicleId1}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        decision: VehicleStatus.REJECTED,
        remarks: 'Please upload clear registration card scan',
      })
      .expect(200);
    expect(rejRes.body.data.status).toBe(VehicleStatus.REJECTED);

    // Second decision -> 409 VEHICLE_NOT_PENDING
    const decAgain = await request(app.getHttpServer())
      .patch(`/api/v1/vehicles/${vehicleId1}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ decision: VehicleStatus.APPROVED })
      .expect(409);
    expect(decAgain.body.error.code).toBe('VEHICLE_NOT_PENDING');

    // Re-submitting ICT-9999 AFTER rejection succeeds
    const resubmitRes = await request(app.getHttpServer())
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        registrationNumber: 'ICT-9999',
        vehicleType: VehicleType.MOTORCYCLE,
        makeModel: 'Honda CG 125 (2025)',
        colour: 'Red',
        ownershipInfo: 'Father (Tariq Mahmood)',
        documentUrls: ['https://storage.nust.edu.pk/vehicles/reg-scan.pdf'],
      })
      .expect(201);
    const vehicleId2 = resubmitRes.body.data.id as string;

    // Manager Zakariya approves re-submission
    const appRes = await request(app.getHttpServer())
      .patch(`/api/v1/vehicles/${vehicleId2}/decision`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        decision: VehicleStatus.APPROVED,
        remarks: 'All documents verified',
      })
      .expect(200);
    expect(appRes.body.data.status).toBe(VehicleStatus.APPROVED);

    // Admin list & audit check
    const adminList = await request(app.getHttpServer())
      .get('/api/v1/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminList.body.data).toHaveLength(2);

    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?action=${AuditAction.VEHICLE_DECIDED}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(2);
  });
});
