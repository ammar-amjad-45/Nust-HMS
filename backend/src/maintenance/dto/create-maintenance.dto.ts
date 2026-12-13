import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  MaintenanceCategory,
  MaintenancePriority,
} from '../../common/constants/enums';

export class CreateMaintenanceDto {
  @ApiProperty({
    enum: MaintenanceCategory,
    example: MaintenanceCategory.ELECTRICAL,
  })
  @IsEnum(MaintenanceCategory)
  category: MaintenanceCategory;

  @ApiPropertyOptional({
    enum: MaintenancePriority,
    default: MaintenancePriority.MEDIUM,
  })
  @IsOptional()
  @IsEnum(MaintenancePriority)
  priority?: MaintenancePriority;

  @ApiPropertyOptional({
    description:
      'Optional room UUID (defaults to student active allocated room if omitted)',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('4')
  roomId?: string;

  @ApiProperty({
    description: 'Specific location description within hostel/room',
    example: 'Room 101 - Ceiling Fan Regulator',
    minLength: 3,
    maxLength: 200,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(200)
  locationDescription: string;

  @ApiProperty({
    description: 'Detailed description of the maintenance issue',
    example: 'Fan regulator is sparking when turned to speed 3.',
    minLength: 5,
    maxLength: 2000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({
    description: 'Optional list of photo URLs or storage paths (max 5)',
    type: [String],
    example: ['https://storage.nust.edu.pk/maintenance/fan-issue.jpg'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  @Matches(/^(https?:\/\/|\/).+/i, {
    each: true,
    message: 'Each photoUrl must be a valid HTTP(S) URL or relative path',
  })
  photoUrls?: string[];
}
