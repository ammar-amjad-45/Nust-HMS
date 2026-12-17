import { EntityManager } from 'typeorm';
import {
  AuditAction,
  AuditResult,
  UserRole,
} from '../common/constants/enums';
import { AuditService } from './audit.service';
import { AuditLog } from './entities/audit-log.entity';

describe('AuditService', () => {
  let service: AuditService;
  let auditLogRepo: {
    create: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let qbMock: {
    leftJoinAndSelect: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    skip: jest.Mock;
    take: jest.Mock;
    getManyAndCount: jest.Mock;
  };

  beforeEach(() => {
    qbMock = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn(),
    };

    auditLogRepo = {
      create: jest.fn((data) => data),
      save: jest.fn((data) =>
        Promise.resolve({
          id: 'audit-1',
          createdAt: new Date('2026-12-13T10:00:00.000Z'),
          ...data,
        }),
      ),
      createQueryBuilder: jest.fn().mockReturnValue(qbMock),
    };

    service = new AuditService(auditLogRepo as any);
  });

  describe('record', () => {
    it('writes an append-only audit log using the default repository', async () => {
      const saved = await service.record({
        actorUserId: 'user-1',
        actorRole: UserRole.SYSTEM_ADMIN,
        action: AuditAction.HOSTEL_CREATED,
        entityType: 'hostels',
        entityId: 'hostel-1',
        hostelId: 'hostel-1',
        newValues: { code: 'ZAK' },
        reason: 'Initial setup',
      });

      expect(auditLogRepo.create).toHaveBeenCalledWith({
        actorUserId: 'user-1',
        actorRole: UserRole.SYSTEM_ADMIN,
        action: AuditAction.HOSTEL_CREATED,
        entityType: 'hostels',
        entityId: 'hostel-1',
        hostelId: 'hostel-1',
        previousValues: null,
        newValues: { code: 'ZAK' },
        reason: 'Initial setup',
        result: AuditResult.SUCCESS,
      });
      expect(auditLogRepo.save).toHaveBeenCalled();
      expect(saved.id).toBe('audit-1');
    });

    it('writes using a supplied transaction EntityManager when provided', async () => {
      const txRepo = {
        create: jest.fn((data) => data),
        save: jest.fn((data) =>
          Promise.resolve({ id: 'tx-audit-1', ...data }),
        ),
      };
      const manager = {
        getRepository: jest.fn().mockReturnValue(txRepo),
      } as unknown as EntityManager;

      const saved = await service.record(
        {
          action: AuditAction.ROOM_BED_ALLOCATED,
          entityType: 'room_allocations',
          result: AuditResult.FAILURE,
        },
        manager,
      );

      expect(manager.getRepository).toHaveBeenCalledWith(AuditLog);
      expect(txRepo.save).toHaveBeenCalled();
      expect(auditLogRepo.save).not.toHaveBeenCalled();
      expect(saved.id).toBe('tx-audit-1');
    });
  });

  describe('findAll', () => {
    it('applies filters, descending order, pagination, and maps DTO without leaking passwordHash', async () => {
      const logEntity = {
        id: 'audit-uuid-1',
        actorUserId: 'user-1',
        actorUser: {
          id: 'user-1',
          fullName: 'Zakariya Hostel Manager',
          identifier: 'mgr.zakariya',
          passwordHash: '$2b$12$secret',
        },
        actorRole: UserRole.HOSTEL_MANAGER,
        action: AuditAction.ROOM_BED_ALLOCATED,
        entityType: 'room_allocations',
        entityId: 'alloc-1',
        hostelId: 'hostel-1',
        hostel: { id: 'hostel-1', name: 'Zakariya Hostel' },
        previousValues: null,
        newValues: { bedId: 'bed-1' },
        reason: 'Semester allocation',
        result: AuditResult.SUCCESS,
        createdAt: new Date('2026-12-13T10:00:00.000Z'),
      } as unknown as AuditLog;

      qbMock.getManyAndCount.mockResolvedValue([[logEntity], 25]);

      const result = await service.findAll(
        {
          page: 2,
          limit: 10,
          actorUserId: 'user-1',
          actorRole: UserRole.HOSTEL_MANAGER,
          hostelId: 'hostel-1',
          action: AuditAction.ROOM_BED_ALLOCATED,
          entityType: 'room_allocations',
          fromDate: '2026-12-01',
          toDate: '2026-12-31',
        },
        {
          sub: 'admin-1',
          identifier: 'admin.hms',
          role: UserRole.SYSTEM_ADMIN,
          staffTitle: null,
          assignedHostelId: null,
          studentId: null,
          confidentialComplaintsAuthorized: true,
        },
      );

      expect(qbMock.andWhere).toHaveBeenCalledTimes(7);
      expect(qbMock.orderBy).toHaveBeenCalledWith('audit.createdAt', 'DESC');
      expect(qbMock.skip).toHaveBeenCalledWith(10);
      expect(qbMock.take).toHaveBeenCalledWith(10);
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        totalItems: 25,
        totalPages: 3,
      });
      expect(result.data).toEqual([
        {
          id: 'audit-uuid-1',
          actorUserId: 'user-1',
          actorName: 'Zakariya Hostel Manager',
          actorIdentifier: 'mgr.zakariya',
          actorRole: UserRole.HOSTEL_MANAGER,
          action: AuditAction.ROOM_BED_ALLOCATED,
          entityType: 'room_allocations',
          entityId: 'alloc-1',
          hostelId: 'hostel-1',
          hostelName: 'Zakariya Hostel',
          previousValues: null,
          newValues: { bedId: 'bed-1' },
          reason: 'Semester allocation',
          result: AuditResult.SUCCESS,
          createdAt: '2026-12-13T10:00:00.000Z',
        },
      ]);
      expect(JSON.stringify(result)).not.toContain('passwordHash');
    });

    it('uses defaults when no query parameters are supplied and returns 0 totalPages when empty', async () => {
      qbMock.getManyAndCount.mockResolvedValue([[], 0]);

      const result = await service.findAll({});
      expect(qbMock.skip).toHaveBeenCalledWith(0);
      expect(qbMock.take).toHaveBeenCalledWith(20);
      expect(result).toEqual({
        data: [],
        meta: {
          page: 1,
          limit: 20,
          totalItems: 0,
          totalPages: 0,
        },
      });
    });
  });
});
