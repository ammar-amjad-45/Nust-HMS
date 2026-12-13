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
import { Room } from '../src/rooms/entities/room.entity';
import { Student } from '../src/students/entities/student.entity';
import { User } from '../src/users/entities/user.entity';

interface SeededTestState {
  hostelZak: Hostel;
  hostelHaj: Hostel;
  zakBedA: Bed;
  hajBedA: Bed;
  hajBedB: Bed;
  studentA: Student;
  studentB: Student;
  studentC: Student;
}

describe('Phase 3B — Hostels, Rooms, Allocations & Audit (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let state: SeededTestState;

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

    const dbNameRows = await dataSource.query<Array<{ db: string }>>(
      'SELECT current_database() AS db',
    );
    if (dbNameRows[0]?.db !== 'nust_hms_test') {
      throw new Error(
        `Refusing to truncate database "${dbNameRows[0]?.db}"; expected "nust_hms_test"`,
      );
    }

    await dataSource.query(
      'TRUNCATE TABLE "clearance_requests", "semester_freeze_requests", "notifications", "announcements", "complaints", "vehicle_registrations", "visitor_requests", "maintenance_status_history", "maintenance_requests", "mess_feedback", "mess_menus", "mess_payment_verifications", "mess_invoice_adjustments", "mess_invoices", "leave_extensions", "leave_requests", "attendance_corrections", "attendance_attempts", "attendance_records", "hostel_geofences", "audit_logs", "room_allocations", "beds", "rooms", "floors", "refresh_tokens", "students", "users", "hostels" RESTART IDENTITY CASCADE;',
    );

    const hostelRepo = dataSource.getRepository(Hostel);
    const floorRepo = dataSource.getRepository(Floor);
    const roomRepo = dataSource.getRepository(Room);
    const bedRepo = dataSource.getRepository(Bed);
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

    const zakFloor1 = await floorRepo.save(
      floorRepo.create({
        hostelId: hostelZak.id,
        floorNumber: 1,
        label: 'First Floor',
        isActive: true,
      }),
    );
    const zakRoom101 = await roomRepo.save(
      roomRepo.create({
        hostelId: hostelZak.id,
        floorId: zakFloor1.id,
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      }),
    );
    const zakBedA = await bedRepo.save(
      bedRepo.create({
        hostelId: hostelZak.id,
        roomId: zakRoom101.id,
        bedLabel: 'A',
        status: BedStatus.AVAILABLE,
      }),
    );
    await bedRepo.save(
      bedRepo.create({
        hostelId: hostelZak.id,
        roomId: zakRoom101.id,
        bedLabel: 'B',
        status: BedStatus.AVAILABLE,
      }),
    );

    const hajFloor1 = await floorRepo.save(
      floorRepo.create({
        hostelId: hostelHaj.id,
        floorNumber: 1,
        label: 'First Floor',
        isActive: true,
      }),
    );
    const hajRoom101 = await roomRepo.save(
      roomRepo.create({
        hostelId: hostelHaj.id,
        floorId: hajFloor1.id,
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        capacity: 2,
        status: RoomStatus.AVAILABLE,
      }),
    );
    const hajBedA = await bedRepo.save(
      bedRepo.create({
        hostelId: hostelHaj.id,
        roomId: hajRoom101.id,
        bedLabel: 'A',
        status: BedStatus.AVAILABLE,
      }),
    );
    const hajBedB = await bedRepo.save(
      bedRepo.create({
        hostelId: hostelHaj.id,
        roomId: hajRoom101.id,
        bedLabel: 'B',
        status: BedStatus.AVAILABLE,
      }),
    );

    const passwordHash = await bcrypt.hash('Password123!', 10);

    await userRepo.save(
      userRepo.create({
        identifier: 'admin.hms',
        fullName: 'System Administrator',
        phone: '+92-300-0000100',
        email: 'admin.hms.synthetic@example.edu.pk',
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
        phone: '+92-300-0000101',
        email: 'mgr.zakariya.synthetic@example.edu.pk',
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
        phone: '+92-300-0000102',
        email: 'mgr.hajveri.synthetic@example.edu.pk',
        passwordHash,
        role: UserRole.HOSTEL_MANAGER,
        staffTitle: StaffTitle.MANAGER,
        assignedHostelId: hostelHaj.id,
        status: AccountStatus.ACTIVE,
      }),
    );

    const makeStudent = async (
      cmsId: string,
      fullName: string,
      hostelId: string,
    ) => {
      const user = await userRepo.save(
        userRepo.create({
          identifier: cmsId,
          fullName,
          passwordHash,
          role: UserRole.STUDENT,
          staffTitle: null,
          assignedHostelId: hostelId,
          status: AccountStatus.ACTIVE,
        }),
      );
      return studentRepo.save(
        studentRepo.create({
          userId: user.id,
          hostelId,
          cmsId,
          dateOfBirth: '2004-05-14',
          gender: Gender.MALE,
          school: 'SEECS',
          department: 'Computer Science',
          degree: 'BS Computer Science',
          semester: 6,
          phone: '+92-300-0000001',
          email: `${cmsId}@example.edu.pk`,
          permanentAddress: 'Lahore',
          presentAddress: 'NUST H-12, Islamabad',
          guardianName: 'Guardian',
          guardianContact: '+92-300-0000002',
          guardianRelationship: 'Father',
          residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
          joiningDate: '2025-09-01',
        }),
      );
    };

    const studentA = await makeStudent('401001', 'Ahmed Raza', hostelZak.id);
    const studentB = await makeStudent('401002', 'Bilal Khan', hostelZak.id);
    const studentC = await makeStudent('401003', 'Usman Tariq', hostelHaj.id);

    state = {
      hostelZak,
      hostelHaj,
      zakBedA,
      hajBedA,
      hajBedB,
      studentA,
      studentB,
      studentC,
    };
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Structure RBAC: Admin creates hostel -> floor -> room (auto beds) -> extra bed, handles 409 conflicts, and denies Managers', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');

    // Create hostel -> 201
    const hostelRes = await request(app.getHttpServer())
      .post('/api/v1/hostels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Attar Hostel',
        code: 'att',
        genderType: Gender.MALE,
      })
      .expect(201);

    const attarId = hostelRes.body.data.id as string;
    expect(hostelRes.body.data.code).toBe('ATT');

    // Duplicate hostel code -> 409 HOSTEL_CODE_CONFLICT
    const dupHostelRes = await request(app.getHttpServer())
      .post('/api/v1/hostels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Attar Hostel Duplicate',
        code: 'ATT',
        genderType: Gender.MALE,
      })
      .expect(409);
    expect(dupHostelRes.body.error.code).toBe('HOSTEL_CODE_CONFLICT');

    // Manager attempting to create/edit structure -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post('/api/v1/hostels')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ name: 'Razi Hostel', code: 'RAZ', genderType: Gender.MALE })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/hostels/${attarId}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ name: 'Renamed' })
      .expect(403);

    // Create floor -> 201 + duplicate 409
    const floorRes = await request(app.getHttpServer())
      .post(`/api/v1/hostels/${attarId}/floors`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ floorNumber: 1, label: 'First Floor' })
      .expect(201);
    const floorId = floorRes.body.data.id as string;

    const dupFloorRes = await request(app.getHttpServer())
      .post(`/api/v1/hostels/${attarId}/floors`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ floorNumber: 1, label: 'Duplicate' })
      .expect(409);
    expect(dupFloorRes.body.error.code).toBe('FLOOR_NUMBER_CONFLICT');

    await request(app.getHttpServer())
      .post(`/api/v1/hostels/${attarId}/floors`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ floorNumber: 2, label: 'Second Floor' })
      .expect(403);

    // Create room with capacity=2 and autoCreateBeds=false, then add 2 beds + test 3rd bed ROOM_AT_CAPACITY
    const roomManualRes = await request(app.getHttpServer())
      .post(`/api/v1/floors/${floorId}/rooms`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        capacity: 2,
        autoCreateBeds: false,
      })
      .expect(201);
    const manualRoomId = roomManualRes.body.data.id as string;
    expect(roomManualRes.body.data.beds).toEqual([]);

    await request(app.getHttpServer())
      .post(`/api/v1/rooms/${manualRoomId}/beds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ bedLabel: 'A' })
      .expect(201);

    // Duplicate bed label -> 409 BED_LABEL_CONFLICT
    const dupBedRes = await request(app.getHttpServer())
      .post(`/api/v1/rooms/${manualRoomId}/beds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ bedLabel: 'a' })
      .expect(409);
    expect(dupBedRes.body.error.code).toBe('BED_LABEL_CONFLICT');

    await request(app.getHttpServer())
      .post(`/api/v1/rooms/${manualRoomId}/beds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ bedLabel: 'B' })
      .expect(201);

    // Exceed capacity -> 409 ROOM_AT_CAPACITY
    const capRes = await request(app.getHttpServer())
      .post(`/api/v1/rooms/${manualRoomId}/beds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ bedLabel: 'C' })
      .expect(409);
    expect(capRes.body.error.code).toBe('ROOM_AT_CAPACITY');

    // Auto-create beds room -> 201 with A, B beds
    const autoRoomRes = await request(app.getHttpServer())
      .post(`/api/v1/floors/${floorId}/rooms`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roomNumber: '102',
        roomType: RoomType.DOUBLE,
        capacity: 2,
      })
      .expect(201);
    expect(autoRoomRes.body.data.beds.map((b: { bedLabel: string }) => b.bedLabel)).toEqual(['A', 'B']);

    // Duplicate room number -> 409 ROOM_NUMBER_CONFLICT
    const dupRoomRes = await request(app.getHttpServer())
      .post(`/api/v1/floors/${floorId}/rooms`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roomNumber: '102',
        roomType: RoomType.DOUBLE,
        capacity: 2,
      })
      .expect(409);
    expect(dupRoomRes.body.error.code).toBe('ROOM_NUMBER_CONFLICT');

    // Manager cannot create/edit room or bed
    await request(app.getHttpServer())
      .post(`/api/v1/floors/${floorId}/rooms`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ roomNumber: '103', roomType: RoomType.SINGLE, capacity: 1 })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/rooms/${manualRoomId}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ status: RoomStatus.MAINTENANCE })
      .expect(403);
  });

  it('2. Hostel Scope: Manager Zakariya accesses Zakariya structure & pending allocations, denied on Hajveri', async () => {
    const mgrZakToken = await loginToken('mgr.zakariya');

    const hostelsRes = await request(app.getHttpServer())
      .get('/api/v1/hostels')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);
    expect(hostelsRes.body.data).toHaveLength(1);
    expect(hostelsRes.body.data[0].id).toBe(state.hostelZak.id);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${state.hostelZak.id}/structure`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${state.hostelZak.id}/pending-allocations`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${state.hostelHaj.id}/structure`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/hostels/${state.hostelHaj.id}/pending-allocations`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/allocations?hostelId=${state.hostelHaj.id}`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(403);
  });

  it('3. Pending Allocation & Transactional Bed Assignment + Double-Booking Prevention + My Room', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const studentBToken = await loginToken('401002');

    // Admin assigns Student B to Hajveri -> appears in Hajveri pending allocations
    await request(app.getHttpServer())
      .post(`/api/v1/hostels/${state.hostelHaj.id}/assign-student`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: state.studentB.id, reason: 'Assigned to Hajveri' })
      .expect(200);

    const pendingRes = await request(app.getHttpServer())
      .get(`/api/v1/hostels/${state.hostelHaj.id}/pending-allocations`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(200);

    const pendingIds = (pendingRes.body.data as Array<{ studentId: string }>).map(
      (s) => s.studentId,
    );
    expect(pendingIds).toContain(state.studentB.id);

    // Student B My Room while PENDING_ALLOCATION -> currentAllocation: null + Hajveri manager contact
    const pendingRoomRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/room')
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(200);
    expect(pendingRoomRes.body.data.residencyStatus).toBe(
      ResidencyStatus.PENDING_ALLOCATION,
    );
    expect(pendingRoomRes.body.data.currentAllocation).toBeNull();
    expect(pendingRoomRes.body.data.managerContacts).toEqual([
      {
        fullName: 'Hajveri Hostel Manager',
        staffTitle: StaffTitle.MANAGER,
        phone: '+92-300-0000102',
        email: 'mgr.hajveri.synthetic@example.edu.pk',
      },
    ]);

    // Admin attempting POST /allocations -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: state.studentB.id, bedId: state.hajBedA.id })
      .expect(403);

    // Manager Zakariya attempting to allocate Student B (Hajveri) to Zakariya or Hajveri bed -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ studentId: state.studentB.id, bedId: state.zakBedA.id })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ studentId: state.studentB.id, bedId: state.hajBedA.id })
      .expect(403);

    // Manager Hajveri allocates Student B to Hajveri Room 101 Bed A -> 201
    const allocRes = await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({
        studentId: state.studentB.id,
        bedId: state.hajBedA.id,
        remarks: 'Initial semester allocation',
      })
      .expect(201);
    expect(allocRes.body.data.isActive).toBe(true);

    // Student B profile now populates hostel.roomAllocation
    const profileRes = await request(app.getHttpServer())
      .get('/api/v1/students/me')
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(200);
    expect(profileRes.body.data.residencyStatus).toBe(ResidencyStatus.ACTIVE);
    expect(profileRes.body.data.hostel.roomAllocation).toEqual({
      allocationId: allocRes.body.data.id,
      floorNumber: 1,
      floorLabel: 'First Floor',
      roomNumber: '101',
      roomType: RoomType.DOUBLE,
      bedLabel: 'A',
      allocatedAt: expect.any(String),
    });

    // Student B My Room returns Room 101 Bed A + Hajveri manager contact
    const activeRoomRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/room')
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(200);
    expect(activeRoomRes.body.data.currentAllocation).toMatchObject({
      allocationId: allocRes.body.data.id,
      roomNumber: '101',
      bedLabel: 'A',
      roommates: [],
    });

    // Double-booking Bed A with Student C -> 409
    const dupBedAllocRes = await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ studentId: state.studentC.id, bedId: state.hajBedA.id })
      .expect(409);
    expect(dupBedAllocRes.body.error.code).toBe('BED_ALREADY_OCCUPIED');

    // Allocating Student B to Bed B while already active -> 409
    const dupStudentAllocRes = await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ studentId: state.studentB.id, bedId: state.hajBedB.id })
      .expect(409);
    expect(dupStudentAllocRes.body.error.code).toBe(
      'STUDENT_ALREADY_ALLOCATED',
    );
  });

  it('4. Release, Hostel Transfer & Append-Only Audit Trail', async () => {
    const adminToken = await loginToken('admin.hms');
    const mgrZakToken = await loginToken('mgr.zakariya');
    const mgrHajToken = await loginToken('mgr.hajveri');
    const studentBToken = await loginToken('401002');

    // Find Student B active allocation via GET /allocations
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/allocations?studentId=${state.studentB.id}&isActive=true`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(200);
    const allocBId = listRes.body.data[0].id as string;

    // Release Student B allocation -> 200
    const releaseRes = await request(app.getHttpServer())
      .post(`/api/v1/allocations/${allocBId}/release`)
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .send({ releaseReason: 'SEMESTER_CHECKOUT' })
      .expect(200);
    expect(releaseRes.body.data.isActive).toBe(false);

    // Student B My Room shows currentAllocation=null & released entry in allocationHistory
    const postReleaseRoomRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/room')
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(200);
    expect(postReleaseRoomRes.body.data.currentAllocation).toBeNull();
    expect(postReleaseRoomRes.body.data.allocationHistory).toHaveLength(1);
    expect(
      postReleaseRoomRes.body.data.allocationHistory[0].releaseReason,
    ).toBe('SEMESTER_CHECKOUT');

    // Allocate Student A in Zakariya, then Admin transfers Student A to Hajveri -> prior allocation closes with HOSTEL_TRANSFER & old bed becomes AVAILABLE
    await request(app.getHttpServer())
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .send({ studentId: state.studentA.id, bedId: state.zakBedA.id })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/hostels/${state.hostelHaj.id}/assign-student`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: state.studentA.id, reason: 'Approved transfer' })
      .expect(200);

    const zakStructureRes = await request(app.getHttpServer())
      .get(`/api/v1/hostels/${state.hostelZak.id}/structure`)
      .set('Authorization', `Bearer ${mgrZakToken}`)
      .expect(200);
    const zakRoom101Beds = zakStructureRes.body.data.floors[0].rooms[0]
      .beds as Array<{ id: string; status: BedStatus; activeOccupant: unknown }>;
    const zakBedAfterTransfer = zakRoom101Beds.find(
      (b) => b.id === state.zakBedA.id,
    );
    expect(zakBedAfterTransfer?.status).toBe(BedStatus.AVAILABLE);
    expect(zakBedAfterTransfer?.activeOccupant).toBeNull();

    // Audit Logs: Manager -> 403 FORBIDDEN; Admin -> 200 with expected actions
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${mgrHajToken}`)
      .expect(403);

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=100')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const actions = new Set(
      (auditRes.body.data as Array<{ action: string }>).map((a) => a.action),
    );
    expect(actions.has(AuditAction.HOSTEL_CREATED)).toBe(true);
    expect(actions.has(AuditAction.FLOOR_CREATED)).toBe(true);
    expect(actions.has(AuditAction.ROOM_CREATED)).toBe(true);
    expect(actions.has(AuditAction.BED_CREATED)).toBe(true);
    expect(actions.has(AuditAction.STUDENT_HOSTEL_ASSIGNED)).toBe(true);
    expect(actions.has(AuditAction.ROOM_BED_ALLOCATED)).toBe(true);
    expect(actions.has(AuditAction.ROOM_BED_RELEASED)).toBe(true);
    expect(JSON.stringify(auditRes.body)).not.toContain('passwordHash');
  });
});
