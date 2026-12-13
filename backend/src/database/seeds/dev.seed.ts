import * as bcrypt from 'bcryptjs';
import { getZonedDateAndMinutes } from '../../attendance/utils/attendance-time.util';
import { AuditLog } from '../../audit/entities/audit-log.entity';
import {
  AccountStatus,
  AuditAction,
  AuditResult,
  BedStatus,
  Gender,
  LeaveCancellationStatus,
  LeaveReturnStatus,
  LeaveStatus,
  ResidencyStatus,
  RoomStatus,
  RoomType,
  StaffTitle,
  UserRole,
} from '../../common/constants/enums';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { LeaveRequest } from '../../leaves/entities/leave-request.entity';
import { Bed } from '../../rooms/entities/bed.entity';
import { Floor } from '../../rooms/entities/floor.entity';
import { RoomAllocation } from '../../rooms/entities/room-allocation.entity';
import { Room } from '../../rooms/entities/room.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';
import { AppDataSource } from '../data-source';

async function seed() {
  await AppDataSource.initialize();
  console.log('Connected to database for synthetic seeding...');

  const hostelRepo = AppDataSource.getRepository(Hostel);
  const userRepo = AppDataSource.getRepository(User);
  const studentRepo = AppDataSource.getRepository(Student);
  const floorRepo = AppDataSource.getRepository(Floor);
  const roomRepo = AppDataSource.getRepository(Room);
  const bedRepo = AppDataSource.getRepository(Bed);
  const allocationRepo = AppDataSource.getRepository(RoomAllocation);
  const auditRepo = AppDataSource.getRepository(AuditLog);
  const leaveRepo = AppDataSource.getRepository(LeaveRequest);

  // 1. Seed Hostels (idempotent)
  const ensureHostel = async (name: string, code: string, genderType: Gender) => {
    let hostel = await hostelRepo.findOne({ where: { code } });
    if (!hostel) {
      hostel = hostelRepo.create({ name, code, genderType, isActive: true });
      hostel = await hostelRepo.save(hostel);
    }
    return hostel;
  };

  const zakariya = await ensureHostel('Zakariya Hostel', 'ZAK', Gender.MALE);
  const hajveri = await ensureHostel('Hajveri Hostel', 'HAJ', Gender.MALE);

  const devPasswordHash = await bcrypt.hash('Password123!', 12);

  // 2. Seed Users (idempotent)
  const ensureUser = async (payload: {
    identifier: string;
    fullName: string;
    phone?: string | null;
    email?: string | null;
    role: UserRole;
    staffTitle: StaffTitle | null;
    assignedHostelId: string | null;
  }) => {
    let user = await userRepo.findOne({ where: { identifier: payload.identifier } });
    if (!user) {
      user = userRepo.create({
        ...payload,
        phone: payload.phone ?? null,
        email: payload.email ?? null,
        passwordHash: devPasswordHash,
        status: AccountStatus.ACTIVE,
      });
      user = await userRepo.save(user);
    } else if (
      (payload.phone && !user.phone) ||
      (payload.email && !user.email)
    ) {
      user.phone = user.phone ?? payload.phone ?? null;
      user.email = user.email ?? payload.email ?? null;
      user = await userRepo.save(user);
    }
    return user;
  };

  const adminUser = await ensureUser({
    identifier: 'admin.hms',
    fullName: 'System Administrator',
    phone: '+92-300-0000100',
    email: 'admin.hms.synthetic@example.edu.pk',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
  });

  const mgrZakariya = await ensureUser({
    identifier: 'mgr.zakariya',
    fullName: 'Zakariya Hostel Manager',
    phone: '+92-300-0000101',
    email: 'mgr.zakariya.synthetic@example.edu.pk',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: zakariya.id,
  });

  await ensureUser({
    identifier: 'mgr.hajveri',
    fullName: 'Hajveri Hostel Manager',
    phone: '+92-300-0000102',
    email: 'mgr.hajveri.synthetic@example.edu.pk',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: hajveri.id,
  });

  const studentAUser = await ensureUser({
    identifier: '401001',
    fullName: 'Ahmed Raza',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: zakariya.id,
  });

  const studentBUser = await ensureUser({
    identifier: '401002',
    fullName: 'Bilal Khan',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: hajveri.id,
  });

  // 3. Seed Student Profiles (idempotent)
  const ensureStudent = async (payload: Partial<Student> & { cmsId: string }) => {
    let student = await studentRepo.findOne({ where: { cmsId: payload.cmsId } });
    if (!student) {
      student = studentRepo.create(payload);
      student = await studentRepo.save(student);
    }
    return student;
  };

  const studentA = await ensureStudent({
    userId: studentAUser.id,
    hostelId: zakariya.id,
    cmsId: '401001',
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
  });

  const studentB = await ensureStudent({
    userId: studentBUser.id,
    hostelId: hajveri.id,
    cmsId: '401002',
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
  });

  // 4. Seed Physical Structure (Floors, Rooms, Beds) (idempotent)
  const ensureFloor = async (
    hostelId: string,
    floorNumber: number,
    label: string,
  ) => {
    let floor = await floorRepo.findOne({ where: { hostelId, floorNumber } });
    if (!floor) {
      floor = floorRepo.create({ hostelId, floorNumber, label, isActive: true });
      floor = await floorRepo.save(floor);
    }
    return floor;
  };

  const ensureRoom = async (
    hostelId: string,
    floorId: string,
    roomNumber: string,
    roomType: RoomType,
    capacity: number,
  ) => {
    let room = await roomRepo.findOne({ where: { hostelId, roomNumber } });
    if (!room) {
      room = roomRepo.create({
        hostelId,
        floorId,
        roomNumber,
        roomType,
        capacity,
        status: RoomStatus.AVAILABLE,
      });
      room = await roomRepo.save(room);
    }
    return room;
  };

  const ensureBed = async (
    hostelId: string,
    roomId: string,
    bedLabel: string,
    status: BedStatus,
  ) => {
    let bed = await bedRepo.findOne({ where: { roomId, bedLabel } });
    if (!bed) {
      bed = bedRepo.create({ hostelId, roomId, bedLabel, status });
      bed = await bedRepo.save(bed);
    }
    return bed;
  };

  const zakFloor1 = await ensureFloor(zakariya.id, 1, 'First Floor');
  const zakRoom101 = await ensureRoom(
    zakariya.id,
    zakFloor1.id,
    '101',
    RoomType.DOUBLE,
    2,
  );
  const zakRoom101BedA = await ensureBed(
    zakariya.id,
    zakRoom101.id,
    'A',
    BedStatus.OCCUPIED,
  );
  await ensureBed(zakariya.id, zakRoom101.id, 'B', BedStatus.AVAILABLE);

  const zakRoom102 = await ensureRoom(
    zakariya.id,
    zakFloor1.id,
    '102',
    RoomType.DOUBLE,
    2,
  );
  await ensureBed(zakariya.id, zakRoom102.id, 'A', BedStatus.AVAILABLE);
  await ensureBed(zakariya.id, zakRoom102.id, 'B', BedStatus.AVAILABLE);

  const hajFloor1 = await ensureFloor(hajveri.id, 1, 'First Floor');
  const hajRoom101 = await ensureRoom(
    hajveri.id,
    hajFloor1.id,
    '101',
    RoomType.DOUBLE,
    2,
  );
  await ensureBed(hajveri.id, hajRoom101.id, 'A', BedStatus.AVAILABLE);
  await ensureBed(hajveri.id, hajRoom101.id, 'B', BedStatus.AVAILABLE);

  // 5. Seed Active Room Allocation for Student A only (Student B remains PENDING_ALLOCATION)
  let studentAAllocation = await allocationRepo.findOne({
    where: { studentId: studentA.id, isActive: true },
  });

  if (!studentAAllocation) {
    studentAAllocation = allocationRepo.create({
      studentId: studentA.id,
      hostelId: zakariya.id,
      floorId: zakFloor1.id,
      roomId: zakRoom101.id,
      bedId: zakRoom101BedA.id,
      allocatedByUserId: mgrZakariya.id,
      isActive: true,
      remarks: 'Synthetic seed allocation for Student A',
    });
    studentAAllocation = await allocationRepo.save(studentAAllocation);
  }

  // 6. Seed Initial Audit Log Entry for Student A Allocation (idempotent)
  const existingAudit = await auditRepo.findOne({
    where: {
      action: AuditAction.ROOM_BED_ALLOCATED,
      entityType: 'room_allocations',
      entityId: studentAAllocation.id,
    },
  });

  if (!existingAudit) {
    await auditRepo.save(
      auditRepo.create({
        actorUserId: mgrZakariya.id,
        actorRole: UserRole.HOSTEL_MANAGER,
        action: AuditAction.ROOM_BED_ALLOCATED,
        entityType: 'room_allocations',
        entityId: studentAAllocation.id,
        hostelId: zakariya.id,
        previousValues: null,
        newValues: {
          studentId: studentA.id,
          roomId: zakRoom101.id,
          bedId: zakRoom101BedA.id,
          bedLabel: 'A',
          roomNumber: '101',
        },
        reason: 'Synthetic initial room allocation seed',
        result: AuditResult.SUCCESS,
      }),
    );
  }

  // 7. Seed Synthetic NUST H-12 Rectangular Hostel Geofences (idempotent)
  const ensureGeofence = async (
    hostelId: string,
    coordinates: number[][][],
  ) => {
    const geoJson = JSON.stringify({ type: 'Polygon', coordinates });
    await AppDataSource.query(
      `
      INSERT INTO "hostel_geofences" ("hostel_id", "boundary", "is_active", "updated_by_user_id")
      VALUES ($1, ST_SetSRID(ST_GeomFromGeoJSON($2), 4326), true, $3)
      ON CONFLICT ("hostel_id") DO NOTHING;
      `,
      [hostelId, geoJson, adminUser.id],
    );
  };

  await ensureGeofence(zakariya.id, [
    [
      [72.989, 33.6415],
      [72.991, 33.6415],
      [72.991, 33.643],
      [72.989, 33.643],
      [72.989, 33.6415],
    ],
  ]);

  await ensureGeofence(hajveri.id, [
    [
      [72.992, 33.6415],
      [72.994, 33.6415],
      [72.994, 33.643],
      [72.992, 33.643],
      [72.992, 33.6415],
    ],
  ]);

  // 8. Seed Synthetic Leave Requests (idempotent)
  const { year: pktY, month: pktM, day: pktD } = getZonedDateAndMinutes(
    'Asia/Karachi',
  );
  const pktDatePlusDays = (daysOffset: number, timeStr: string): Date => {
    const dt = new Date(Date.UTC(pktY, pktM - 1, pktD + daysOffset));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return new Date(`${y}-${m}-${d}T${timeStr}+05:00`);
  };

  const existingLeave1 = await leaveRepo.findOne({
    where: { referenceCode: 'LV-2026-0001' },
  });
  if (!existingLeave1) {
    await leaveRepo.save(
      leaveRepo.create({
        referenceCode: 'LV-2026-0001',
        studentId: studentA.id,
        hostelId: zakariya.id,
        departureAt: pktDatePlusDays(2, '10:00:00'),
        expectedReturnAt: pktDatePlusDays(7, '18:00:00'),
        destination: 'Lahore',
        reason: 'Synthetic family event (pre-departure approved leave)',
        status: LeaveStatus.APPROVED,
        returnStatus: LeaveReturnStatus.AWAITING_RETURN,
        cancellationStatus: LeaveCancellationStatus.NONE,
        decidedByUserId: mgrZakariya.id,
        decidedAt: new Date(),
        managerRemarks: 'Approved via synthetic seed',
      }),
    );
  }

  const existingLeave2 = await leaveRepo.findOne({
    where: { referenceCode: 'LV-2026-0002' },
  });
  if (!existingLeave2) {
    await leaveRepo.save(
      leaveRepo.create({
        referenceCode: 'LV-2026-0002',
        studentId: studentB.id,
        hostelId: hajveri.id,
        departureAt: pktDatePlusDays(3, '09:00:00'),
        expectedReturnAt: pktDatePlusDays(6, '20:00:00'),
        destination: 'Rawalpindi',
        reason: 'Synthetic weekend home visit (pending manager decision)',
        status: LeaveStatus.PENDING,
        returnStatus: LeaveReturnStatus.NOT_APPLICABLE,
        cancellationStatus: LeaveCancellationStatus.NONE,
      }),
    );
  }

  console.log('\nSynthetic seed complete! Dev password for all accounts: Password123!');
  console.table([
    { role: 'SYSTEM_ADMIN', identifier: 'admin.hms', hostel: 'ALL', studentId: '-', allocation: '-' },
    { role: 'HOSTEL_MANAGER', identifier: 'mgr.zakariya', hostel: 'Zakariya', studentId: '-', allocation: '-' },
    { role: 'HOSTEL_MANAGER', identifier: 'mgr.hajveri', hostel: 'Hajveri', studentId: '-', allocation: '-' },
    { role: 'STUDENT', identifier: '401001', hostel: 'Zakariya', studentId: studentA.id, allocation: 'Room 101 / Bed A' },
    { role: 'STUDENT', identifier: '401002', hostel: 'Hajveri', studentId: studentB.id, allocation: 'PENDING_ALLOCATION' },
  ]);

  await AppDataSource.destroy();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  if (AppDataSource.isInitialized) {
    await AppDataSource.destroy();
  }
  process.exit(1);
});
