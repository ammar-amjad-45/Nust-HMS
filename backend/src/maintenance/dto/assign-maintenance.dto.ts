import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MaintenancePriority } from '../../common/constants/enums';

export class AssignMaintenanceDto {
  @ApiProperty({
    description: 'Assigned maintenance technician / worker name',
    example: 'Ustad Bashir (Electrician)',
    minLength: 2,
    maxLength: 150,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(150)
  assignedToName: string;

  @ApiPropertyOptional({
    description: 'Technician phone or extension number',
    example: '+923001234567',
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(50)
  assignedToContact?: string;

  @ApiPropertyOptional({
    enum: MaintenancePriority,
    description: 'Optional priority adjustment when triaging/assigning',
  })
  @IsOptional()
  @IsEnum(MaintenancePriority)
  priority?: MaintenancePriority;

  @ApiPropertyOptional({
    description: 'Optional assignment remarks',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}
