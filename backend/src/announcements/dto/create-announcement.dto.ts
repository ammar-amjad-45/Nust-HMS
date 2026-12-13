import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  AnnouncementPriority,
  AnnouncementScope,
} from '../../common/constants/enums';

export class CreateAnnouncementDto {
  @ApiProperty({
    description: 'Announcement headline',
    example: 'Zakariya Hostel Mess Timing Update',
    minLength: 3,
    maxLength: 200,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiProperty({
    description: 'Announcement body text',
    example: 'Dinner service will run from 19:30 to 21:30 PKT starting tomorrow.',
    minLength: 5,
    maxLength: 3000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(3000)
  body: string;

  @ApiProperty({
    enum: AnnouncementScope,
    example: AnnouncementScope.HOSTEL_SPECIFIC,
  })
  @IsEnum(AnnouncementScope)
  scope: AnnouncementScope;

  @ApiPropertyOptional({
    description:
      'Target hostel UUID (required when SYSTEM_ADMIN publishes HOSTEL_SPECIFIC; omitted for UNIVERSITY_WIDE)',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('4')
  hostelId?: string;

  @ApiPropertyOptional({
    enum: AnnouncementPriority,
    default: AnnouncementPriority.NORMAL,
  })
  @IsOptional()
  @IsEnum(AnnouncementPriority)
  priority?: AnnouncementPriority;

  @ApiPropertyOptional({
    description: 'Optional expiration timestamp (ISO 8601)',
    example: '2026-12-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
