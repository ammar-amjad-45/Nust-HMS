import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import { Announcement } from '../announcements/entities/announcement.entity';
import { AttendanceAttempt } from '../attendance/entities/attendance-attempt.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import {
  getZonedDateAndMinutes,
  isWithinAttendanceWindow,
} from '../attendance/utils/attendance-time.util';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { ClearanceRequest } from '../clearance/entities/clearance-request.entity';
import { SemesterFreezeRequest } from '../clearance/entities/semester-freeze-request.entity';
import {
  AnnouncementScope,
  AttendanceAttemptOutcome,
  AttendanceStatus,
  BedStatus,
  ClearanceStatus,
  ComplaintStatus,
  InvoiceStatus,
  LateFineMode,
  LeaveCancellationStatus,
  LeaveExtensionStatus,
  LeaveReturnStatus,
  LeaveStatus,
  MaintenanceStatus,
  ResidencyStatus,
  SemesterFreezeStatus,
  VehicleStatus,
  VisitorRequestStatus,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Complaint } from '../complaints/entities/complaint.entity';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveExtension } from '../leaves/entities/leave-extension.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { MaintenanceRequest } from '../maintenance/entities/maintenance-request.entity';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import {
  LateFineScheduleSnapshot,
  evaluateLateFine,
  paisasToPkr,
  pkrToPaisas,
} from '../mess/utils/money-billing.util';
import { Notification } from '../notifications/entities/notification.entity';
import { Bed } from '../rooms/entities/bed.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { SystemConfigService } from '../system-config/system-config.service';
import { VehicleRegistration } from '../vehicles/entities/vehicle-registration.entity';
import { VisitorRequest } from '../visitors/entities/visitor-request.entity';
import {
  AdminDashboardResponseDto,
  ManagerDashboardResponseDto,
  StudentDashboardResponseDto,
  UnifiedStudentRequestItemDto,
} from './dto/dashboard.response.dto';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Room)
    private readonly roomRepo: Repository<Room>,
    @InjectRepository(Bed)
    private readonly bedRepo: Repository<Bed>,
    @InjectRepository(RoomAllocation)
    private readonly allocationRepo: Repository<RoomAllocation>,
    @InjectRepository(AttendanceRecord)
    private readonly attendanceRepo: Repository<AttendanceRecord>,
    @InjectRepository(AttendanceAttempt)
    private readonly attemptRepo: Repository<AttendanceAttempt>,
    @InjectRepository(LeaveRequest)
    private readonly leaveRepo: Repository<LeaveRequest>,
    @InjectRepository(LeaveExtension)
    private readonly leaveExtRepo: Repository<LeaveExtension>,
    @InjectRepository(MessInvoice)
    private readonly invoiceRepo: Repository<MessInvoice>,
    @InjectRepository(MaintenanceRequest)
    private readonly maintenanceRepo: Repository<MaintenanceRequest>,
    @InjectRepository(VisitorRequest)
    private readonly visitorRepo: Repository<VisitorRequest>,
    @InjectRepository(VehicleRegistration)
    private readonly vehicleRepo: Repository<VehicleRegistration>,
    @InjectRepository(Complaint)
    private readonly complaintRepo: Repository<Complaint>,
    @InjectRepository(Announcement)
    private readonly announcementRepo: Repository<Announcement>,
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    @InjectRepository(SemesterFreezeRequest)
    private readonly freezeRepo: Repository<SemesterFreezeRequest>,
    @InjectRepository(ClearanceRequest)
    private readonly clearanceRepo: Repository<ClearanceRequest>,
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
    private readonly systemConfigService: SystemConfigService,
    private readonly dataSource: DataSource,
  ) {}

  async getStudentDashboard(
    currentUser: AuthenticatedUser,
  ): Promise<StudentDashboardResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      relations: { user: true, hostel: true },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const [activeAllocation, attConfig, invoices, unreadNotificationsCount] =
      await Promise.all([
        this.allocationRepo.findOne({
          where: { studentId: student.id, isActive: true },
          relations: { floor: true, room: true, bed: true },
        }),
        this.systemConfigService.getAttendanceConfig(),
        this.invoiceRepo.find({
          where: { studentId: student.id },
          order: { billingMonth: 'DESC', createdAt: 'DESC' },
        }),
        this.notificationRepo.count({
          where: { userId: currentUser.sub, isRead: false },
        }),
      ]);

    const zoned = getZonedDateAndMinutes(attConfig.timezone);
    const isWindowOpen = isWithinAttendanceWindow(
      zoned.minutesSinceMidnight,
      attConfig.windowStartTime,
      attConfig.windowEndTime,
    );

    const [todayRecord, attemptsUsed] = await Promise.all([
      this.attendanceRepo.findOne({
        where: { studentId: student.id, attendanceDate: zoned.dateStr },
      }),
      this.attemptRepo.count({
        where: {
          studentId: student.id,
          attendanceDate: zoned.dateStr,
          outcome: In([
            AttendanceAttemptOutcome.PASSED,
            AttendanceAttemptOutcome.FAILED_ACCURACY,
            AttendanceAttemptOutcome.FAILED_OUTSIDE_GEOFENCE,
          ]),
        },
      }),
    ]);

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    let totalOutstandingPaisas = 0;
    let unpaidCount = 0;
    let currentInvoiceDto: StudentDashboardResponseDto['messBilling']['currentInvoice'] =
      null;

    for (const inv of invoices) {
      const payablePaisas = this.computeInvoiceTotalPaisas(inv, todayPkt);
      if (inv.status !== InvoiceStatus.PAID) {
        totalOutstandingPaisas += payablePaisas;
        unpaidCount++;
        if (!currentInvoiceDto) {
          currentInvoiceDto = {
            id: inv.id,
            challanNumber: inv.challanNumber,
            billingMonth: inv.billingMonth,
            status: inv.status,
            dueDate: inv.dueDate,
            totalPayable: paisasToPkr(payablePaisas),
          };
        }
      }
    }
    if (!currentInvoiceDto && invoices.length > 0) {
      const latest = invoices[0];
      currentInvoiceDto = {
        id: latest.id,
        challanNumber: latest.challanNumber,
        billingMonth: latest.billingMonth,
        status: latest.status,
        dueDate: latest.dueDate,
        totalPayable: paisasToPkr(
          this.computeInvoiceTotalPaisas(latest, todayPkt),
        ),
      };
    }

    const now = new Date();
    const annQb = this.announcementRepo
      .createQueryBuilder('a')
      .where('a.isActive = true')
      .andWhere('(a.expiresAt IS NULL OR a.expiresAt > :now)', { now })
      .orderBy('a.publishedAt', 'DESC')
      .take(5);

    if (student.hostelId) {
      annQb.andWhere(
        '(a.scope = :uniScope OR (a.scope = :hostelScope AND a.hostelId = :hostelId))',
        {
          uniScope: AnnouncementScope.UNIVERSITY_WIDE,
          hostelScope: AnnouncementScope.HOSTEL_SPECIFIC,
          hostelId: student.hostelId,
        },
      );
    } else {
      annQb.andWhere('a.scope = :uniScope', {
        uniScope: AnnouncementScope.UNIVERSITY_WIDE,
      });
    }

    const [
      activeAnnouncements,
      leavesPending,
      maintenancePending,
      visitorsPending,
      vehiclesPending,
      complaintsPending,
      freezesPending,
      clearancePending,
      recentLeaves,
      recentMaint,
      recentVisitors,
      recentVehicles,
      recentComplaints,
      recentFreezes,
      recentClearances,
    ] = await Promise.all([
      annQb.getMany(),
      this.leaveRepo.count({
        where: { studentId: student.id, status: LeaveStatus.PENDING },
      }),
      this.maintenanceRepo.count({
        where: {
          studentId: student.id,
          status: In([
            MaintenanceStatus.PENDING,
            MaintenanceStatus.ASSIGNED,
            MaintenanceStatus.IN_PROGRESS,
          ]),
        },
      }),
      this.visitorRepo.count({
        where: { studentId: student.id, status: VisitorRequestStatus.PENDING },
      }),
      this.vehicleRepo.count({
        where: { studentId: student.id, status: VehicleStatus.PENDING },
      }),
      this.complaintRepo.count({
        where: {
          studentId: student.id,
          status: In([
            ComplaintStatus.SUBMITTED,
            ComplaintStatus.UNDER_REVIEW,
          ]),
        },
      }),
      this.freezeRepo.count({
        where: {
          studentId: student.id,
          status: In([
            SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
            SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS,
          ]),
        },
      }),
      this.clearanceRepo.count({
        where: {
          studentId: student.id,
          status: In([
            ClearanceStatus.CHECKOUT_REQUESTED,
            ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
            ClearanceStatus.MESS_CLEARANCE_PENDING,
            ClearanceStatus.FEE_CLEARANCE_PENDING,
          ]),
        },
      }),
      this.leaveRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
      this.maintenanceRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
      this.visitorRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
      this.vehicleRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
      this.complaintRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
      this.freezeRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
      this.clearanceRepo.find({
        where: { studentId: student.id },
        order: { createdAt: 'DESC' },
        take: 10,
      }),
    ]);

    const unifiedRequests: UnifiedStudentRequestItemDto[] = [
      ...recentLeaves.map((l) => ({
        id: l.id,
        module: 'LEAVE' as const,
        referenceCode: l.referenceCode,
        title: `Leave to ${l.destination}`,
        status: l.status,
        createdAt: l.createdAt.toISOString(),
      })),
      ...recentMaint.map((m) => ({
        id: m.id,
        module: 'MAINTENANCE' as const,
        referenceCode: m.referenceCode,
        title: m.locationDescription,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
      })),
      ...recentVisitors.map((v) => ({
        id: v.id,
        module: 'VISITOR' as const,
        referenceCode: v.referenceCode,
        title: `Visitor: ${v.visitorName} (${v.visitDate})`,
        status: v.status,
        createdAt: v.createdAt.toISOString(),
      })),
      ...recentVehicles.map((v) => ({
        id: v.id,
        module: 'VEHICLE' as const,
        referenceCode: v.referenceCode,
        title: `${v.vehicleType}: ${v.registrationNumber}`,
        status: v.status,
        createdAt: v.createdAt.toISOString(),
      })),
      ...recentComplaints.map((c) => ({
        id: c.id,
        module: 'COMPLAINT' as const,
        referenceCode: c.referenceCode,
        title: c.subject,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
      })),
      ...recentFreezes.map((f) => ({
        id: f.id,
        module: 'SEMESTER_FREEZE' as const,
        referenceCode: f.referenceCode,
        title: `Semester Freeze (${f.leavingDate} -> ${f.expectedRejoinDate})`,
        status: f.status,
        createdAt: f.createdAt.toISOString(),
      })),
      ...recentClearances.map((cl) => ({
        id: cl.id,
        module: 'CLEARANCE' as const,
        referenceCode: cl.referenceCode,
        title: `Hostel Clearance (${cl.plannedCheckoutDate})`,
        status: cl.status,
        createdAt: cl.createdAt.toISOString(),
      })),
    ]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 10);

    return {
      profile: {
        studentId: student.id,
        cmsId: student.cmsId,
        fullName: student.user?.fullName ?? '',
        residencyStatus: student.residencyStatus,
        hostel: student.hostel
          ? {
              id: student.hostel.id,
              name: student.hostel.name,
              code: student.hostel.code,
            }
          : null,
        currentRoom:
          activeAllocation?.floor &&
          activeAllocation?.room &&
          activeAllocation?.bed
            ? {
                floorNumber: activeAllocation.floor.floorNumber,
                roomNumber: activeAllocation.room.roomNumber,
                bedLabel: activeAllocation.bed.bedLabel,
              }
            : null,
      },
      attendanceToday: {
        attendanceDate: zoned.dateStr,
        isWindowOpen,
        windowStartTime: attConfig.windowStartTime,
        windowEndTime: attConfig.windowEndTime,
        status: todayRecord?.status ?? null,
        attemptsUsed,
        attemptsRemaining: Math.max(0, attConfig.maxGpsAttempts - attemptsUsed),
      },
      messBilling: {
        currentInvoice: currentInvoiceDto,
        totalOutstandingPkr: paisasToPkr(totalOutstandingPaisas),
        unpaidCount,
      },
      unreadNotificationsCount,
      activeAnnouncements: activeAnnouncements.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        scope: a.scope,
        priority: a.priority,
        publishedAt: a.publishedAt.toISOString(),
      })),
      myRequests: {
        pendingCounts: {
          leaves: leavesPending,
          maintenance: maintenancePending,
          visitors: visitorsPending,
          vehicles: vehiclesPending,
          complaints: complaintsPending,
          semesterFreezes: freezesPending,
          clearance: clearancePending,
        },
        recentRequests: unifiedRequests,
      },
    };
  }

  async getManagerDashboard(
    currentUser: AuthenticatedUser,
  ): Promise<ManagerDashboardResponseDto> {
    if (!currentUser.assignedHostelId) {
      throw new ForbiddenException({
        message: 'No hostel assigned to this staff account',
        code: 'FORBIDDEN',
      });
    }

    const hostelId = currentUser.assignedHostelId;
    const hostel = await this.hostelRepo.findOne({ where: { id: hostelId } });
    if (!hostel) {
      throw new NotFoundException({
        message: 'Assigned hostel not found',
        code: 'NOT_FOUND',
      });
    }

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    const now = new Date();

    const [
      totalStudents,
      activeStudents,
      pendingAllocationsCount,
      totalRooms,
      totalBeds,
      occupiedBeds,
      availableBeds,
      todayAttendanceRows,
      unresolvedExceptionsCount,
      leavesPending,
      leaveCancellationsPending,
      leaveExtensionsPending,
      overdueLeavesCount,
      maintenancePending,
      maintenanceInProgress,
      visitorsPending,
      vehiclesPending,
      routineComplaintsOpen,
      semesterFreezesPendingReview,
      clearancesPendingHostelStage,
      hostelInvoices,
      unreadNotificationsCount,
    ] = await Promise.all([
      this.studentRepo.count({ where: { hostelId } }),
      this.studentRepo.count({
        where: { hostelId, residencyStatus: ResidencyStatus.ACTIVE },
      }),
      this.studentRepo.count({
        where: { hostelId, residencyStatus: ResidencyStatus.PENDING_ALLOCATION },
      }),
      this.roomRepo.count({ where: { hostelId } }),
      this.bedRepo.count({ where: { hostelId } }),
      this.bedRepo.count({ where: { hostelId, status: BedStatus.OCCUPIED } }),
      this.bedRepo.count({ where: { hostelId, status: BedStatus.AVAILABLE } }),
      this.attendanceRepo.find({
        where: { hostelId, attendanceDate: todayPkt },
      }),
      this.countUnresolvedAttendanceExceptions(todayPkt, hostelId),
      this.leaveRepo.count({
        where: { hostelId, status: LeaveStatus.PENDING },
      }),
      this.leaveRepo.count({
        where: {
          hostelId,
          status: LeaveStatus.APPROVED,
          cancellationStatus: LeaveCancellationStatus.PENDING,
        },
      }),
      this.leaveExtRepo
        .createQueryBuilder('ext')
        .innerJoin('ext.leaveRequest', 'lr')
        .where('lr.hostelId = :hostelId', { hostelId })
        .andWhere('ext.status = :status', {
          status: LeaveExtensionStatus.PENDING,
        })
        .getCount(),
      this.leaveRepo
        .createQueryBuilder('lr')
        .where('lr.hostelId = :hostelId', { hostelId })
        .andWhere('lr.status = :status', { status: LeaveStatus.APPROVED })
        .andWhere('lr.returnStatus = :retStatus', {
          retStatus: LeaveReturnStatus.AWAITING_RETURN,
        })
        .andWhere('lr.expectedReturnAt < :now', { now })
        .getCount(),
      this.maintenanceRepo.count({
        where: { hostelId, status: MaintenanceStatus.PENDING },
      }),
      this.maintenanceRepo.count({
        where: {
          hostelId,
          status: In([
            MaintenanceStatus.ASSIGNED,
            MaintenanceStatus.IN_PROGRESS,
          ]),
        },
      }),
      this.visitorRepo.count({
        where: { hostelId, status: VisitorRequestStatus.PENDING },
      }),
      this.vehicleRepo.count({
        where: { hostelId, status: VehicleStatus.PENDING },
      }),
      // CRITICAL: Exclude confidential ADMIN_GRIEVANCE complaints
      this.complaintRepo.count({
        where: {
          hostelId,
          isConfidentialAgainstManager: false,
          status: In([
            ComplaintStatus.SUBMITTED,
            ComplaintStatus.UNDER_REVIEW,
          ]),
        },
      }),
      this.freezeRepo.count({
        where: {
          hostelId,
          status: SemesterFreezeStatus.PENDING_MANAGER_REVIEW,
        },
      }),
      this.clearanceRepo.count({
        where: {
          hostelId,
          status: ClearanceStatus.HOSTEL_CLEARANCE_PENDING,
        },
      }),
      this.invoiceRepo.find({ where: { hostelId } }),
      this.notificationRepo.count({
        where: { userId: currentUser.sub, isRead: false },
      }),
    ]);

    const attCounts = this.summarizeAttendanceRecords(todayAttendanceRows);
    let unpaidInvoicesCount = 0;
    let pendingVerificationCount = 0;
    let totalOutstandingPaisas = 0;
    let discrepancyInvoicesCount = 0;

    for (const inv of hostelInvoices) {
      if (inv.hasAttendanceDiscrepancy) {
        discrepancyInvoicesCount++;
      }
      if (inv.status === InvoiceStatus.UNPAID) {
        unpaidInvoicesCount++;
        totalOutstandingPaisas += this.computeInvoiceTotalPaisas(inv, todayPkt);
      } else if (inv.status === InvoiceStatus.PENDING_VERIFICATION) {
        pendingVerificationCount++;
        totalOutstandingPaisas += this.computeInvoiceTotalPaisas(inv, todayPkt);
      }
    }

    return {
      hostel: {
        id: hostel.id,
        name: hostel.name,
        code: hostel.code,
        genderType: hostel.genderType,
      },
      occupancy: {
        totalStudents,
        activeStudents,
        pendingAllocationsCount,
        totalRooms,
        totalBeds,
        occupiedBeds,
        availableBeds,
        occupancyRatePercentage:
          totalBeds === 0
            ? 0
            : Number(((occupiedBeds / totalBeds) * 100).toFixed(2)),
      },
      attendanceToday: {
        attendanceDate: todayPkt,
        ...attCounts,
        unresolvedExceptionsCount,
      },
      pendingQueues: {
        leavesPending,
        leaveCancellationsPending,
        leaveExtensionsPending,
        overdueLeavesCount,
        maintenancePending,
        maintenanceInProgress,
        visitorsPending,
        vehiclesPending,
        routineComplaintsOpen,
        semesterFreezesPendingReview,
        clearancesPendingHostelStage,
      },
      messBilling: {
        unpaidInvoicesCount,
        pendingVerificationCount,
        totalOutstandingPkr: paisasToPkr(totalOutstandingPaisas),
        discrepancyInvoicesCount,
      },
      unreadNotificationsCount,
    };
  }

  async getAdminDashboard(
    currentUser?: AuthenticatedUser,
  ): Promise<AdminDashboardResponseDto> {
    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    const isConfidentialAuthorized =
      currentUser?.confidentialComplaintsAuthorized === true;

    const [
      totalHostels,
      activeHostels,
      totalBeds,
      occupiedBeds,
      availableBeds,
      totalStudents,
      activeStudents,
      pendingAllocation,
      frozen,
      cleared,
      todayAttendanceRows,
      unresolvedExceptionsCount,
      allInvoices,
      confidentialGrievancesOpen,
      semesterFreezesForwardedToDD,
      clearancesPendingMessStage,
      clearancesPendingFeeStage,
      recentAuditLogs,
    ] = await Promise.all([
      this.hostelRepo.count(),
      this.hostelRepo.count({ where: { isActive: true } }),
      this.bedRepo.count(),
      this.bedRepo.count({ where: { status: BedStatus.OCCUPIED } }),
      this.bedRepo.count({ where: { status: BedStatus.AVAILABLE } }),
      this.studentRepo.count(),
      this.studentRepo.count({
        where: { residencyStatus: ResidencyStatus.ACTIVE },
      }),
      this.studentRepo.count({
        where: { residencyStatus: ResidencyStatus.PENDING_ALLOCATION },
      }),
      this.studentRepo.count({
        where: { residencyStatus: ResidencyStatus.FROZEN },
      }),
      this.studentRepo.count({
        where: { residencyStatus: ResidencyStatus.CLEARED },
      }),
      this.attendanceRepo.find({ where: { attendanceDate: todayPkt } }),
      this.countUnresolvedAttendanceExceptions(todayPkt, null),
      this.invoiceRepo.find(),
      isConfidentialAuthorized
        ? this.complaintRepo.count({
            where: {
              isConfidentialAgainstManager: true,
              status: In([
                ComplaintStatus.SUBMITTED,
                ComplaintStatus.UNDER_REVIEW,
              ]),
            },
          })
        : Promise.resolve(0),
      this.freezeRepo.count({
        where: { status: SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS },
      }),
      this.clearanceRepo.count({
        where: { status: ClearanceStatus.MESS_CLEARANCE_PENDING },
      }),
      this.clearanceRepo.count({
        where: { status: ClearanceStatus.FEE_CLEARANCE_PENDING },
      }),
      this.auditRepo.find({
        order: { createdAt: 'DESC' },
        take: 10,
      }),
    ]);

    const attCounts = this.summarizeAttendanceRecords(todayAttendanceRows);
    let unpaidInvoicesCount = 0;
    let pendingVerificationCount = 0;
    let paidInvoicesCount = 0;
    let totalOutstandingPaisas = 0;
    let totalCollectedPaisas = 0;

    for (const inv of allInvoices) {
      if (inv.status === InvoiceStatus.PAID) {
        paidInvoicesCount++;
        totalCollectedPaisas += pkrToPaisas(inv.totalPayable);
      } else {
        if (inv.status === InvoiceStatus.UNPAID) {
          unpaidInvoicesCount++;
        } else if (inv.status === InvoiceStatus.PENDING_VERIFICATION) {
          pendingVerificationCount++;
        }
        totalOutstandingPaisas += this.computeInvoiceTotalPaisas(inv, todayPkt);
      }
    }

    return {
      hostels: {
        totalHostels,
        activeHostels,
        totalBeds,
        occupiedBeds,
        availableBeds,
        occupancyRatePercentage:
          totalBeds === 0
            ? 0
            : Number(((occupiedBeds / totalBeds) * 100).toFixed(2)),
      },
      students: {
        totalStudents,
        active: activeStudents,
        pendingAllocation,
        frozen,
        cleared,
      },
      attendanceToday: {
        attendanceDate: todayPkt,
        ...attCounts,
        unresolvedExceptionsCount,
      },
      messBilling: {
        unpaidInvoicesCount,
        pendingVerificationCount,
        paidInvoicesCount,
        totalOutstandingPkr: paisasToPkr(totalOutstandingPaisas),
        totalCollectedPkr: paisasToPkr(totalCollectedPaisas),
      },
      adminActionQueues: {
        confidentialGrievancesOpen,
        semesterFreezesForwardedToDD,
        clearancesPendingMessStage,
        clearancesPendingFeeStage,
      },
      recentAuditLogs: recentAuditLogs
        .filter((log) => {
          if (isConfidentialAuthorized) return true;
          const nv = (log.newValues ?? {}) as Record<string, unknown>;
          return !(
            log.action === 'COMPLAINT_UPDATED' &&
            nv.isConfidentialAgainstManager === true
          );
        })
        .map((log) => ({
          id: log.id,
          action: String(log.action),
          entityType: log.entityType,
          actorRole: log.actorRole ? String(log.actorRole) : null,
          hostelId: log.hostelId,
          createdAt: log.createdAt.toISOString(),
        })),
    };
  }

  private summarizeAttendanceRecords(records: AttendanceRecord[]): {
    presentGps: number;
    presentManual: number;
    absent: number;
    onLeave: number;
  } {
    let presentGps = 0;
    let presentManual = 0;
    let absent = 0;
    let onLeave = 0;

    for (const r of records) {
      if (r.status === AttendanceStatus.PRESENT_GPS) presentGps++;
      else if (r.status === AttendanceStatus.PRESENT_MANUAL) presentManual++;
      else if (r.status === AttendanceStatus.ABSENT) absent++;
      else if (r.status === AttendanceStatus.ON_LEAVE) onLeave++;
    }

    return { presentGps, presentManual, absent, onLeave };
  }

  private async countUnresolvedAttendanceExceptions(
    attendanceDate: string,
    hostelId: string | null,
  ): Promise<number> {
    const params: unknown[] = [attendanceDate, AttendanceAttemptOutcome.PASSED];
    let hostelFilter = '';
    if (hostelId) {
      params.push(hostelId);
      hostelFilter = `AND a."hostel_id" = $3`;
    }

    const rows = await this.dataSource.query<Array<{ cnt: string }>>(
      `
      SELECT COUNT(DISTINCT a."student_id") AS cnt
      FROM "attendance_attempts" a
      WHERE a."attendance_date" = $1
        AND a."outcome" <> $2
        ${hostelFilter}
        AND NOT EXISTS (
          SELECT 1 FROM "attendance_records" r
          WHERE r."student_id" = a."student_id"
            AND r."attendance_date" = a."attendance_date"
        )
      `,
      params,
    );

    return Number(rows[0]?.cnt ?? 0);
  }

  private computeInvoiceTotalPaisas(
    inv: MessInvoice,
    todayPkt: string,
  ): number {
    if (inv.status === InvoiceStatus.PAID) {
      return pkrToPaisas(inv.totalPayable);
    }

    const rawSnap = (inv.lateFineScheduleSnapshot ?? {}) as Record<
      string,
      unknown
    >;
    const snapshot: LateFineScheduleSnapshot = {
      mode:
        rawSnap.mode === LateFineMode.CUMULATIVE
          ? LateFineMode.CUMULATIVE
          : LateFineMode.REPLACEMENT,
      stages: Array.isArray(rawSnap.stages)
        ? rawSnap.stages.map((s: Record<string, unknown>, idx: number) => ({
            stage: Number(s.stage ?? idx + 1),
            daysAfterDueDate: Number(s.daysAfterDueDate ?? 0),
            percentage: Number(s.percentage ?? 0),
          }))
        : [],
    };

    const evaluated = evaluateLateFine({
      dueDate: inv.dueDate,
      asOfDatePkt: todayPkt,
      baseMessAmountPkr: inv.baseMessAmount,
      adjustmentsTotalPkr: inv.adjustmentsTotal,
      scheduleSnapshot: snapshot,
    });

    const principal = Math.max(
      0,
      pkrToPaisas(inv.baseMessAmount) + pkrToPaisas(inv.adjustmentsTotal),
    );
    return (
      principal +
      pkrToPaisas(inv.refundableSecurity) +
      pkrToPaisas(evaluated.lateFinePkr)
    );
  }
}
