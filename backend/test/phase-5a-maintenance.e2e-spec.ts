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
  Gender,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  ResidencyStatus,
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
import { Bed } from '../src/rooms/entities/bed.entity';
import { Floor } from '../src/rooms/entities/floor.entity';
import { RoomAllocation } from '../src/rooms/entities/room-allocation.entity';
import { Room } from '../src/rooms/entities/room.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

describe('Phase 5A — Maintenance Requests, Workflow History & Resolution Confirmation (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let hostelZak: Hostel;
  let hostelHaj: Hostel;
  let roomZak101: Room;
  let roomHaj201: Room;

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
    roomZak101 = await roomRepo.save(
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

    const floorHaj = await floorRepo.save(
      floorRepo.create({
        hostelId: hostelHaj.id,
        floorNumber: 2,
        label: 'Second Floor',
      }),
    );
    roomHaj201 = await roomRepo.save(
      roomRepo.create({
        hostelId: hostelHaj.id,
        floorId: floorHaj.id,
        roomNumber: '201',
        roomType: RoomType.DOUBLE,
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      }),
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  let ticketId: string;

  it('1. Submits ticket with auto-linked roomId and enforces cross-hostel & student isolation', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrHajToken = await loginToken('mgr.hajveri');

    // Student A cannot target Hajveri room
    await request(app.getHttpServer())
      .post('/api/v1/maintenance')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        category: MaintenanceCategory.ELECTRICAL,
        roomId: roomHaj201.id,
        locationDescription: 'Room 201 Socket',
        description: 'Attempting cross-hostel room reference',
      })
      .expect(403);

    // Student A submits without roomId -> auto-fills Room 101
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/maintenance')
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({
        category: MaintenanceCategory.ELECTRICAL,
        priority: MaintenancePriority.HIGH,
        locationDescription: 'Room 101 Ceiling Fan',
        description: 'Ceiling fan regulator is sparking at speed 3.',
      })
      .expect(201);

    expect(createRes.body.data.referenceCode).toMatch(/^MT-\d{4}-0001$/);
    expect(createRes.body.data.status).toBe(MaintenanceStatus.PENDING);
    expect(createRes.body.data.room.id).toBe(roomZak101.id);
    expect(createRes.body.data.room.roomNumber).toBe('101');
    expect(createRes.body.data.history).toHaveLength(1);
    expect(createRes.body.data.history[0].newStatus).toBe(
      MaintenanceStatus.PENDING,
    );

    ticketId = createRes.body.data.id;

    // Student B cannot view Student A ticket (immediate 403)
    await request(app.getHttpServer())
      .get(`/api/v1/maintenance/${ticketId}`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .expect(403);

    // Manager Hajveri cannot query Zakariya hostel or access ticket
    await request(app.getHttpServer())
      .get(`/api/v1/maintenance?hostelId=${hostelZak.id}`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/maintenance/${ticketId}`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(403);

    // Student /me list returns ticket
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/maintenance/me')
      .set('Authorization', `Bearer ${stuAToken}`)
      .expect(200);
    expect(meRes.body.data).toHaveLength(1);
    expect(meRes.body.data[0].id).toBe(ticketId);
  });

  it('2. Enforces workflow: Manager assign -> in-progress -> completed -> Student reopen -> complete -> confirm', async () => {
    const stuAToken = await loginToken('401001');
    const stuBToken = await loginToken('401002');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const adminToken = await loginToken('admin.hms');

    // Admin blocked from assigning or updating status
    await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToName: 'Admin Attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: MaintenanceStatus.IN_PROGRESS })
      .expect(403);

    // Manager Hajveri blocked from assigning Zakariya ticket
    await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/assign`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ assignedToName: 'Cross Hostel Attempt' })
      .expect(403);

    // Manager Zakariya assigns ticket (PENDING -> ASSIGNED)
    const assignRes = await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/assign`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        assignedToName: 'Ustad Bashir (Electrician)',
        assignedToContact: '+923001234567',
        priority: MaintenancePriority.URGENT,
        remarks: 'Dispatched immediately',
      })
      .expect(200);
    expect(assignRes.body.data.status).toBe(MaintenanceStatus.ASSIGNED);
    expect(assignRes.body.data.priority).toBe(MaintenancePriority.URGENT);
    expect(assignRes.body.data.assignedToName).toBe(
      'Ustad Bashir (Electrician)',
    );

    // Manager moves ASSIGNED -> IN_PROGRESS -> COMPLETED
    const progRes = await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/status`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        status: MaintenanceStatus.IN_PROGRESS,
        completionRemarks: 'Inspecting ceiling regulator',
      })
      .expect(200);
    expect(progRes.body.data.status).toBe(MaintenanceStatus.IN_PROGRESS);

    const compRes1 = await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/status`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        status: MaintenanceStatus.COMPLETED,
        completionRemarks: 'Replaced capacitor',
      })
      .expect(200);
    expect(compRes1.body.data.status).toBe(MaintenanceStatus.COMPLETED);
    expect(compRes1.body.data.completedAt).toBeTruthy();

    // Student B cannot confirm or reopen
    await request(app.getHttpServer())
      .post(`/api/v1/maintenance/${ticketId}/reopen`)
      .set('Authorization', `Bearer ${stuBToken}`)
      .send({ reason: 'Not my ticket' })
      .expect(403);

    // Student A reopens ticket (COMPLETED -> IN_PROGRESS, reopenCount: 1)
    const reopenRes = await request(app.getHttpServer())
      .post(`/api/v1/maintenance/${ticketId}/reopen`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ reason: 'Regulator is still sparking on speed 3' })
      .expect(200);
    expect(reopenRes.body.data.status).toBe(MaintenanceStatus.IN_PROGRESS);
    expect(reopenRes.body.data.reopenCount).toBe(1);
    expect(reopenRes.body.data.completedAt).toBeNull();

    // Cannot confirm while IN_PROGRESS
    const notCompRes = await request(app.getHttpServer())
      .post(`/api/v1/maintenance/${ticketId}/confirm-resolution`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({})
      .expect(409);
    expect(notCompRes.body.error.code).toBe('MAINTENANCE_NOT_COMPLETED');

    // Manager completes again
    await request(app.getHttpServer())
      .patch(`/api/v1/maintenance/${ticketId}/status`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({
        status: MaintenanceStatus.COMPLETED,
        completionRemarks: 'Replaced full dimmer unit and tested',
      })
      .expect(200);

    // Student A confirms resolution
    const confirmRes = await request(app.getHttpServer())
      .post(`/api/v1/maintenance/${ticketId}/confirm-resolution`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ remarks: 'Fixed properly now, thank you' })
      .expect(200);
    expect(confirmRes.body.data.studentResolutionConfirmed).toBe(true);
    expect(confirmRes.body.data.studentConfirmedAt).toBeTruthy();
    expect(confirmRes.body.data.history.length).toBeGreaterThanOrEqual(6);

    // Second confirm or reopen rejected with 409 MAINTENANCE_ALREADY_CONFIRMED
    const confirmAgain = await request(app.getHttpServer())
      .post(`/api/v1/maintenance/${ticketId}/confirm-resolution`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({})
      .expect(409);
    expect(confirmAgain.body.error.code).toBe('MAINTENANCE_ALREADY_CONFIRMED');

    const reopenAfterConfirm = await request(app.getHttpServer())
      .post(`/api/v1/maintenance/${ticketId}/reopen`)
      .set('Authorization', `Bearer ${stuAToken}`)
      .send({ reason: 'Cannot reopen after confirmation' })
      .expect(409);
    expect(reopenAfterConfirm.body.error.code).toBe(
      'MAINTENANCE_ALREADY_CONFIRMED',
    );

    // Admin read-only visibility + Audit trail verification
    const adminList = await request(app.getHttpServer())
      .get('/api/v1/maintenance')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminList.body.data).toHaveLength(1);
    expect(adminList.body.data[0].reopenCount).toBe(1);

    const auditRes = await request(app.getHttpServer())
      .get(
        `/api/v1/audit-logs?action=${AuditAction.MAINTENANCE_RESOLUTION_CONFIRMED}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
  });
});
