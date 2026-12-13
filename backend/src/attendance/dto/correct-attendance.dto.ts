import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { AttendanceStatus } from '../../common/constants/enums';

export class CorrectAttendanceDto {
  @ApiProperty({
    enum: [
      AttendanceStatus.PRESENT_MANUAL,
      AttendanceStatus.ABSENT,
      AttendanceStatus.ON_LEAVE,
    ],
  })
  @IsIn([
    AttendanceStatus.PRESENT_MANUAL,
    AttendanceStatus.ABSENT,
    AttendanceStatus.ON_LEAVE,
  ])
  status:
    | AttendanceStatus.PRESENT_MANUAL
    | AttendanceStatus.ABSENT
    | AttendanceStatus.ON_LEAVE;

  @ApiProperty({
    example: 'Student did not return after bed check',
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
