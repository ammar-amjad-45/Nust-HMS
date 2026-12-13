import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AttendanceStatus,
  AuditAction,
  LeaveCancellationStatus,
  LeaveExtensionStatus,
  LeaveReturnStatus,
  LeaveStatus,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { LeaveExtension } from './entities/leave-extension.entity';
import { LeaveRequest } from './entities/leave-request.entity';
import { LeavesService } from './leaves.service';

describe('LeavesService', () => {
  let service: LeavesService;
  let leaveRepo: {
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let attendanceRepo: { find: jest.Mock };
  let studentRepo: { findOne: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    query: jest.Mock;
  };
  let qbMock: {
    leftJoinAndSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    skip: jest.Mock;
    take: jest.Mock;
    getOne: jest.Mock;
    getManyAndCount: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let auditService: { record: jest.Mock };

  const studentActor: AuthenticatedUser = {
    sub: 'user-stu-1',
    identifier: '401001',
    role: UserRole.STUDENT,
    staffTitle: null,
    assignedHostelId: 'hostel-zak',
    studentId: 'stu-1',
  };

  const managerActor: AuthenticatedUser = {
    sub: 'user-mgr-1',
    identifier: 'mgr.zakariya',
    role: UserRole.HOSTEL_MANAGER,
    staffTitle: StaffTitle.MANAGER,
    assignedHostelId: 'hostel-zak',
    studentId: null,
  };

  const makeHydratedLeave = (
    overrides: Partial<LeaveRequest> = {},
  ): LeaveRequest =>
    ({
      id: 'leave-1',
      referenceCode: 'LV-2026-0001',
      studentId: 'stu-1',
      student: {
        id: 'stu-1',
        userId: 'user-stu-1',
        cmsId: '401001',
        user: { fullName: 'Ahmed Raza' },
      },
      hostelId: 'hostel-zak',
      hostel: { id: 'hostel-zak', name: 'Zakariya Hostel', code: 'ZAK' },
      departureAt: new Date('2026-12-15T05:00:00.000Z'),
      expectedReturnAt: new Date('2026-12-20T13:00:00.000Z'),
      actualReturnAt: null,
      destination: 'Lahore',
      reason: 'Family event',
      supportingDocumentUrl: null,
      status: LeaveStatus.APPROVED,
      returnStatus: LeaveReturnStatus.AWAITING_RETURN,
      decidedByUser: null,
      decidedAt: null,
      managerRemarks: null,
      cancellationStatus: LeaveCancellationStatus.NONE,
      cancellationReason: null,
      cancellationRequestedAt: null,
      cancellationDecidedByUser: null,
      cancellationDecidedAt: null,
      cancellationDecisionRemarks: null,
      returnRecordedByUser: null,
      returnRecordedAt: null,
      returnRemarks: null,
      extensions: [],
      createdAt: new Date('2026-12-13T10:00:00.000Z'),
      updatedAt: new Date('2026-12-13T10:00:00.000Z'),
      ...overrides,
    }) as LeaveRequest;

  beforeEach(() => {
    qbMock = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
      getManyAndCount: jest.fn(),
    };
    leaveRepo = {
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn().mockReturnValue(qbMock),
    };
    attendanceRepo = { find: jest.fn().mockResolvedValue([]) };
    studentRepo = { findOne: jest.fn() };
    managerMock = {
      findOne: jest.fn(),
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({ id: data.id ?? 'leave-1', ...data }),
      ),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      query: jest.fn().mockResolvedValue([]),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new LeavesService(
      leaveRepo as any,
      attendanceRepo as any,
      studentRepo as any,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('rejects invalid departure/expectedReturn dates and overlapping leaves', async () => {
    await expect(
      service.createLeave(
        {
          departureAt: '2026-12-20T10:00:00Z',
          expectedReturnAt: '2026-12-15T10:00:00Z',
          destination: 'Lahore',
          reason: 'Visit home',
        },
        studentActor,
      ),
    ).rejects.toMatchObject({ response: { code: 'LEAVE_DATE_INVALID' } });

    managerMock.findOne.mockResolvedValueOnce({
      id: 'stu-1',
      hostelId: 'hostel-zak',
    });
    managerMock.query.mockResolvedValueOnce([{ id: 'existing-overlap' }]);

    await expect(
      service.createLeave(
        {
          departureAt: '2026-12-15T10:00:00+05:00',
          expectedReturnAt: '2026-12-20T18:00:00+05:00',
          destination: 'Lahore',
          reason: 'Visit home',
        },
        studentActor,
      ),
    ).rejects.toMatchObject({ response: { code: 'LEAVE_DATE_OVERLAP' } });
  });

  it('supports Tier-1 instant cancel on PENDING and blocks Tier-2 cancel after departureAt', async () => {
    managerMock.findOne
      .mockResolvedValueOnce({ id: 'stu-1' })
      .mockResolvedValueOnce({
        id: 'leave-1',
        studentId: 'stu-1',
        hostelId: 'hostel-zak',
        status: LeaveStatus.PENDING,
        cancellationStatus: LeaveCancellationStatus.NONE,
      });
    qbMock.getOne.mockResolvedValueOnce(
      makeHydratedLeave({
        status: LeaveStatus.CANCELLED,
        returnStatus: LeaveReturnStatus.NOT_APPLICABLE,
      }),
    );

    const cancelled = await service.cancelLeave(
      'leave-1',
      { reason: 'Changed plans' },
      studentActor,
    );
    expect(cancelled.status).toBe(LeaveStatus.CANCELLED);
    expect(cancelled.messOffSummary.rawDays).toBe(0);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.LEAVE_CANCELLED }),
      managerMock,
    );

    // Tier-2 post-departure -> LEAVE_ALREADY_DEPARTED
    managerMock.findOne
      .mockResolvedValueOnce({ id: 'stu-1' })
      .mockResolvedValueOnce({
        id: 'leave-2',
        studentId: 'stu-1',
        status: LeaveStatus.APPROVED,
        returnStatus: LeaveReturnStatus.AWAITING_RETURN,
        departureAt: new Date(Date.now() - 60_000),
      });

    await expect(
      service.cancelLeave('leave-2', { reason: 'Too late' }, studentActor),
    ).rejects.toMatchObject({ response: { code: 'LEAVE_ALREADY_DEPARTED' } });
  });

  it('enforces single pending extension and approves extension + updates expectedReturnAt', async () => {
    managerMock.findOne
      .mockResolvedValueOnce({ id: 'stu-1' })
      .mockResolvedValueOnce({
        id: 'leave-1',
        studentId: 'stu-1',
        status: LeaveStatus.APPROVED,
        returnStatus: LeaveReturnStatus.AWAITING_RETURN,
        expectedReturnAt: new Date('2026-12-20T13:00:00.000Z'),
      })
      .mockResolvedValueOnce({
        id: 'ext-pending',
        status: LeaveExtensionStatus.PENDING,
      });

    await expect(
      service.requestExtension(
        'leave-1',
        { requestedReturnAt: '2026-12-22T13:00:00.000Z', reason: 'Train delay' },
        studentActor,
      ),
    ).rejects.toMatchObject({
      response: { code: 'LEAVE_EXTENSION_ALREADY_PENDING' },
    });

    // Manager approves extension
    const newReturn = new Date('2026-12-22T13:00:00.000Z');
    managerMock.findOne
      .mockResolvedValueOnce({
        id: 'leave-1',
        studentId: 'stu-1',
        hostelId: 'hostel-zak',
        status: LeaveStatus.APPROVED,
        returnStatus: LeaveReturnStatus.AWAITING_RETURN,
        departureAt: new Date('2026-12-15T05:00:00.000Z'),
        expectedReturnAt: new Date('2026-12-20T13:00:00.000Z'),
      })
      .mockResolvedValueOnce({
        id: 'ext-1',
        leaveRequestId: 'leave-1',
        requestedReturnAt: newReturn,
        status: LeaveExtensionStatus.PENDING,
      });
    managerMock.query.mockResolvedValueOnce([]); // no overlap
    qbMock.getOne.mockResolvedValueOnce(
      makeHydratedLeave({ expectedReturnAt: newReturn }),
    );

    const updated = await service.decideExtension(
      'leave-1',
      'ext-1',
      { decision: 'APPROVED', remarks: 'Extended' },
      managerActor,
    );
    expect(updated.messOffSummary.rawDays).toBe(6);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.LEAVE_EXTENSION_DECIDED,
      }),
      managerMock,
    );
  });

  it('records early return, recalculates mess-off, and surfaces attendance discrepancy dates', async () => {
    const dep = new Date('2026-12-15T05:00:00.000Z');
    const earlyRet = new Date('2026-12-18T09:00:00.000Z'); // Dec 16, Dec 17 eligible

    managerMock.findOne.mockResolvedValueOnce({
      id: 'leave-1',
      hostelId: 'hostel-zak',
      status: LeaveStatus.APPROVED,
      returnStatus: LeaveReturnStatus.AWAITING_RETURN,
      departureAt: dep,
      actualReturnAt: null,
      cancellationStatus: LeaveCancellationStatus.NONE,
    });

    qbMock.getOne.mockResolvedValueOnce(
      makeHydratedLeave({
        actualReturnAt: earlyRet,
        returnStatus: LeaveReturnStatus.RETURNED,
      }),
    );
    attendanceRepo.find.mockResolvedValueOnce([
      {
        studentId: 'stu-1',
        attendanceDate: '2026-12-17',
        status: AttendanceStatus.PRESENT_GPS,
      },
    ]);

    const res = await service.recordReturn(
      'leave-1',
      { actualReturnAt: earlyRet.toISOString(), remarks: 'Early return' },
      managerActor,
    );

    expect(res.returnStatus).toBe(LeaveReturnStatus.RETURNED);
    expect(res.messOffSummary.eligibleDates).toEqual([
      '2026-12-16',
      '2026-12-17',
    ]);
    expect(res.hasAttendanceDiscrepancy).toBe(true);
    expect(res.attendanceDiscrepancyDates).toEqual(['2026-12-17']);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.LEAVE_RETURN_RECORDED }),
      managerMock,
    );
  });

  it('rejects return date earlier than departure and denies cross-hostel manager access', async () => {
    managerMock.findOne.mockResolvedValueOnce({
      id: 'leave-1',
      hostelId: 'hostel-zak',
      status: LeaveStatus.APPROVED,
      returnStatus: LeaveReturnStatus.AWAITING_RETURN,
      departureAt: new Date('2026-12-15T10:00:00Z'),
    });

    await expect(
      service.recordReturn(
        'leave-1',
        { actualReturnAt: '2026-12-14T10:00:00Z' },
        managerActor,
      ),
    ).rejects.toThrow(BadRequestException);

    qbMock.getOne.mockResolvedValueOnce(
      makeHydratedLeave({ hostelId: 'hostel-haj' }),
    );
    await expect(service.findById('leave-1', managerActor)).rejects.toThrow(
      ForbiddenException,
    );

    await expect(
      service.findAll({ hostelId: 'hostel-haj' }, managerActor),
    ).rejects.toThrow(ForbiddenException);
  });
});
