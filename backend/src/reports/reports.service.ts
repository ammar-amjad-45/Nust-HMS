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
  InvoiceStatus,
  LateFineMode,
  MaintenanceCategory,
  MaintenanceStatus,
  ResidencyStatus,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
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
  DailyAttendanceBreakdownDto,
  HostelMessBillingSummaryDto,
  HostelOccupancySummaryDto,
  MaintenanceCategoryBreakdownDto,
  MaintenanceReportResponseDto,
  MessBillingReportResponseDto,
  OccupancyReportResponseDto,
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
