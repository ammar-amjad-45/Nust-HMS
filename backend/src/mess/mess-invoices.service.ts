import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  getZonedDateAndMinutes,
  isValidCalendarDate,
} from '../attendance/utils/attendance-time.util';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { AuditService } from '../audit/audit.service';
import {
  AttendanceStatus,
  AuditAction,
  InvoiceStatus,
  LateFineMode,
  LeaveStatus,
  ResidencyStatus,
  ResponsibleDepartment,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { getEligibleMessOffDates } from '../leaves/utils/mess-off-calculator.util';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Student } from '../students/entities/student.entity';
import { CreateInvoiceAdjustmentDto } from './dto/create-invoice-adjustment.dto';
import { GenerateMessInvoicesDto } from './dto/generate-mess-invoices.dto';
import { MarkPendingVerificationDto } from './dto/mark-pending-verification.dto';
import {
  MessInvoiceResponseDto,
  MessInvoicesGenerationSummaryDto,
  MyMessInvoicesOverviewDto,
  formatMoney,
  toMessInvoiceResponseDto,
} from './dto/mess-invoice.response.dto';
import {
  QueryMessInvoicesDto,
  QueryMyMessInvoicesDto,
} from './dto/query-mess-invoices.dto';
import { VerifyMessPaymentDto } from './dto/verify-mess-payment.dto';
import { MessInvoiceAdjustment } from './entities/mess-invoice-adjustment.entity';
import { MessInvoice } from './entities/mess-invoice.entity';
import { MessPaymentVerification } from './entities/mess-payment-verification.entity';
import { MessConfigService } from './mess-config.service';
import { generateNustChallanPdfBuffer } from './utils/challan-pdf.util';
import {
  LateFineScheduleSnapshot,
  calculateInvoiceAmounts,
  evaluateLateFine,
  getDaysInCalendarMonth,
  paisasToPkr,
  pkrToPaisas,
} from './utils/money-billing.util';

