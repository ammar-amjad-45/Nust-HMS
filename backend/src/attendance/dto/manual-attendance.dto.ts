import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AttendanceStatus } from '../../common/constants/enums';

export class ManualAttendanceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  studentId: string;

  @ApiPropertyOptional({
    example: '2026-12-13',
    description: 'YYYY-MM-DD (defaults to today in configured timezone)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'attendanceDate must be formatted as YYYY-MM-DD',
  })
  attendanceDate?: string;

  @ApiPropertyOptional({
    enum: [AttendanceStatus.PRESENT_MANUAL, AttendanceStatus.ABSENT],
    default: AttendanceStatus.PRESENT_MANUAL,
  })
  @IsOptional()
  @IsIn([AttendanceStatus.PRESENT_MANUAL, AttendanceStatus.ABSENT])
  status?: AttendanceStatus.PRESENT_MANUAL | AttendanceStatus.ABSENT;

  @ApiProperty({
    example: 'Phone GPS malfunction verified in hostel office',
    minLength: 3,
    maxLength: 500,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason: string;
}
