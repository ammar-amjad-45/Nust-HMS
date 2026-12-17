import * as bcrypt from 'bcryptjs';
import { getZonedDateAndMinutes } from '../../attendance/utils/attendance-time.util';
import { loadHostelGeofenceSeeds } from './load-hostel-geofences.util';
import { AuditLog } from '../../audit/entities/audit-log.entity';
import {
  AccountStatus,
  AnnouncementPriority,
  AnnouncementScope,
  AuditAction,
  AuditResult,
  BedStatus,
  ComplaintCategory,
  ComplaintStatus,
  DayOfWeek,
  Gender,
  InvoiceStatus,
  LateFineMode,
  LeaveCancellationStatus,
  LeaveReturnStatus,
  LeaveStatus,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  MealType,
  MessFeedbackCategory,
  MessFeedbackStatus,
  NotificationType,
  ResidencyStatus,
  RoomStatus,
  RoomType,
  SemesterFreezeStatus,
  StaffTitle,
  UserRole,
  VehicleStatus,
  VehicleType,
  VisitorRequestStatus,
} from '../../common/constants/enums';
import { Announcement } from '../../announcements/entities/announcement.entity';
import { SemesterFreezeRequest } from '../../clearance/entities/semester-freeze-request.entity';
import { Complaint } from '../../complaints/entities/complaint.entity';
import { Hostel } from '../../hostels/entities/hostel.entity';
import { LeaveRequest } from '../../leaves/entities/leave-request.entity';
import { getEligibleMessOffDates } from '../../leaves/utils/mess-off-calculator.util';
import { MaintenanceStatusHistory } from '../../maintenance/entities/maintenance-status-history.entity';
import { MaintenanceRequest } from '../../maintenance/entities/maintenance-request.entity';
import { MessFeedback } from '../../mess/entities/mess-feedback.entity';
import { MessInvoice } from '../../mess/entities/mess-invoice.entity';
import { MessMenu } from '../../mess/entities/mess-menu.entity';
import { calculateInvoiceAmounts } from '../../mess/utils/money-billing.util';
import { Notification } from '../../notifications/entities/notification.entity';
import { Bed } from '../../rooms/entities/bed.entity';
import { Floor } from '../../rooms/entities/floor.entity';
import { RoomAllocation } from '../../rooms/entities/room-allocation.entity';
import { Room } from '../../rooms/entities/room.entity';
import { Student } from '../../students/entities/student.entity';
import { User } from '../../users/entities/user.entity';
import { VehicleRegistration } from '../../vehicles/entities/vehicle-registration.entity';
import { VisitorRequest } from '../../visitors/entities/visitor-request.entity';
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
  const menuRepo = AppDataSource.getRepository(MessMenu);
  const feedbackRepo = AppDataSource.getRepository(MessFeedback);
  const invoiceRepo = AppDataSource.getRepository(MessInvoice);
  const maintenanceRepo = AppDataSource.getRepository(MaintenanceRequest);
  const maintenanceHistoryRepo = AppDataSource.getRepository(
    MaintenanceStatusHistory,
  );
  const visitorRepo = AppDataSource.getRepository(VisitorRequest);
  const vehicleRepo = AppDataSource.getRepository(VehicleRegistration);
  const complaintRepo = AppDataSource.getRepository(Complaint);
  const announcementRepo = AppDataSource.getRepository(Announcement);
  const notificationRepo = AppDataSource.getRepository(Notification);
  const freezeRepo = AppDataSource.getRepository(SemesterFreezeRequest);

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
    confidentialComplaintsAuthorized?: boolean;
  }) => {
    let user = await userRepo.findOne({ where: { identifier: payload.identifier } });
    if (!user) {
      user = userRepo.create({
        ...payload,
        phone: payload.phone ?? null,
        email: payload.email ?? null,
        confidentialComplaintsAuthorized:
          payload.confidentialComplaintsAuthorized ?? false,
        passwordHash: devPasswordHash,
        status: AccountStatus.ACTIVE,
      });
      user = await userRepo.save(user);
    } else if (
      (payload.phone && !user.phone) ||
      (payload.email && !user.email) ||
      (payload.confidentialComplaintsAuthorized &&
        !user.confidentialComplaintsAuthorized)
    ) {
      user.phone = user.phone ?? payload.phone ?? null;
      user.email = user.email ?? payload.email ?? null;
      if (payload.confidentialComplaintsAuthorized) {
        user.confidentialComplaintsAuthorized = true;
      }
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
    confidentialComplaintsAuthorized: true,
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

  // 7. Seed Real NUST H-12 Hostel Geofences from hostel-geofences.geojson (idempotent upsert)
  const upsertGeofence = async (
    hostelId: string,
    geometry: { type: 'Polygon'; coordinates: number[][][] },
    label: string,
  ) => {
    const geoJson = JSON.stringify(geometry);
    const validationRows = await AppDataSource.query<
      Array<{ is_valid: boolean }>
    >(
      `
      SELECT ST_IsValid(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))) AS "is_valid";
      `,
      [geoJson],
    );
    if (!validationRows[0]?.is_valid) {
      throw new Error(`Invalid PostGIS geometry for hostel "${label}"`);
    }

    await AppDataSource.query(
      `
      INSERT INTO "hostel_geofences" ("hostel_id", "boundary", "is_active", "updated_by_user_id")
      VALUES (
        $1,
        ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))::geometry(Polygon, 4326),
        true,
        $3
      )
      ON CONFLICT ("hostel_id")
      DO UPDATE SET
        "boundary" = EXCLUDED."boundary",
        "is_active" = true,
        "updated_by_user_id" = EXCLUDED."updated_by_user_id",
        "updated_at" = now();
      `,
      [hostelId, geoJson, adminUser.id],
    );
  };

  const hostelIdByCode: Record<'ZAK' | 'HAJ', string> = {
    ZAK: zakariya.id,
    HAJ: hajveri.id,
  };
  const geofenceSeeds = loadHostelGeofenceSeeds();
  for (const geofenceSeed of geofenceSeeds) {
    await upsertGeofence(
      hostelIdByCode[geofenceSeed.hostelCode],
      geofenceSeed.geometry,
      geofenceSeed.sourceName,
    );
  }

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

  // 9. Seed 7-Day Weekly Mess Menu for Zakariya & Hajveri (idempotent)
  const weeklyTemplate: Record<
    DayOfWeek,
    Record<MealType, { startTime: string; endTime: string; items: string[] }>
  > = {
    [DayOfWeek.MONDAY]: {
      [MealType.BREAKFAST]: { startTime: '07:30', endTime: '09:30', items: ['Paratha', 'Fried Egg', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:00', endTime: '14:30', items: ['Daal Chawal', 'Kachumber Salad'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Chicken Karahi', 'Roti', 'Raita'] },
    },
    [DayOfWeek.TUESDAY]: {
      [MealType.BREAKFAST]: { startTime: '07:30', endTime: '09:30', items: ['Aloo Paratha', 'Yogurt', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:00', endTime: '14:30', items: ['Chana Pulao', 'Mint Raita'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Aloo Gosht', 'Tandoori Roti'] },
    },
    [DayOfWeek.WEDNESDAY]: {
      [MealType.BREAKFAST]: { startTime: '07:30', endTime: '09:30', items: ['Bread', 'Jam', 'Boiled Egg', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:00', endTime: '14:30', items: ['Rajma Masala', 'Steamed Rice'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Chicken Biryani', 'Raita', 'Kheer'] },
    },
    [DayOfWeek.THURSDAY]: {
      [MealType.BREAKFAST]: { startTime: '07:30', endTime: '09:30', items: ['Paratha', 'Omelette', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:00', endTime: '14:30', items: ['Mix Vegetable', 'Roti'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Daal Makhani', 'Chapati', 'Salad'] },
    },
    [DayOfWeek.FRIDAY]: {
      [MealType.BREAKFAST]: { startTime: '07:30', endTime: '09:30', items: ['Naan', 'Chana', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:30', endTime: '15:00', items: ['Mutton Pulao', 'Shami Kabab', 'Raita'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Chicken Qorma', 'Naan'] },
    },
    [DayOfWeek.SATURDAY]: {
      [MealType.BREAKFAST]: { startTime: '08:00', endTime: '10:00', items: ['Paratha', 'Scrambled Egg', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:00', endTime: '14:30', items: ['Kari Pakora', 'Boiled Rice'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Chicken Tikka', 'Paratha', 'Chutney'] },
    },
    [DayOfWeek.SUNDAY]: {
      [MealType.BREAKFAST]: { startTime: '08:30', endTime: '10:30', items: ['Halwa Puri', 'Chana Masala', 'Tea'] },
      [MealType.LUNCH]: { startTime: '13:00', endTime: '14:30', items: ['Aloo Matar', 'Roti'] },
      [MealType.DINNER]: { startTime: '19:30', endTime: '21:30', items: ['Chicken Haleem', 'Naan', 'Lemon & Ginger'] },
    },
  };

  for (const hostel of [zakariya, hajveri]) {
    for (const dayOfWeek of Object.values(DayOfWeek)) {
      for (const mealType of Object.values(MealType)) {
        const existingSlot = await menuRepo.findOne({
          where: { hostelId: hostel.id, dayOfWeek, mealType },
        });
        if (!existingSlot) {
          const tpl = weeklyTemplate[dayOfWeek][mealType];
          await menuRepo.save(
            menuRepo.create({
              hostelId: hostel.id,
              dayOfWeek,
              mealType,
              startTime: tpl.startTime,
              endTime: tpl.endTime,
              items: tpl.items,
              notes: `${hostel.code} standard synthetic menu`,
              updatedByUserId: adminUser.id,
            }),
          );
        }
      }
    }
  }

  // 10. Seed 1 Sample Mess Feedback for Student A (idempotent)
  const existingFeedback = await feedbackRepo.findOne({
    where: { studentId: studentA.id },
  });
  if (!existingFeedback) {
    const todayPktStr = `${pktY}-${String(pktM).padStart(2, '0')}-${String(pktD).padStart(2, '0')}`;
    await feedbackRepo.save(
      feedbackRepo.create({
        studentId: studentA.id,
        hostelId: zakariya.id,
        mealDate: todayPktStr,
        mealType: MealType.DINNER,
        category: MessFeedbackCategory.FOOD_QUALITY,
        rating: 4,
        comment: 'Synthetic sample feedback: good food quality and hygiene.',
        status: MessFeedbackStatus.SUBMITTED,
      }),
    );
  }

  // 11. Seed 1 UNPAID sample MessInvoice for Student A (401001) for 2026-12 (idempotent)
  const existingInvoice = await invoiceRepo.findOne({
    where: { studentId: studentA.id, billingMonth: '2026-12' },
  });
  if (!existingInvoice) {
    const approvedLeaves = await leaveRepo.find({
      where: { studentId: studentA.id, status: LeaveStatus.APPROVED },
    });
    const datesSet = new Set<string>();
    for (const leave of approvedLeaves) {
      for (const d of getEligibleMessOffDates(
        leave.departureAt,
        leave.actualReturnAt ?? leave.expectedReturnAt,
        'Asia/Karachi',
      )) {
        if (d.startsWith('2026-12-')) {
          datesSet.add(d);
        }
      }
    }
    const eligibleMessOffDays = Math.min(12, datesSet.size);
    const amounts = calculateInvoiceAmounts({
      monthlyRatePkr: '20700.00',
      referenceDaysPerMonth: 31,
      eligibleMessOffDays,
      refundableSecurityPkr: '0.00',
    });

    await invoiceRepo.save(
      invoiceRepo.create({
        challanNumber: 'CH-202612-0001',
        oneBillReference: '10012026120001',
        studentId: studentA.id,
        hostelId: zakariya.id,
        billingMonth: '2026-12',
        issueDate: '2026-12-01',
        dueDate: '2026-12-25',
        daysInMonth: 31,
        monthlyRateSnapshot: amounts.monthlyRatePkr,
        dailyRateSnapshot: amounts.dailyRatePkr,
        eligibleMessOffDays,
        messOffDeduction: amounts.messOffDeductionPkr,
        refundableSecurity: amounts.refundableSecurityPkr,
        baseMessAmount: amounts.baseMessAmountPkr,
        adjustmentsTotal: '0.00',
        lateFineScheduleSnapshot: {
          mode: LateFineMode.REPLACEMENT,
          stages: [
            { stage: 1, daysAfterDueDate: 1, percentage: 5 },
            { stage: 2, daysAfterDueDate: 10, percentage: 10 },
            { stage: 3, daysAfterDueDate: 20, percentage: 15 },
          ],
        },
        lateFineApplied: '0.00',
        totalPayable: amounts.totalPayablePkr,
        status: InvoiceStatus.UNPAID,
        roomNumberSnapshot: '101',
        hasAttendanceDiscrepancy: false,
        discrepancyCount: 0,
        generatedByUserId: adminUser.id,
      }),
    );
  }

  // 12. Seed 1 PENDING Maintenance Request (MT-2026-0001) + initial history (idempotent)
  const existingMaint = await maintenanceRepo.findOne({
    where: { referenceCode: 'MT-2026-0001' },
  });
  if (!existingMaint) {
    const savedMaint = await maintenanceRepo.save(
      maintenanceRepo.create({
        referenceCode: 'MT-2026-0001',
        studentId: studentA.id,
        hostelId: zakariya.id,
        roomId: zakRoom101.id,
        category: MaintenanceCategory.ELECTRICAL,
        priority: MaintenancePriority.MEDIUM,
        locationDescription: 'Room 101 - Study Desk Socket',
        description:
          'Synthetic sample maintenance request: power outlet sparks intermittently.',
        photoUrls: [],
        status: MaintenanceStatus.PENDING,
        studentResolutionConfirmed: false,
        reopenCount: 0,
      }),
    );
    await maintenanceHistoryRepo.save(
      maintenanceHistoryRepo.create({
        maintenanceRequestId: savedMaint.id,
        changedByUserId: studentA.userId,
        previousStatus: null,
        newStatus: MaintenanceStatus.PENDING,
        remarks: 'Maintenance request submitted by student',
      }),
    );
  }

  // 13. Seed 1 PENDING Visitor Request (VS-2026-0001) (idempotent)
  const existingVisitor = await visitorRepo.findOne({
    where: { referenceCode: 'VS-2026-0001' },
  });
  if (!existingVisitor) {
    const tomorrow = new Date(Date.UTC(pktY, pktM - 1, pktD + 1));
    const tomorrowStr = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;
    await visitorRepo.save(
      visitorRepo.create({
        referenceCode: 'VS-2026-0001',
        studentId: studentA.id,
        hostelId: zakariya.id,
        visitorName: 'Salman Tariq',
        visitorCnic: '35202-1112223-1',
        visitorPhone: '+92-300-5551234',
        relationship: 'Brother',
        visitDate: tomorrowStr,
        expectedArrivalTime: '16:00',
        purpose: 'Delivering winter books and clothes at campus gate',
        status: VisitorRequestStatus.PENDING,
      }),
    );
  }

  // 14. Seed 1 PENDING Vehicle Registration (VH-2026-0001) (idempotent)
  const existingVehicle = await vehicleRepo.findOne({
    where: { referenceCode: 'VH-2026-0001' },
  });
  if (!existingVehicle) {
    await vehicleRepo.save(
      vehicleRepo.create({
        referenceCode: 'VH-2026-0001',
        studentId: studentA.id,
        hostelId: zakariya.id,
        registrationNumber: 'ICT-1234',
        vehicleType: VehicleType.MOTORCYCLE,
        makeModel: 'Honda CD 70 (2024)',
        colour: 'Black',
        ownershipInfo: 'Father (Tariq Mahmood) - Authorization attached',
        drivingLicenceNumber: 'ISB-DL-2025-9988',
        parkingReason: 'Daily commute between H-12 departments and hostel',
        documentUrls: [],
        status: VehicleStatus.PENDING,
      }),
    );
  }

  // 15. Seed 1 Routine Complaint (CM-2026-0001) & 1 Confidential Grievance (CM-2026-0002) (idempotent)
  const existingRoutineCm = await complaintRepo.findOne({
    where: { referenceCode: 'CM-2026-0001' },
  });
  if (!existingRoutineCm) {
    await complaintRepo.save(
      complaintRepo.create({
        referenceCode: 'CM-2026-0001',
        studentId: studentA.id,
        hostelId: zakariya.id,
        category: ComplaintCategory.CLEANLINESS,
        isConfidentialAgainstManager: false,
        subject: 'First Floor Washroom Cleanliness',
        description:
          'First floor washroom corridor requires scheduled morning cleaning.',
        attachmentUrls: [],
        status: ComplaintStatus.SUBMITTED,
      }),
    );
  }

  const existingConfCm = await complaintRepo.findOne({
    where: { referenceCode: 'CM-2026-0002' },
  });
  if (!existingConfCm) {
    await complaintRepo.save(
      complaintRepo.create({
        referenceCode: 'CM-2026-0002',
        studentId: studentA.id,
        hostelId: zakariya.id,
        category: ComplaintCategory.ADMIN_GRIEVANCE,
        isConfidentialAgainstManager: true,
        subject: 'Confidential Administrative Grievance',
        description:
          'Escalated grievance intended strictly for System Administrator review.',
        attachmentUrls: [],
        status: ComplaintStatus.SUBMITTED,
      }),
    );
  }

  // 16. Seed University-Wide & Zakariya-Specific Announcements (idempotent)
  const existingUniAnn = await announcementRepo.findOne({
    where: { title: 'Welcome to NUST HMS' },
  });
  if (!existingUniAnn) {
    await announcementRepo.save(
      announcementRepo.create({
        title: 'Welcome to NUST HMS',
        body: 'All hostel residents are requested to keep their profile details up to date and submit nightly attendance within the active window.',
        scope: AnnouncementScope.UNIVERSITY_WIDE,
        hostelId: null,
        priority: AnnouncementPriority.IMPORTANT,
        isActive: true,
        publishedAt: new Date(),
        publishedByUserId: adminUser.id,
      }),
    );
  }

  const existingZakAnn = await announcementRepo.findOne({
    where: { title: 'Zakariya Hostel Mess Timing Update' },
  });
  if (!existingZakAnn) {
    await announcementRepo.save(
      announcementRepo.create({
        title: 'Zakariya Hostel Mess Timing Update',
        body: 'Zakariya Hostel dinner hours are 19:30 to 21:30 PKT effective immediately.',
        scope: AnnouncementScope.HOSTEL_SPECIFIC,
        hostelId: zakariya.id,
        priority: AnnouncementPriority.NORMAL,
        isActive: true,
        publishedAt: new Date(),
        publishedByUserId: mgrZakariya.id,
      }),
    );
  }

  // 17. Seed 1 Unread Notification for Student A (idempotent)
  const existingNotifCount = await notificationRepo.count({
    where: { userId: studentA.userId },
  });
  if (existingNotifCount === 0) {
    await notificationRepo.save(
      notificationRepo.create({
        userId: studentA.userId,
        type: NotificationType.ANNOUNCEMENT,
        title: 'Welcome to NUST HMS',
        message:
          'New university-wide announcement published: Welcome to NUST HMS.',
        referenceType: 'Announcement',
        referenceId: null,
        isRead: false,
      }),
    );
  }

  // 18. Seed 1 PENDING_MANAGER_REVIEW Semester Freeze Request (SF-2026-0001) for Student B (401002) (idempotent)
  const existingFreeze = await freezeRepo.findOne({
    where: { referenceCode: 'SF-2026-0001' },
  });
  if (!existingFreeze) {
    await freezeRepo.save(
      freezeRepo.create({
        referenceCode: 'SF-2026-0001',
        studentId: studentB.id,
        hostelId: hajveri.id,
        leavingDate: '2026-12-22',
        expectedRejoinDate: '2027-02-15',
        reason: 'Approved academic exchange semester deferral.',
        supportingDocumentUrl: null,
        status: SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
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
