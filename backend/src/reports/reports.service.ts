import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AttendanceAttempt } from '../attendance/entities/attendance-attempt.entity';
import { AttendanceCorrection } from '../attendance/entities/attendance-correction.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import {
  getZonedDateAndMinutes,
  isValidCalendarDate,
} from '../attendance/utils/attendance-time.util';
import {
  AttendanceAttemptOutcome,
  AttendanceStatus,
  BedStatus,
  ClearanceStatus,
  ComplaintCategory,
  ComplaintStatus,
  Gender,
  InvoiceStatus,
  LateFineMode,
  LeaveReturnStatus,
  LeaveStatus,
  MaintenanceCategory,
  MaintenanceStatus,
  ResidencyStatus,
  SemesterFreezeStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ClearanceRequest } from '../clearance/entities/clearance-request.entity';
import { SemesterFreezeRequest } from '../clearance/entities/semester-freeze-request.entity';
import { Complaint } from '../complaints/entities/complaint.entity';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { MaintenanceRequest } from '../maintenance/entities/maintenance-request.entity';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import {
  LateFineScheduleSnapshot,
  addDaysToCalendarDate,
  evaluateLateFine,
  paisasToPkr,
  pkrToPaisas,
} from '../mess/utils/money-billing.util';
import { Bed } from '../rooms/entities/bed.entity';
import { Floor } from '../rooms/entities/floor.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import {
  QueryDateRangeReportDto,
  QueryMessBillingReportDto,
  QueryOccupancyReportDto,
} from './dto/query-report.dto';
import {
  AttendanceReportResponseDto,
  ClearanceReportResponseDto,
  ComplaintsReportResponseDto,
  DailyAttendanceBreakdownDto,
  HostelMessBillingSummaryDto,
  HostelOccupancySummaryDto,
  LeaveReportResponseDto,
  MaintenanceCategoryBreakdownDto,
  MaintenanceReportResponseDto,
  MessBillingReportResponseDto,
  OccupancyReportResponseDto,
  StudentsReportResponseDto,
} from './dto/reports.response.dto';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    @InjectRepository(Floor)
    private readonly floorRepo: Repository<Floor>,
    @InjectRepository(Room)
    private readonly roomRepo: Repository<Room>,
    @InjectRepository(Bed)
    private readonly bedRepo: Repository<Bed>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(AttendanceRecord)
    private readonly attendanceRepo: Repository<AttendanceRecord>,
    @InjectRepository(AttendanceAttempt)
    private readonly attemptRepo: Repository<AttendanceAttempt>,
    @InjectRepository(AttendanceCorrection)
    private readonly correctionRepo: Repository<AttendanceCorrection>,
    @InjectRepository(MessInvoice)
    private readonly invoiceRepo: Repository<MessInvoice>,
    @InjectRepository(MaintenanceRequest)
    private readonly maintenanceRepo: Repository<MaintenanceRequest>,
    @InjectRepository(LeaveRequest)
    private readonly leaveRepo: Repository<LeaveRequest>,
    @InjectRepository(Complaint)
    private readonly complaintRepo: Repository<Complaint>,
    @InjectRepository(ClearanceRequest)
    private readonly clearanceRepo: Repository<ClearanceRequest>,
    @InjectRepository(SemesterFreezeRequest)
    private readonly freezeRepo: Repository<SemesterFreezeRequest>,
  ) {}

  async getOccupancyReport(
    query: QueryOccupancyReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<OccupancyReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const hostels = await this.hostelRepo.find({
      where: scopedHostelId ? { id: scopedHostelId } : {},
      order: { name: 'ASC' },
    });

    const summaries: HostelOccupancySummaryDto[] = [];
    let totalFloors = 0;
    let totalRooms = 0;
    let totalBeds = 0;
    let occupiedBeds = 0;
    let availableBeds = 0;
    let maintenanceBeds = 0;
    let pendingAllocationsCount = 0;

    for (const h of hostels) {
      const [hFloors, hRooms, hTotalBeds, hOccupied, hAvail, hMaint, hPending] =
        await Promise.all([
          this.floorRepo.count({ where: { hostelId: h.id } }),
          this.roomRepo.count({ where: { hostelId: h.id } }),
          this.bedRepo.count({ where: { hostelId: h.id } }),
          this.bedRepo.count({
            where: { hostelId: h.id, status: BedStatus.OCCUPIED },
          }),
          this.bedRepo.count({
            where: { hostelId: h.id, status: BedStatus.AVAILABLE },
          }),
          this.bedRepo.count({
            where: { hostelId: h.id, status: BedStatus.MAINTENANCE },
          }),
          this.studentRepo.count({
            where: {
              hostelId: h.id,
              residencyStatus: ResidencyStatus.PENDING_ALLOCATION,
            },
          }),
        ]);

      summaries.push({
        hostelId: h.id,
        hostelName: h.name,
        hostelCode: h.code,
        totalFloors: hFloors,
        totalRooms: hRooms,
        totalBeds: hTotalBeds,
        occupiedBeds: hOccupied,
        availableBeds: hAvail,
        maintenanceBeds: hMaint,
        occupancyRatePercentage:
          hTotalBeds === 0
            ? 0
            : Number(((hOccupied / hTotalBeds) * 100).toFixed(2)),
        pendingAllocationsCount: hPending,
      });

      totalFloors += hFloors;
      totalRooms += hRooms;
      totalBeds += hTotalBeds;
      occupiedBeds += hOccupied;
      availableBeds += hAvail;
      maintenanceBeds += hMaint;
      pendingAllocationsCount += hPending;
    }

    return {
      hostels: summaries,
      totals: {
        totalFloors,
        totalRooms,
        totalBeds,
        occupiedBeds,
        availableBeds,
        maintenanceBeds,
        occupancyRatePercentage:
          totalBeds === 0
            ? 0
            : Number(((occupiedBeds / totalBeds) * 100).toFixed(2)),
        pendingAllocationsCount,
      },
    };
  }

  async getAttendanceReport(
    query: QueryDateRangeReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<AttendanceReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    const toDate = query.toDate ?? todayPkt;
    const fromDate = query.fromDate ?? addDaysToCalendarDate(toDate, -29);

    if (!isValidCalendarDate(fromDate) || !isValidCalendarDate(toDate)) {
      throw new BadRequestException({
        message: 'fromDate and toDate must be valid calendar dates',
        code: 'VALIDATION_ERROR',
      });
    }
    if (fromDate > toDate) {
      throw new BadRequestException({
        message: 'fromDate cannot be after toDate',
        code: 'VALIDATION_ERROR',
      });
    }

    const recQb = this.attendanceRepo
      .createQueryBuilder('r')
      .where('r.attendanceDate >= :fromDate', { fromDate })
      .andWhere('r.attendanceDate <= :toDate', { toDate })
      .orderBy('r.attendanceDate', 'DESC');

    if (scopedHostelId) {
      recQb.andWhere('r.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    const records = await recQb.getMany();

    const attQb = this.attemptRepo
      .createQueryBuilder('a')
      .where('a.attendanceDate >= :fromDate', { fromDate })
      .andWhere('a.attendanceDate <= :toDate', { toDate })
      .andWhere('a.outcome != :passed', {
        passed: AttendanceAttemptOutcome.PASSED,
      });
    if (scopedHostelId) {
      attQb.andWhere('a.hostelId = :hostelId', { hostelId: scopedHostelId });
    }

    const corrQb = this.correctionRepo
      .createQueryBuilder('c')
      .innerJoin('c.attendanceRecord', 'r')
      .where('r.attendanceDate >= :fromDate', { fromDate })
      .andWhere('r.attendanceDate <= :toDate', { toDate });
    if (scopedHostelId) {
      corrQb.andWhere('r.hostelId = :hostelId', { hostelId: scopedHostelId });
    }

    const [failedAttemptsCount, correctionsCount] = await Promise.all([
      attQb.getCount(),
      corrQb.getCount(),
    ]);

    let presentGps = 0;
    let presentManual = 0;
    let absent = 0;
    let onLeave = 0;

    const byDate = new Map<string, DailyAttendanceBreakdownDto>();

    for (const r of records) {
      let bucket = byDate.get(r.attendanceDate);
      if (!bucket) {
        bucket = {
          attendanceDate: r.attendanceDate,
          presentGps: 0,
          presentManual: 0,
          absent: 0,
          onLeave: 0,
          totalRecords: 0,
        };
        byDate.set(r.attendanceDate, bucket);
      }

      bucket.totalRecords++;
      if (r.status === AttendanceStatus.PRESENT_GPS) {
        presentGps++;
        bucket.presentGps++;
      } else if (r.status === AttendanceStatus.PRESENT_MANUAL) {
        presentManual++;
        bucket.presentManual++;
      } else if (r.status === AttendanceStatus.ABSENT) {
        absent++;
        bucket.absent++;
      } else if (r.status === AttendanceStatus.ON_LEAVE) {
        onLeave++;
        bucket.onLeave++;
      }
    }

    const dailyBreakdown = [...byDate.values()].sort((a, b) =>
      a.attendanceDate < b.attendanceDate ? 1 : -1,
    );

    return {
      hostelId: scopedHostelId,
      fromDate,
      toDate,
      summary: {
        presentGps,
        presentManual,
        absent,
        onLeave,
        totalRecords: records.length,
        failedAttemptsCount,
        correctionsCount,
      },
      dailyBreakdown,
    };
  }

  async getMessBillingReport(
    query: QueryMessBillingReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessBillingReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );
    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;

    const qb = this.invoiceRepo
      .createQueryBuilder('inv')
      .leftJoinAndSelect('inv.hostel', 'hostel')
      .orderBy('inv.billingMonth', 'DESC');

    if (scopedHostelId) {
      qb.andWhere('inv.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.billingMonth) {
      qb.andWhere('inv.billingMonth = :billingMonth', {
        billingMonth: query.billingMonth,
      });
    }

    const invoices = await qb.getMany();

    let unpaid = 0;
    let pendingVerification = 0;
    let paid = 0;
    let totalBaseMessPaisas = 0;
    let totalMessOffDeductionsPaisas = 0;
    let totalAdjustmentsPaisas = 0;
    let totalLateFinesPaisas = 0;
    let totalBilledPaisas = 0;
    let totalCollectedPaisas = 0;
    let totalOutstandingPaisas = 0;
    let discrepancyInvoicesCount = 0;

    const hostelMap = new Map<
      string,
      {
        hostelId: string;
        hostelName: string;
        hostelCode: string;
        invoiceCount: number;
        unpaidCount: number;
        pendingVerificationCount: number;
        paidCount: number;
        totalBilledPaisas: number;
        totalCollectedPaisas: number;
        totalOutstandingPaisas: number;
        discrepancyInvoicesCount: number;
      }
    >();

    for (const inv of invoices) {
      const basePaisas = pkrToPaisas(inv.baseMessAmount);
      const deductionPaisas = pkrToPaisas(inv.messOffDeduction);
      const adjPaisas = pkrToPaisas(inv.adjustmentsTotal);

      let lateFinePaisas = 0;
      let invoiceTotalPaisas = 0;
      if (inv.status === InvoiceStatus.PAID) {
        lateFinePaisas = pkrToPaisas(inv.lateFineApplied);
        invoiceTotalPaisas = pkrToPaisas(inv.totalPayable);
      } else {
        const evalFine = this.evaluateInvoiceLateFine(inv, todayPkt);
        lateFinePaisas = pkrToPaisas(evalFine);
        invoiceTotalPaisas =
          Math.max(0, basePaisas + adjPaisas) +
          pkrToPaisas(inv.refundableSecurity) +
          lateFinePaisas;
      }

      totalBaseMessPaisas += basePaisas;
      totalMessOffDeductionsPaisas += deductionPaisas;
      totalAdjustmentsPaisas += adjPaisas;
      totalLateFinesPaisas += lateFinePaisas;
      totalBilledPaisas += invoiceTotalPaisas;

      if (inv.hasAttendanceDiscrepancy) {
        discrepancyInvoicesCount++;
      }

      let hBucket = hostelMap.get(inv.hostelId);
      if (!hBucket) {
        hBucket = {
          hostelId: inv.hostelId,
          hostelName: inv.hostel?.name ?? '',
          hostelCode: inv.hostel?.code ?? '',
          invoiceCount: 0,
          unpaidCount: 0,
          pendingVerificationCount: 0,
          paidCount: 0,
          totalBilledPaisas: 0,
          totalCollectedPaisas: 0,
          totalOutstandingPaisas: 0,
          discrepancyInvoicesCount: 0,
        };
        hostelMap.set(inv.hostelId, hBucket);
      }

      hBucket.invoiceCount++;
      hBucket.totalBilledPaisas += invoiceTotalPaisas;
      if (inv.hasAttendanceDiscrepancy) {
        hBucket.discrepancyInvoicesCount++;
      }

      if (inv.status === InvoiceStatus.PAID) {
        paid++;
        totalCollectedPaisas += invoiceTotalPaisas;
        hBucket.paidCount++;
        hBucket.totalCollectedPaisas += invoiceTotalPaisas;
      } else {
        if (inv.status === InvoiceStatus.UNPAID) {
          unpaid++;
          hBucket.unpaidCount++;
        } else {
          pendingVerification++;
          hBucket.pendingVerificationCount++;
        }
        totalOutstandingPaisas += invoiceTotalPaisas;
        hBucket.totalOutstandingPaisas += invoiceTotalPaisas;
      }
    }

    const byHostel: HostelMessBillingSummaryDto[] = [...hostelMap.values()]
      .sort((a, b) => a.hostelName.localeCompare(b.hostelName))
      .map((h) => ({
        hostelId: h.hostelId,
        hostelName: h.hostelName,
        hostelCode: h.hostelCode,
        invoiceCount: h.invoiceCount,
        unpaidCount: h.unpaidCount,
        pendingVerificationCount: h.pendingVerificationCount,
        paidCount: h.paidCount,
        totalBilledPkr: paisasToPkr(h.totalBilledPaisas),
        totalCollectedPkr: paisasToPkr(h.totalCollectedPaisas),
        totalOutstandingPkr: paisasToPkr(h.totalOutstandingPaisas),
        discrepancyInvoicesCount: h.discrepancyInvoicesCount,
      }));

    return {
      hostelId: scopedHostelId,
      billingMonth: query.billingMonth ?? null,
      invoiceCount: invoices.length,
      statusCounts: {
        unpaid,
        pendingVerification,
        paid,
      },
      totalBaseMessPkr: paisasToPkr(totalBaseMessPaisas),
      totalMessOffDeductionsPkr: paisasToPkr(totalMessOffDeductionsPaisas),
      totalAdjustmentsPkr: paisasToPkr(totalAdjustmentsPaisas),
      totalLateFinesPkr: paisasToPkr(totalLateFinesPaisas),
      totalBilledPkr: paisasToPkr(totalBilledPaisas),
      totalCollectedPkr: paisasToPkr(totalCollectedPaisas),
      totalOutstandingPkr: paisasToPkr(totalOutstandingPaisas),
      discrepancyInvoicesCount,
      byHostel,
    };
  }

  async getMaintenanceReport(
    query: QueryDateRangeReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<MaintenanceReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    if (query.fromDate && !isValidCalendarDate(query.fromDate)) {
      throw new BadRequestException({
        message: 'fromDate must be a valid calendar date',
        code: 'VALIDATION_ERROR',
      });
    }
    if (query.toDate && !isValidCalendarDate(query.toDate)) {
      throw new BadRequestException({
        message: 'toDate must be a valid calendar date',
        code: 'VALIDATION_ERROR',
      });
    }
    if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
      throw new BadRequestException({
        message: 'fromDate cannot be after toDate',
        code: 'VALIDATION_ERROR',
      });
    }

    const qb = this.maintenanceRepo.createQueryBuilder('mr');
    if (scopedHostelId) {
      qb.andWhere('mr.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.fromDate) {
      qb.andWhere('mr.createdAt >= :fromTs', {
        fromTs: new Date(`${query.fromDate}T00:00:00+05:00`),
      });
    }
    if (query.toDate) {
      qb.andWhere('mr.createdAt <= :toTs', {
        toTs: new Date(`${query.toDate}T23:59:59.999+05:00`),
      });
    }

    const requests = await qb.getMany();

    let pending = 0;
    let assigned = 0;
    let inProgress = 0;
    let completed = 0;
    let confirmedResolutionCount = 0;
    let reopenedTotalCount = 0;
    let resolutionHoursSum = 0;
    let completedWithTimestampCount = 0;

    const categoryMap = new Map<
      MaintenanceCategory,
      MaintenanceCategoryBreakdownDto
    >();
    for (const cat of Object.values(MaintenanceCategory)) {
      categoryMap.set(cat, {
        category: cat,
        count: 0,
        pendingCount: 0,
        completedCount: 0,
      });
    }

    for (const r of requests) {
      if (r.status === MaintenanceStatus.PENDING) pending++;
      else if (r.status === MaintenanceStatus.ASSIGNED) assigned++;
      else if (r.status === MaintenanceStatus.IN_PROGRESS) inProgress++;
      else if (r.status === MaintenanceStatus.COMPLETED) completed++;

      if (r.studentResolutionConfirmed) {
        confirmedResolutionCount++;
      }
      reopenedTotalCount += r.reopenCount;

      if (r.status === MaintenanceStatus.COMPLETED && r.completedAt) {
        const hours =
          (r.completedAt.getTime() - r.createdAt.getTime()) / 3_600_000;
        resolutionHoursSum += Math.max(0, hours);
        completedWithTimestampCount++;
      }

      const catStats = categoryMap.get(r.category);
      if (catStats) {
        catStats.count++;
        if (r.status === MaintenanceStatus.PENDING) catStats.pendingCount++;
        if (r.status === MaintenanceStatus.COMPLETED) catStats.completedCount++;
      }
    }

    return {
      hostelId: scopedHostelId,
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      totalRequests: requests.length,
      statusCounts: {
        pending,
        assigned,
        inProgress,
        completed,
      },
      confirmedResolutionCount,
      reopenedTotalCount,
      averageResolutionHours:
        completedWithTimestampCount === 0
          ? null
          : Number(
              (resolutionHoursSum / completedWithTimestampCount).toFixed(2),
            ),
      byCategory: [...categoryMap.values()],
    };
  }

  async getStudentsReport(
    query: QueryOccupancyReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<StudentsReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const qb = this.studentRepo
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.hostel', 'hostel');

    if (scopedHostelId) {
      qb.where('s.hostelId = :hostelId', { hostelId: scopedHostelId });
    }

    const students = await qb.getMany();

    const byResidencyStatus: Record<ResidencyStatus, number> = {
      [ResidencyStatus.PENDING_ALLOCATION]: 0,
      [ResidencyStatus.ACTIVE]: 0,
      [ResidencyStatus.FROZEN]: 0,
      [ResidencyStatus.CLEARED]: 0,
    };

    const byGender: Record<Gender, number> = {
      [Gender.MALE]: 0,
      [Gender.FEMALE]: 0,
    };

    const hostelMap = new Map<
      string,
      {
        hostelId: string | null;
        hostelName: string;
        hostelCode: string | null;
        totalStudents: number;
        activeStudents: number;
        pendingAllocationCount: number;
        frozenCount: number;
        clearedCount: number;
      }
    >();

    const schoolCounts = new Map<string, number>();

    for (const s of students) {
      byResidencyStatus[s.residencyStatus] =
        (byResidencyStatus[s.residencyStatus] ?? 0) + 1;
      byGender[s.gender] = (byGender[s.gender] ?? 0) + 1;

      const schoolName = s.school || 'Unassigned';
      schoolCounts.set(schoolName, (schoolCounts.get(schoolName) ?? 0) + 1);

      const hKey = s.hostelId ?? 'UNASSIGNED';
      let bucket = hostelMap.get(hKey);
      if (!bucket) {
        bucket = {
          hostelId: s.hostelId,
          hostelName: s.hostel?.name ?? 'Unassigned',
          hostelCode: s.hostel?.code ?? null,
          totalStudents: 0,
          activeStudents: 0,
          pendingAllocationCount: 0,
          frozenCount: 0,
          clearedCount: 0,
        };
        hostelMap.set(hKey, bucket);
      }
      bucket.totalStudents++;
      if (s.residencyStatus === ResidencyStatus.ACTIVE) bucket.activeStudents++;
      else if (s.residencyStatus === ResidencyStatus.PENDING_ALLOCATION)
        bucket.pendingAllocationCount++;
      else if (s.residencyStatus === ResidencyStatus.FROZEN)
        bucket.frozenCount++;
      else if (s.residencyStatus === ResidencyStatus.CLEARED)
        bucket.clearedCount++;
    }

    const topSchools = [...schoolCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([school, count]) => ({ school, count }));

    return {
      hostelId: scopedHostelId,
      totalStudents: students.length,
      byResidencyStatus,
      byGender,
      byHostel: [...hostelMap.values()].sort((a, b) =>
        a.hostelName.localeCompare(b.hostelName),
      ),
      topSchools,
    };
  }

  async getLeaveReport(
    query: QueryDateRangeReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<LeaveReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const qb = this.leaveRepo
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.extensions', 'extensions');

    if (scopedHostelId) {
      qb.where('l.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.fromDate) {
      qb.andWhere('l.createdAt >= :fromTs', {
        fromTs: new Date(`${query.fromDate}T00:00:00+05:00`),
      });
    }
    if (query.toDate) {
      qb.andWhere('l.createdAt <= :toTs', {
        toTs: new Date(`${query.toDate}T23:59:59.999+05:00`),
      });
    }

    const leaves = await qb.getMany();
    const now = new Date();

    const byStatus: Record<LeaveStatus, number> = {
      [LeaveStatus.PENDING]: 0,
      [LeaveStatus.APPROVED]: 0,
      [LeaveStatus.REJECTED]: 0,
      [LeaveStatus.CANCELLED]: 0,
    };

    let overdueCount = 0;
    let earlyReturnCount = 0;
    let extensionRequestsCount = 0;

    for (const leave of leaves) {
      byStatus[leave.status] = (byStatus[leave.status] ?? 0) + 1;
      if (
        leave.status === LeaveStatus.APPROVED &&
        leave.returnStatus === LeaveReturnStatus.AWAITING_RETURN &&
        now > leave.expectedReturnAt
      ) {
        overdueCount++;
      }
      if (
        leave.actualReturnAt &&
        leave.actualReturnAt.getTime() < leave.expectedReturnAt.getTime()
      ) {
        earlyReturnCount++;
      }
      extensionRequestsCount += Array.isArray(leave.extensions)
        ? leave.extensions.length
        : 0;
    }

    return {
      hostelId: scopedHostelId,
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      totalRequests: leaves.length,
      byStatus,
      overdueCount,
      earlyReturnCount,
      extensionRequestsCount,
    };
  }

  async getComplaintsReport(
    query: QueryDateRangeReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<ComplaintsReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const confidentialExcluded =
      currentUser.role !== UserRole.SYSTEM_ADMIN ||
      currentUser.confidentialComplaintsAuthorized !== true;

    const qb = this.complaintRepo.createQueryBuilder('c');

    if (confidentialExcluded) {
      qb.andWhere('c.isConfidentialAgainstManager = false');
    }
    if (scopedHostelId) {
      qb.andWhere('c.hostelId = :hostelId', { hostelId: scopedHostelId });
    }
    if (query.fromDate) {
      qb.andWhere('c.createdAt >= :fromTs', {
        fromTs: new Date(`${query.fromDate}T00:00:00+05:00`),
      });
    }
    if (query.toDate) {
      qb.andWhere('c.createdAt <= :toTs', {
        toTs: new Date(`${query.toDate}T23:59:59.999+05:00`),
      });
    }

    const complaints = await qb.getMany();

    const byStatus: Record<ComplaintStatus, number> = {
      [ComplaintStatus.SUBMITTED]: 0,
      [ComplaintStatus.UNDER_REVIEW]: 0,
      [ComplaintStatus.RESOLVED]: 0,
      [ComplaintStatus.DISMISSED]: 0,
    };

    const byCategory: Record<ComplaintCategory, number> = {
      [ComplaintCategory.MESS_SERVICE]: 0,
      [ComplaintCategory.CLEANLINESS]: 0,
      [ComplaintCategory.AMENITIES]: 0,
      [ComplaintCategory.STAFF_BEHAVIOUR]: 0,
      [ComplaintCategory.ADMIN_GRIEVANCE]: 0,
      [ComplaintCategory.OTHER]: 0,
    };

    for (const c of complaints) {
      byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
      byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
    }

    return {
      hostelId: scopedHostelId,
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      confidentialExcluded,
      totalComplaints: complaints.length,
      byStatus,
      byCategory,
    };
  }

  async getClearanceReport(
    query: QueryOccupancyReportDto,
    currentUser: AuthenticatedUser,
  ): Promise<ClearanceReportResponseDto> {
    const scopedHostelId = this.resolveScopedHostelId(
      query.hostelId,
      currentUser,
    );

    const [clearances, freezes] = await Promise.all([
      this.clearanceRepo.find({
        where: scopedHostelId ? { hostelId: scopedHostelId } : {},
      }),
      this.freezeRepo.find({
        where: scopedHostelId ? { hostelId: scopedHostelId } : {},
      }),
    ]);

    const byClearanceStatus: Record<ClearanceStatus, number> = {
      [ClearanceStatus.CHECKOUT_REQUESTED]: 0,
      [ClearanceStatus.HOSTEL_CLEARANCE_PENDING]: 0,
      [ClearanceStatus.MESS_CLEARANCE_PENDING]: 0,
      [ClearanceStatus.FEE_CLEARANCE_PENDING]: 0,
      [ClearanceStatus.FULLY_CLEARED]: 0,
      [ClearanceStatus.REJECTED]: 0,
    };

    let damageChargesPaisas = 0;
    let securityRefundsPaisas = 0;

    for (const cl of clearances) {
      byClearanceStatus[cl.status] = (byClearanceStatus[cl.status] ?? 0) + 1;
      damageChargesPaisas += pkrToPaisas(cl.damageChargesPkr ?? '0.00');
      securityRefundsPaisas += pkrToPaisas(
        cl.securityRefundAmountPkr ?? '0.00',
      );
    }

    const byFreezeStatus: Record<SemesterFreezeStatus, number> = {
      [SemesterFreezeStatus.PENDING_MANAGER_REVIEW]: 0,
      [SemesterFreezeStatus.FORWARDED_TO_DD_HOSTELS]: 0,
      [SemesterFreezeStatus.APPROVED]: 0,
      [SemesterFreezeStatus.REJECTED]: 0,
    };

    for (const sf of freezes) {
      byFreezeStatus[sf.status] = (byFreezeStatus[sf.status] ?? 0) + 1;
    }

    return {
      hostelId: scopedHostelId,
      totalClearanceRequests: clearances.length,
      byClearanceStatus,
      totalDamageChargesPkr: paisasToPkr(damageChargesPaisas),
      totalSecurityRefundsPkr: paisasToPkr(securityRefundsPaisas),
      totalFreezeRequests: freezes.length,
      byFreezeStatus,
    };
  }

  private resolveScopedHostelId(
    requestedHostelId: string | undefined,
    currentUser: AuthenticatedUser,
  ): string | null {
    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (
        requestedHostelId &&
        requestedHostelId !== currentUser.assignedHostelId
      ) {
        throw new ForbiddenException({
          message: 'You can only generate reports for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return currentUser.assignedHostelId;
    }

    return requestedHostelId ?? null;
  }

  private evaluateInvoiceLateFine(inv: MessInvoice, todayPkt: string): string {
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

    return evaluateLateFine({
      dueDate: inv.dueDate,
      asOfDatePkt: todayPkt,
      baseMessAmountPkr: inv.baseMessAmount,
      adjustmentsTotalPkr: inv.adjustmentsTotal,
      scheduleSnapshot: snapshot,
    }).lateFinePkr;
  }
}
