import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  LateFineMode,
  UserRole,
} from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { SystemSetting } from '../system-config/entities/system-setting.entity';
import {
  LateFineStageResponseDto,
  MessConfigResponseDto,
} from './dto/mess-config-menu-feedback.response.dto';
import { UpdateMessConfigDto } from './dto/update-mess-config.dto';

const MESS_BILLING_POLICY_KEY = 'mess_billing_policy';

const DEFAULT_MESS_POLICY = {
  monthlyRatePkr: '20700.00',
  referenceDaysPerMonth: 31,
  maxMessOffDaysPerMonth: 12,
  defaultDueDayOfMonth: 10,
  lateFineMode: LateFineMode.REPLACEMENT,
  lateFineStages: [
    { stage: 1, daysAfterDueDate: 1, percentage: 5 },
    { stage: 2, daysAfterDueDate: 10, percentage: 10 },
    { stage: 3, daysAfterDueDate: 20, percentage: 15 },
  ] as LateFineStageResponseDto[],
  effectiveFrom: '2026-12-01T00:00:00.000Z',
};

@Injectable()
export class MessConfigService {
  constructor(
    @InjectRepository(SystemSetting)
    private readonly settingRepo: Repository<SystemSetting>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async getMessConfig(): Promise<MessConfigResponseDto> {
    const setting = await this.settingRepo.findOne({
      where: { key: MESS_BILLING_POLICY_KEY },
    });

    if (!setting) {
      return {
        ...DEFAULT_MESS_POLICY,
        updatedAt: new Date(0).toISOString(),
      };
    }

    return this.mapSettingToDto(setting);
  }

  async updateMessConfig(
    dto: UpdateMessConfigDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessConfigResponseDto> {
    let formattedMonthlyRate: string | undefined;
    if (dto.monthlyRatePkr !== undefined) {
      const numeric = Number(dto.monthlyRatePkr);
      if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 1000000) {
        throw new BadRequestException({
          message: 'monthlyRatePkr must be a positive amount up to 1000000.00',
          code: 'INVALID_MESS_BILLING_CONFIG',
        });
      }
      formattedMonthlyRate = numeric.toFixed(2);
    }

    if (dto.lateFineStages !== undefined) {
      this.assertValidLateFineStages(dto.lateFineStages);
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      let setting = await manager.findOne(SystemSetting, {
        where: { key: MESS_BILLING_POLICY_KEY },
        lock: { mode: 'pessimistic_write' },
      });

      const previousPolicy = setting
        ? this.extractPolicy(setting.value)
        : { ...DEFAULT_MESS_POLICY };

      const mergedPolicy = {
        monthlyRatePkr: formattedMonthlyRate ?? previousPolicy.monthlyRatePkr,
        referenceDaysPerMonth:
          dto.referenceDaysPerMonth ?? previousPolicy.referenceDaysPerMonth,
        maxMessOffDaysPerMonth:
          dto.maxMessOffDaysPerMonth ?? previousPolicy.maxMessOffDaysPerMonth,
        defaultDueDayOfMonth:
          dto.defaultDueDayOfMonth ?? previousPolicy.defaultDueDayOfMonth,
        lateFineMode: dto.lateFineMode ?? previousPolicy.lateFineMode,
        lateFineStages: dto.lateFineStages ?? previousPolicy.lateFineStages,
        effectiveFrom: dto.effectiveFrom
          ? new Date(dto.effectiveFrom).toISOString()
          : previousPolicy.effectiveFrom,
      };

      const effectiveDate = new Date(mergedPolicy.effectiveFrom);

      if (!setting) {
        setting = manager.create(SystemSetting, {
          key: MESS_BILLING_POLICY_KEY,
          value: mergedPolicy,
          description:
            'Monthly mess billing rate, mess-off allowance, due day, and late-fine stages policy',
          updatedByUserId: currentUser.sub,
          effectiveFrom: effectiveDate,
        });
      } else {
        setting.value = mergedPolicy;
        setting.updatedByUserId = currentUser.sub;
        setting.effectiveFrom = effectiveDate;
      }

      const persisted = await manager.save(SystemSetting, setting);

      await this.auditService.record(
        {
          actorUserId: currentUser.sub,
          actorRole: currentUser.role as UserRole,
          action: AuditAction.MESS_BILLING_CONFIG_UPDATED,
          entityType: 'system_settings',
          entityId: persisted.id,
          hostelId: null,
          previousValues: previousPolicy,
          newValues: mergedPolicy,
          reason: dto.reason ?? null,
        },
        manager,
      );

      return persisted;
    });

    return this.mapSettingToDto(saved);
  }

  private assertValidLateFineStages(
    stages: LateFineStageResponseDto[],
  ): void {
    const seenStages = new Set<number>();
    for (let i = 0; i < stages.length; i++) {
      const curr = stages[i];
      if (seenStages.has(curr.stage)) {
        throw new BadRequestException({
          message: 'lateFineStages must have unique stage numbers',
          code: 'INVALID_MESS_BILLING_CONFIG',
        });
      }
      seenStages.add(curr.stage);

      if (i > 0 && curr.daysAfterDueDate <= stages[i - 1].daysAfterDueDate) {
        throw new BadRequestException({
          message:
            'lateFineStages must be strictly ordered by ascending daysAfterDueDate',
          code: 'INVALID_MESS_BILLING_CONFIG',
        });
      }
    }
  }

  private extractPolicy(
    raw: Record<string, unknown>,
  ): typeof DEFAULT_MESS_POLICY {
    return {
      monthlyRatePkr:
        typeof raw.monthlyRatePkr === 'string'
          ? raw.monthlyRatePkr
          : DEFAULT_MESS_POLICY.monthlyRatePkr,
      referenceDaysPerMonth:
        typeof raw.referenceDaysPerMonth === 'number'
          ? raw.referenceDaysPerMonth
          : DEFAULT_MESS_POLICY.referenceDaysPerMonth,
      maxMessOffDaysPerMonth:
        typeof raw.maxMessOffDaysPerMonth === 'number'
          ? raw.maxMessOffDaysPerMonth
          : DEFAULT_MESS_POLICY.maxMessOffDaysPerMonth,
      defaultDueDayOfMonth:
        typeof raw.defaultDueDayOfMonth === 'number'
          ? raw.defaultDueDayOfMonth
          : DEFAULT_MESS_POLICY.defaultDueDayOfMonth,
      lateFineMode:
        raw.lateFineMode === LateFineMode.CUMULATIVE ||
        raw.lateFineMode === LateFineMode.REPLACEMENT
          ? raw.lateFineMode
          : DEFAULT_MESS_POLICY.lateFineMode,
      lateFineStages: Array.isArray(raw.lateFineStages)
        ? (raw.lateFineStages as LateFineStageResponseDto[])
        : DEFAULT_MESS_POLICY.lateFineStages,
      effectiveFrom:
        typeof raw.effectiveFrom === 'string'
          ? raw.effectiveFrom
          : DEFAULT_MESS_POLICY.effectiveFrom,
    };
  }

  private mapSettingToDto(setting: SystemSetting): MessConfigResponseDto {
    const policy = this.extractPolicy(setting.value);
    return {
      ...policy,
      updatedAt: setting.updatedAt.toISOString(),
    };
  }
}
