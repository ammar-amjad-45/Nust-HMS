import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { MaintenanceStatus } from '../../common/constants/enums';

export class UpdateMaintenanceStatusDto {
  @ApiProperty({
    enum: [MaintenanceStatus.IN_PROGRESS, MaintenanceStatus.COMPLETED],
    example: MaintenanceStatus.IN_PROGRESS,
  })
  @IsEnum(MaintenanceStatus)
  status: MaintenanceStatus;

  @ApiPropertyOptional({
    description: 'Staff progress or completion remarks',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(1000)
  completionRemarks?: string;

  @ApiPropertyOptional({
    description: 'Optional URL/path to completion evidence photo',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  @Matches(/^(https?:\/\/|\/).+/i, {
    message:
      'completionEvidenceUrl must be a valid HTTP(S) URL or relative path',
  })
  completionEvidenceUrl?: string;
}
