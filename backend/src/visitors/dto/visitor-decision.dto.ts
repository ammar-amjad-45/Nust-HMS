import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { VisitorRequestStatus } from '../../common/constants/enums';

export class VisitorDecisionDto {
  @ApiProperty({
    enum: [VisitorRequestStatus.APPROVED, VisitorRequestStatus.REJECTED],
    example: VisitorRequestStatus.APPROVED,
  })
  @IsIn([VisitorRequestStatus.APPROVED, VisitorRequestStatus.REJECTED], {
    message: 'decision must be APPROVED or REJECTED',
  })
  decision: VisitorRequestStatus.APPROVED | VisitorRequestStatus.REJECTED;

  @ApiPropertyOptional({
    description: 'Optional Hostel Manager remarks for campus entry decision',
    example: 'Approved for NUST campus gate entry only during 15:00-18:00.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}
