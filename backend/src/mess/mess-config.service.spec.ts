import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  LateFineMode,
  StaffTitle,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { SystemSetting } from '../system-config/entities/system-setting.entity';
import { MessConfigService } from './mess-config.service';

describe('MessConfigService', () => {
  let service: MessConfigService;
  let settingRepo: { findOne: jest.Mock };
  let managerMock: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let auditService: { record: jest.Mock };

  const adminActor: AuthenticatedUser = {
    sub: 'admin-1',
    identifier: 'admin.hms',
    role: UserRole.SYSTEM_ADMIN,
    staffTitle: StaffTitle.ADMIN,
    assignedHostelId: null,
    studentId: null,
  };

  beforeEach(() => {
    settingRepo = { findOne: jest.fn() };
    managerMock = {
      findOne: jest.fn(),
      create: jest.fn((_entity, data) => data),
      save: jest.fn((_entity, data) =>
        Promise.resolve({
          id: data.id ?? 'setting-1',
          updatedAt: new Date('2026-12-13T16:00:00.000Z'),
          ...data,
        }),
      ),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: typeof managerMock) => Promise<unknown>) =>
        cb(managerMock),
      ),
    };
    auditService = { record: jest.fn().mockResolvedValue({}) };

    service = new MessConfigService(
      settingRepo as any,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('returns default mess billing policy when no row exists', async () => {
    settingRepo.findOne.mockResolvedValue(null);
    const config = await service.getMessConfig();
    expect(config.monthlyRatePkr).toBe('20700.00');
    expect(config.maxMessOffDaysPerMonth).toBe(12);
    expect(config.lateFineStages).toHaveLength(3);
  });

  it('rejects non-ascending lateFineStages or zero/negative monthlyRatePkr', async () => {
    await expect(
      service.updateMessConfig({ monthlyRatePkr: '0.00' }, adminActor),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_MESS_BILLING_CONFIG' },
    });

    await expect(
      service.updateMessConfig(
        {
          lateFineStages: [
            { stage: 1, daysAfterDueDate: 10, percentage: 5 },
            { stage: 2, daysAfterDueDate: 5, percentage: 10 },
          ],
        },
        adminActor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('updates mess billing config, formats fixed 2-decimal PKR string, and writes audit log', async () => {
    managerMock.findOne.mockResolvedValue({
      id: 'setting-1',
      value: {
        monthlyRatePkr: '20700.00',
        referenceDaysPerMonth: 31,
        maxMessOffDaysPerMonth: 12,
        defaultDueDayOfMonth: 10,
        lateFineMode: LateFineMode.REPLACEMENT,
        lateFineStages: [{ stage: 1, daysAfterDueDate: 1, percentage: 5 }],
        effectiveFrom: '2026-12-01T00:00:00.000Z',
      },
    });

    const updated = await service.updateMessConfig(
      {
        monthlyRatePkr: '21500',
        lateFineMode: LateFineMode.CUMULATIVE,
        reason: 'Revised monthly rate',
      },
      adminActor,
    );

    expect(updated.monthlyRatePkr).toBe('21500.00');
    expect(updated.lateFineMode).toBe(LateFineMode.CUMULATIVE);
    expect(managerMock.save).toHaveBeenCalledWith(
      SystemSetting,
      expect.anything(),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.MESS_BILLING_CONFIG_UPDATED,
        previousValues: expect.objectContaining({ monthlyRatePkr: '20700.00' }),
        newValues: expect.objectContaining({ monthlyRatePkr: '21500.00' }),
        reason: 'Revised monthly rate',
      }),
      managerMock,
    );
  });
});
