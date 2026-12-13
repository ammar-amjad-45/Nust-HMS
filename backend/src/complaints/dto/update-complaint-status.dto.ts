import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ComplaintStatus } from '../../common/constants/enums';

export class UpdateComplaintStatusDto {
  @ApiProperty({
    enum: [
      ComplaintStatus.UNDER_REVIEW,
      ComplaintStatus.RESOLVED,
      ComplaintStatus.DISMISSED,
    ],
    example: ComplaintStatus.RESOLVED,
  })
  @IsIn(
    [
      ComplaintStatus.UNDER_REVIEW,
      ComplaintStatus.RESOLVED,
      ComplaintStatus.DISMISSED,
    ],
    {
      message: 'status must be UNDER_REVIEW, RESOLVED, or DISMISSED',
    },
  )
  status:
    | ComplaintStatus.UNDER_REVIEW
    | ComplaintStatus.RESOLVED
    | ComplaintStatus.DISMISSED;

  @ApiProperty({
    description: 'Mandatory handling/resolution remarks',
    example: 'Reviewed with mess supervisor and corrective action taken.',
    minLength: 3,
    maxLength: 1000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(1000)
  resolutionRemarks: string;
}
