import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { StaffTitle, UserRole } from '../../common/constants/enums';

export class CreateStaffDto {
  @ApiProperty({ example: 'mgr.attar' })
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  @Matches(/^[a-z0-9._-]+$/, {
    message:
      'identifier may only contain lowercase letters, numbers, dots, underscores, and hyphens',
  })
  identifier: string;

  @ApiProperty({ example: 'Tariq Mahmood' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(150)
  fullName: string;

  @ApiProperty({
    enum: [UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN],
    example: UserRole.HOSTEL_MANAGER,
  })
  @IsIn([UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN])
  role: UserRole.HOSTEL_MANAGER | UserRole.SYSTEM_ADMIN;

  @ApiProperty({ enum: StaffTitle, example: StaffTitle.MANAGER })
  @IsEnum(StaffTitle)
  staffTitle: StaffTitle;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('4')
  assignedHostelId?: string | null;

  @ApiPropertyOptional({ example: '+92-300-0000105' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ example: 'mgr.attar.synthetic@example.edu.pk' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(150)
  email?: string;

  @ApiPropertyOptional({
    description:
      'Optional initial temporary password (auto-generated if omitted)',
    example: 'TempPass#2026',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  temporaryPassword?: string;
}