export interface PaginatedMessInvoicesResult {
  data: MessInvoiceResponseDto[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface MyMessInvoicesResult {
  data: {
    overview: MyMessInvoicesOverviewDto;
    invoices: MessInvoiceResponseDto[];
  };
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class MessInvoicesService {
  constructor(
    @InjectRepository(MessInvoice)
    private readonly invoiceRepo: Repository<MessInvoice>,
    @InjectRepository(MessInvoiceAdjustment)
    private readonly adjustmentRepo: Repository<MessInvoiceAdjustment>,
    @InjectRepository(MessPaymentVerification)
    private readonly verificationRepo: Repository<MessPaymentVerification>,
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
    @InjectRepository(Hostel)
    private readonly hostelRepo: Repository<Hostel>,
    private readonly messConfigService: MessConfigService,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async generateInvoices(
    dto: GenerateMessInvoicesDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessInvoicesGenerationSummaryDto> {
    const config = await this.messConfigService.getMessConfig();
    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    const daysInMonth = getDaysInCalendarMonth(dto.billingMonth);

    const issueDate = dto.issueDate ?? todayPkt;
    const clampedDueDay = Math.min(daysInMonth, config.defaultDueDayOfMonth);
    const defaultDueDate = `${dto.billingMonth}-${String(clampedDueDay).padStart(2, '0')}`;
    const dueDate =
      dto.dueDate ??
      (defaultDueDate < issueDate ? issueDate : defaultDueDate);

    if (!isValidCalendarDate(issueDate) || !isValidCalendarDate(dueDate)) {
      throw new BadRequestException({
        message: 'issueDate and dueDate must be valid calendar dates',
        code: 'VALIDATION_ERROR',
      });
    }

    if (dueDate < issueDate) {
      throw new BadRequestException({
        message: 'dueDate cannot be earlier than issueDate',
        code: 'VALIDATION_ERROR',
      });
    }

    if (dto.hostelId) {
      const hostel = await this.hostelRepo.findOne({
        where: { id: dto.hostelId },
      });
      if (!hostel) {
        throw new NotFoundException({
          message: 'Hostel not found',
          code: 'NOT_FOUND',
        });
      }
    }

    const refundableSecurityPkr = formatMoney(
      dto.refundableSecurity ?? '0.00',
    );
    const scheduleSnapshot: LateFineScheduleSnapshot = {
      mode: config.lateFineMode,
      stages: config.lateFineStages.map((s) => ({
        stage: s.stage,
        daysAfterDueDate: s.daysAfterDueDate,
        percentage: s.percentage,
      })),
    };

    const createdInvoices = await this.dataSource.transaction(
      async (manager) => {
        const studentQb = manager
          .createQueryBuilder(Student, 'student')
          .leftJoinAndSelect('student.user', 'user')
          .leftJoinAndSelect('student.hostel', 'hostel')
          .where('student.hostelId IS NOT NULL')
          .andWhere('student.residencyStatus IN (:...statuses)', {
            statuses: [
              ResidencyStatus.ACTIVE,
              ResidencyStatus.PENDING_ALLOCATION,
            ],
          })
          .orderBy('student.cmsId', 'ASC');

        if (dto.hostelId) {
          studentQb.andWhere('student.hostelId = :hostelId', {
            hostelId: dto.hostelId,
          });
        }

        const eligibleStudents = await studentQb.getMany();

        const existingInvoices = await manager.find(MessInvoice, {
          where: { billingMonth: dto.billingMonth },
        });
        const existingByStudentId = new Set(
          existingInvoices.map((inv) => inv.studentId),
        );

        const ym = dto.billingMonth.replace('-', '');
        const challanPrefix = `CH-${ym}-`;
        const oneBillPrefix = `1001${ym}`;

        let maxSeq = 0;
        for (const inv of existingInvoices) {
          if (inv.challanNumber.startsWith(challanPrefix)) {
            const num = Number(inv.challanNumber.slice(challanPrefix.length));
            if (Number.isInteger(num) && num > maxSeq) {
              maxSeq = num;
            }
          }
          if (inv.oneBillReference.startsWith(oneBillPrefix)) {
            const num = Number(
              inv.oneBillReference.slice(oneBillPrefix.length),
            );
            if (Number.isInteger(num) && num > maxSeq) {
              maxSeq = num;
            }
          }
        }

        const savedList: MessInvoice[] = [];
        let skippedCount = 0;

        for (const student of eligibleStudents) {
          if (existingByStudentId.has(student.id) || !student.hostelId) {
            skippedCount++;
            continue;
          }

          const activeAllocation = await manager.findOne(RoomAllocation, {
            where: { studentId: student.id, isActive: true },
            relations: { room: true },
          });

          const approvedLeaves = await manager.find(LeaveRequest, {
            where: { studentId: student.id, status: LeaveStatus.APPROVED },
          });

          const monthDatesSet = new Set<string>();
          for (const leave of approvedLeaves) {
            const effectiveReturn =
              leave.actualReturnAt ?? leave.expectedReturnAt;
            const eligibleDates = getEligibleMessOffDates(
              leave.departureAt,
              effectiveReturn,
              'Asia/Karachi',
            );
            for (const dateStr of eligibleDates) {
              if (dateStr.startsWith(`${dto.billingMonth}-`)) {
                monthDatesSet.add(dateStr);
              }
            }
          }

          const monthEligibleDates = [...monthDatesSet].sort();
          const eligibleMessOffDays = Math.min(
            config.maxMessOffDaysPerMonth,
            monthEligibleDates.length,
          );

          let discrepancyCount = 0;
          if (monthEligibleDates.length > 0) {
            discrepancyCount = await manager
              .createQueryBuilder(AttendanceRecord, 'att')
              .where('att.studentId = :studentId', { studentId: student.id })
              .andWhere('att.attendanceDate IN (:...dates)', {
                dates: monthEligibleDates,
              })
              .andWhere('att.status IN (:...statuses)', {
                statuses: [
                  AttendanceStatus.PRESENT_GPS,
                  AttendanceStatus.PRESENT_MANUAL,
                ],
              })
              .getCount();
          }

          const amounts = calculateInvoiceAmounts({
            monthlyRatePkr: config.monthlyRatePkr,
            referenceDaysPerMonth: config.referenceDaysPerMonth,
            eligibleMessOffDays,
            refundableSecurityPkr,
          });

          maxSeq += 1;
          const seqStr = String(maxSeq).padStart(4, '0');
          const challanNumber = `${challanPrefix}${seqStr}`;
          const oneBillReference = `${oneBillPrefix}${seqStr}`;

          const entity = manager.create(MessInvoice, {
            challanNumber,
            oneBillReference,
            studentId: student.id,
            hostelId: student.hostelId,
            billingMonth: dto.billingMonth,
            issueDate,
            dueDate,
            daysInMonth,
            monthlyRateSnapshot: amounts.monthlyRatePkr,
            dailyRateSnapshot: amounts.dailyRatePkr,
            eligibleMessOffDays,
            messOffDeduction: amounts.messOffDeductionPkr,
            refundableSecurity: amounts.refundableSecurityPkr,
            baseMessAmount: amounts.baseMessAmountPkr,
            adjustmentsTotal: '0.00',
            lateFineScheduleSnapshot:
              scheduleSnapshot as unknown as Record<string, unknown>,
            lateFineApplied: '0.00',
            totalPayable: amounts.totalPayablePkr,
            status: InvoiceStatus.UNPAID,
            roomNumberSnapshot: activeAllocation?.room?.roomNumber ?? null,
            hasAttendanceDiscrepancy: discrepancyCount > 0,
            discrepancyCount,
            generatedByUserId: currentUser.sub,
          });

          const saved = await manager.save(MessInvoice, entity);
          saved.student = student;
          saved.hostel = student.hostel!;

          await this.auditService.record(
            {
              actorUserId: currentUser.sub,
              actorRole: currentUser.role,
              action: AuditAction.MESS_INVOICE_GENERATED,
              entityType: 'MessInvoice',
              entityId: saved.id,
              hostelId: saved.hostelId,
              newValues: {
                challanNumber: saved.challanNumber,
                oneBillReference: saved.oneBillReference,
                studentId: saved.studentId,
                billingMonth: saved.billingMonth,
                eligibleMessOffDays: saved.eligibleMessOffDays,
                messOffDeduction: saved.messOffDeduction,
                totalPayable: saved.totalPayable,
                discrepancyCount: saved.discrepancyCount,
              },
            },
            manager,
          );

          savedList.push(saved);
        }

        return { savedList, skippedCount };
      },
    );

    return {
      billingMonth: dto.billingMonth,
      hostelId: dto.hostelId ?? null,
      generatedCount: createdInvoices.savedList.length,
      skippedCount: createdInvoices.skippedCount,
      invoices: createdInvoices.savedList.map((inv) =>
        toMessInvoiceResponseDto({
          invoice: inv,
          asOfDatePkt: todayPkt,
          verification: null,
          adjustments: [],
          adjustmentsCount: 0,
        }),
      ),
    };
  }

  async getMyInvoices(
    query: QueryMyMessInvoicesDto,
    currentUser: AuthenticatedUser,
  ): Promise<MyMessInvoicesResult> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
    });
    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;

    const allStudentInvoices = await this.invoiceRepo.find({
      where: { studentId: student.id },
      relations: { student: { user: true }, hostel: true },
      order: { billingMonth: 'DESC', createdAt: 'DESC' },
    });

    const allIds = allStudentInvoices.map((inv) => inv.id);
    const verificationsMap = await this.loadVerificationsMap(allIds);

    let unpaidCount = 0;
    let pendingVerificationCount = 0;
    let paidCount = 0;
    let outstandingPaisas = 0;
    let nextDueDate: string | null = null;

    for (const inv of allStudentInvoices) {
      if (inv.status === InvoiceStatus.PAID) {
        paidCount++;
        continue;
      }
      if (inv.status === InvoiceStatus.UNPAID) {
        unpaidCount++;
      } else if (inv.status === InvoiceStatus.PENDING_VERIFICATION) {
        pendingVerificationCount++;
      }

      const dto = toMessInvoiceResponseDto({
        invoice: inv,
        asOfDatePkt: todayPkt,
        verification: verificationsMap.get(inv.id) ?? null,
      });
      outstandingPaisas += pkrToPaisas(dto.currentTotalPayable);
      if (nextDueDate === null || inv.dueDate < nextDueDate) {
        nextDueDate = inv.dueDate;
      }
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.invoiceRepo
      .createQueryBuilder('invoice')
      .leftJoinAndSelect('invoice.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('invoice.hostel', 'hostel')
      .where('invoice.studentId = :studentId', { studentId: student.id })
      .orderBy('invoice.billingMonth', 'DESC')
      .addOrderBy('invoice.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('invoice.status = :status', { status: query.status });
    }
    if (query.billingMonth) {
      qb.andWhere('invoice.billingMonth = :billingMonth', {
        billingMonth: query.billingMonth,
      });
    }

    const totalItems = await qb.getCount();
    const pagedInvoices = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const pagedIds = pagedInvoices.map((i) => i.id);
    const adjCountMap = await this.loadAdjustmentCountsMap(pagedIds);

    return {
      data: {
        overview: {
          totalInvoices: allStudentInvoices.length,
          unpaidCount,
          pendingVerificationCount,
          paidCount,
          outstandingTotalPkr: paisasToPkr(outstandingPaisas),
          nextDueDate,
        },
        invoices: pagedInvoices.map((inv) =>
          toMessInvoiceResponseDto({
            invoice: inv,
            asOfDatePkt: todayPkt,
            verification: verificationsMap.get(inv.id) ?? null,
            adjustmentsCount: adjCountMap.get(inv.id) ?? 0,
          }),
        ),
      },
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getInvoices(
    query: QueryMessInvoicesDto,
    currentUser: AuthenticatedUser,
  ): Promise<PaginatedMessInvoicesResult> {
    let effectiveHostelId = query.hostelId;
    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (query.hostelId && query.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only view mess invoices for your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      effectiveHostelId = currentUser.assignedHostelId;
    }

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.invoiceRepo
      .createQueryBuilder('invoice')
      .leftJoinAndSelect('invoice.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('invoice.hostel', 'hostel')
      .orderBy('invoice.billingMonth', 'DESC')
      .addOrderBy('invoice.createdAt', 'DESC');

    if (effectiveHostelId) {
      qb.andWhere('invoice.hostelId = :hostelId', {
        hostelId: effectiveHostelId,
      });
    }
    if (query.studentId) {
      qb.andWhere('invoice.studentId = :studentId', {
        studentId: query.studentId,
      });
    }
    if (query.billingMonth) {
      qb.andWhere('invoice.billingMonth = :billingMonth', {
        billingMonth: query.billingMonth,
      });
    }
    if (query.status) {
      qb.andWhere('invoice.status = :status', { status: query.status });
    }
    if (query.hasDiscrepancyOnly) {
      qb.andWhere('invoice.hasAttendanceDiscrepancy = true');
    }
    if (query.overdueOnly) {
      qb.andWhere('invoice.status IN (:...unpaidStatuses)', {
        unpaidStatuses: [
          InvoiceStatus.UNPAID,
          InvoiceStatus.PENDING_VERIFICATION,
        ],
      });
      qb.andWhere('invoice.dueDate < :todayPkt', { todayPkt });
    }
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        '(student.cmsId ILIKE :term OR user.fullName ILIKE :term OR invoice.challanNumber ILIKE :term OR invoice.oneBillReference ILIKE :term)',
        { term },
      );
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const ids = items.map((i) => i.id);
    const [verificationsMap, adjCountMap] = await Promise.all([
      this.loadVerificationsMap(ids),
      this.loadAdjustmentCountsMap(ids),
    ]);

    return {
      data: items.map((inv) =>
        toMessInvoiceResponseDto({
          invoice: inv,
          asOfDatePkt: todayPkt,
          verification: verificationsMap.get(inv.id) ?? null,
          adjustmentsCount: adjCountMap.get(inv.id) ?? 0,
        }),
      ),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getInvoiceById(
    invoiceId: string,
    currentUser: AuthenticatedUser,
  ): Promise<MessInvoiceResponseDto> {
    const invoice = await this.findScopedInvoiceOrThrow(invoiceId, currentUser);
    return this.buildDetailedDto(invoice);
  }

  async getChallanPdf(
    invoiceId: string,
    currentUser: AuthenticatedUser,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const dto = await this.getInvoiceById(invoiceId, currentUser);
    const buffer = generateNustChallanPdfBuffer({
      challanNumber: dto.challanNumber,
      oneBillReference: dto.oneBillReference,
      billingMonth: dto.billingMonth,
      issueDate: dto.issueDate,
      dueDate: dto.dueDate,
      studentName: dto.student.fullName,
      cmsId: dto.student.cmsId,
      guardianName: dto.student.guardianName,
      school: dto.student.school,
      department: dto.student.department,
      hostelName: dto.hostel.name,
      hostelCode: dto.hostel.code,
      roomNumber: dto.roomNumberSnapshot,
      monthlyRatePkr: dto.monthlyRateSnapshot,
      eligibleMessOffDays: dto.eligibleMessOffDays,
      messOffDeductionPkr: dto.messOffDeduction,
      baseMessAmountPkr: dto.baseMessAmount,
      refundableSecurityPkr: dto.refundableSecurity,
      adjustmentsTotalPkr: dto.adjustmentsTotal,
      lateFineAppliedPkr: dto.lateFineApplied,
      currentTotalPayablePkr: dto.currentTotalPayable,
      lateFineStages: dto.lateFineSchedule.stages,
      status: dto.status,
    });

    return {
      filename: `${dto.challanNumber}.pdf`,
      buffer,
    };
  }

  async addAdjustment(
    invoiceId: string,
    dto: CreateInvoiceAdjustmentDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessInvoiceResponseDto> {
    const deltaPaisas = pkrToPaisas(dto.amountDelta);
    if (deltaPaisas === 0) {
      throw new ConflictException({
        message: 'Adjustment amountDelta must be non-zero',
        code: 'INVALID_INVOICE_ADJUSTMENT',
      });
    }

    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const invoice = await manager.findOne(MessInvoice, {
        where: { id: invoiceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!invoice) {
        throw new NotFoundException({
          message: 'Mess invoice not found',
          code: 'MESS_INVOICE_NOT_FOUND',
        });
      }

      if (invoice.status === InvoiceStatus.PAID) {
        throw new ConflictException({
          message: 'Cannot adjust an already paid mess invoice',
          code: 'INVOICE_ALREADY_PAID',
        });
      }

      const snapshot = (invoice.lateFineScheduleSnapshot ?? {
        mode: LateFineMode.REPLACEMENT,
        stages: [],
      }) as unknown as LateFineScheduleSnapshot;

      const prevEval = evaluateLateFine({
        dueDate: invoice.dueDate,
        asOfDatePkt: todayPkt,
        baseMessAmountPkr: invoice.baseMessAmount,
        adjustmentsTotalPkr: invoice.adjustmentsTotal,
        scheduleSnapshot: snapshot,
      });

      const previousTotalPaisas =
        Math.max(
          0,
          pkrToPaisas(invoice.baseMessAmount) +
            pkrToPaisas(invoice.adjustmentsTotal),
        ) +
        pkrToPaisas(invoice.refundableSecurity) +
        pkrToPaisas(prevEval.lateFinePkr);

      const newAdjustmentsTotalPaisas =
        pkrToPaisas(invoice.adjustmentsTotal) + deltaPaisas;
      const newPrincipalPaisas =
        pkrToPaisas(invoice.baseMessAmount) + newAdjustmentsTotalPaisas;
      const newSubtotalBeforeFine =
        newPrincipalPaisas + pkrToPaisas(invoice.refundableSecurity);

      if (newPrincipalPaisas < 0 || newSubtotalBeforeFine < 0) {
        throw new ConflictException({
          message: 'Adjustment would reduce the invoice balance below zero',
          code: 'INVALID_INVOICE_ADJUSTMENT',
        });
      }

      const newAdjustmentsTotalPkr = paisasToPkr(newAdjustmentsTotalPaisas);
      const nextEval = evaluateLateFine({
        dueDate: invoice.dueDate,
        asOfDatePkt: todayPkt,
        baseMessAmountPkr: invoice.baseMessAmount,
        adjustmentsTotalPkr: newAdjustmentsTotalPkr,
        scheduleSnapshot: snapshot,
      });

      const newTotalPaisas =
        newSubtotalBeforeFine + pkrToPaisas(nextEval.lateFinePkr);
      const previousTotalPkr = paisasToPkr(previousTotalPaisas);
      const newTotalPkr = paisasToPkr(newTotalPaisas);

      const adj = manager.create(MessInvoiceAdjustment, {
        invoiceId: invoice.id,
        adjustedByUserId: currentUser.sub,
        amountDelta: paisasToPkr(deltaPaisas),
        previousTotalPayable: previousTotalPkr,
        newTotalPayable: newTotalPkr,
        reason: dto.reason,
      });
      await manager.save(MessInvoiceAdjustment, adj);

      invoice.adjustmentsTotal = newAdjustmentsTotalPkr;
      invoice.lateFineApplied = nextEval.lateFinePkr;
      invoice.totalPayable = newTotalPkr;
      await manager.save(MessInvoice, invoice);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MESS_INVOICE_ADJUSTED,
          entityType: 'MessInvoice',
          entityId: invoice.id,
          hostelId: invoice.hostelId,
          previousValues: {
            adjustmentsTotal: paisasToPkr(
              newAdjustmentsTotalPaisas - deltaPaisas,
            ),
            totalPayable: previousTotalPkr,
          },
          newValues: {
            amountDelta: paisasToPkr(deltaPaisas),
            adjustmentsTotal: newAdjustmentsTotalPkr,
            totalPayable: newTotalPkr,
          },
          reason: dto.reason,
        },
        manager,
      );

      return invoice.id;
    });

    const reloaded = await this.loadInvoiceWithRelationsOrFail(updatedId);
    return this.buildDetailedDto(reloaded);
  }

  async markPendingVerification(
    invoiceId: string,
    _dto: MarkPendingVerificationDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessInvoiceResponseDto> {
    const updatedId = await this.dataSource.transaction(async (manager) => {
      const invoice = await manager.findOne(MessInvoice, {
        where: { id: invoiceId },
        lock: { mode: 'pessimistic_write' },
      });

      const student = await manager.findOne(Student, {
        where: { userId: currentUser.sub },
      });

      if (!invoice || !student || invoice.studentId !== student.id) {
        throw new ForbiddenException({
          message: 'You do not have permission to access this mess invoice',
          code: 'FORBIDDEN',
        });
      }

      if (invoice.status === InvoiceStatus.PAID) {
        throw new ConflictException({
          message: 'This mess invoice has already been paid',
          code: 'INVOICE_ALREADY_PAID',
        });
      }

      if (invoice.status === InvoiceStatus.UNPAID) {
        invoice.status = InvoiceStatus.PENDING_VERIFICATION;
        await manager.save(MessInvoice, invoice);
      }

      return invoice.id;
    });

    const reloaded = await this.loadInvoiceWithRelationsOrFail(updatedId);
    return this.buildDetailedDto(reloaded);
  }

  async verifyPayment(
    invoiceId: string,
    dto: VerifyMessPaymentDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessInvoiceResponseDto> {
    const paidAtDate = new Date(dto.paidAt);
    if (Number.isNaN(paidAtDate.getTime())) {
      throw new BadRequestException({
        message: 'paidAt must be a valid ISO date timestamp',
        code: 'VALIDATION_ERROR',
      });
    }

    const paidAtDatePkt = getZonedDateAndMinutes(
      'Asia/Karachi',
      paidAtDate,
    ).dateStr;
    const verifiedPaisas = pkrToPaisas(dto.amountVerified);

    const updatedId = await this.dataSource.transaction(async (manager) => {
      const invoice = await manager.findOne(MessInvoice, {
        where: { id: invoiceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!invoice) {
        throw new NotFoundException({
          message: 'Mess invoice not found',
          code: 'MESS_INVOICE_NOT_FOUND',
        });
      }

      if (invoice.status === InvoiceStatus.PAID) {
        throw new ConflictException({
          message: 'This mess invoice has already been marked as PAID',
          code: 'INVOICE_ALREADY_PAID',
        });
      }

      const snapshot = (invoice.lateFineScheduleSnapshot ?? {
        mode: LateFineMode.REPLACEMENT,
        stages: [],
      }) as unknown as LateFineScheduleSnapshot;

      const evaluatedAtPaid = evaluateLateFine({
        dueDate: invoice.dueDate,
        asOfDatePkt: paidAtDatePkt,
        baseMessAmountPkr: invoice.baseMessAmount,
        adjustmentsTotalPkr: invoice.adjustmentsTotal,
        scheduleSnapshot: snapshot,
      });

      const principalPaisas = Math.max(
        0,
        pkrToPaisas(invoice.baseMessAmount) +
          pkrToPaisas(invoice.adjustmentsTotal),
      );
      const expectedTotalPaisas =
        principalPaisas +
        pkrToPaisas(invoice.refundableSecurity) +
        pkrToPaisas(evaluatedAtPaid.lateFinePkr);

      if (verifiedPaisas !== expectedTotalPaisas) {
        throw new ConflictException({
          message: `Full payment required: expected PKR ${paisasToPkr(expectedTotalPaisas)} as of ${paidAtDatePkt}, received PKR ${paisasToPkr(verifiedPaisas)}`,
          code: 'PARTIAL_OR_MISMATCHED_PAYMENT',
        });
      }

      const verifiedAt = new Date();
      const verification = manager.create(MessPaymentVerification, {
        invoiceId: invoice.id,
        responsibleDepartment: ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
        authorizedByName: dto.authorizedByName,
        recordedByUserId: currentUser.sub,
        paymentChannel: dto.paymentChannel,
        bankTransactionRef: dto.bankTransactionRef,
        amountVerified: paisasToPkr(verifiedPaisas),
        paidAt: paidAtDate,
        verifiedAt,
        remarks: dto.remarks ?? null,
      });
      await manager.save(MessPaymentVerification, verification);

      const previousStatus = invoice.status;
      invoice.status = InvoiceStatus.PAID;
      invoice.lateFineApplied = evaluatedAtPaid.lateFinePkr;
      invoice.totalPayable = paisasToPkr(expectedTotalPaisas);
      await manager.save(MessInvoice, invoice);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role,
          action: AuditAction.MESS_PAYMENT_VERIFIED,
          entityType: 'MessInvoice',
          entityId: invoice.id,
          hostelId: invoice.hostelId,
          previousValues: {
            status: previousStatus,
          },
          newValues: {
            status: InvoiceStatus.PAID,
            responsibleDepartment: ResponsibleDepartment.ACCOUNTS_DEPARTMENT,
            authorizedByName: dto.authorizedByName,
            paymentChannel: dto.paymentChannel,
            bankTransactionRef: dto.bankTransactionRef,
            amountVerified: paisasToPkr(verifiedPaisas),
            lateFineApplied: evaluatedAtPaid.lateFinePkr,
            paidAt: paidAtDate.toISOString(),
          },
          reason: dto.remarks ?? null,
        },
        manager,
      );

      return invoice.id;
    });

    const reloaded = await this.loadInvoiceWithRelationsOrFail(updatedId);
    return this.buildDetailedDto(reloaded);
  }

  private async findScopedInvoiceOrThrow(
    invoiceId: string,
    currentUser: AuthenticatedUser,
  ): Promise<MessInvoice> {
    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId },
      relations: { student: { user: true }, hostel: true },
    });

    if (currentUser.role === UserRole.STUDENT) {
      if (!invoice || invoice.student.userId !== currentUser.sub) {
        throw new ForbiddenException({
          message: 'You do not have permission to access this mess invoice',
          code: 'FORBIDDEN',
        });
      }
      return invoice;
    }

    if (currentUser.role === UserRole.HOSTEL_MANAGER) {
      if (!currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'No hostel assigned to this staff account',
          code: 'FORBIDDEN',
        });
      }
      if (!invoice) {
        throw new NotFoundException({
          message: 'Mess invoice not found',
          code: 'MESS_INVOICE_NOT_FOUND',
        });
      }
      if (invoice.hostelId !== currentUser.assignedHostelId) {
        throw new ForbiddenException({
          message: 'You can only access mess invoices in your assigned hostel',
          code: 'FORBIDDEN',
        });
      }
      return invoice;
    }

    if (!invoice) {
      throw new NotFoundException({
        message: 'Mess invoice not found',
        code: 'MESS_INVOICE_NOT_FOUND',
      });
    }

    return invoice;
  }

  private async loadInvoiceWithRelationsOrFail(
    invoiceId: string,
  ): Promise<MessInvoice> {
    const invoice = await this.invoiceRepo.findOne({
      where: { id: invoiceId },
      relations: { student: { user: true }, hostel: true },
    });
    if (!invoice) {
      throw new NotFoundException({
        message: 'Mess invoice not found',
        code: 'MESS_INVOICE_NOT_FOUND',
      });
    }
    return invoice;
  }

  private async buildDetailedDto(
    invoice: MessInvoice,
  ): Promise<MessInvoiceResponseDto> {
    const todayPkt = getZonedDateAndMinutes('Asia/Karachi').dateStr;
    const [adjustments, verification] = await Promise.all([
      this.adjustmentRepo.find({
        where: { invoiceId: invoice.id },
        relations: { adjustedByUser: true },
        order: { createdAt: 'ASC' },
      }),
      this.verificationRepo.findOne({
        where: { invoiceId: invoice.id },
        relations: { recordedByUser: true },
      }),
    ]);

    return toMessInvoiceResponseDto({
      invoice,
      asOfDatePkt: todayPkt,
      verification,
      adjustments,
      adjustmentsCount: adjustments.length,
      includeAdjustments: true,
    });
  }

  private async loadVerificationsMap(
    invoiceIds: string[],
  ): Promise<Map<string, MessPaymentVerification>> {
    const map = new Map<string, MessPaymentVerification>();
    if (invoiceIds.length === 0) {
      return map;
    }
    const verifications = await this.verificationRepo.find({
      where: { invoiceId: In(invoiceIds) },
      relations: { recordedByUser: true },
    });
    for (const v of verifications) {
      map.set(v.invoiceId, v);
    }
    return map;
  }

  private async loadAdjustmentCountsMap(
    invoiceIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (invoiceIds.length === 0) {
      return map;
    }
    const rows = await this.adjustmentRepo
      .createQueryBuilder('adj')
      .select('adj.invoiceId', 'invoiceId')
      .addSelect('COUNT(adj.id)', 'cnt')
      .where('adj.invoiceId IN (:...ids)', { ids: invoiceIds })
      .groupBy('adj.invoiceId')
      .getRawMany<{ invoiceId: string; cnt: string }>();

    for (const row of rows) {
      map.set(row.invoiceId, Number(row.cnt));
    }
    return map;
  }
}
