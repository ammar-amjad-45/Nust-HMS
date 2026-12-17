import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ManagerReviewFreezeDto {
  @ApiProperty({
    enum: ['FORWARD_TO_DD_HOSTELS'],
    example: 'FORWARD_TO_DD_HOSTELS',
  })
  @IsIn(['FORWARD_TO_DD_HOSTELS'], {
    message:
      'Hostel Managers can only set action to FORWARD_TO_DD_HOSTELS; rejection rests exclusively with DD Hostels',
  })
  action: 'FORWARD_TO_DD_HOSTELS';

  @ApiProperty({
    description: 'Mandatory Hostel Manager review remarks',
    example: 'Verified student residency status; forwarded to DD Hostels.',
    minLength: 3,
    maxLength: 500,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  remarks: string;
}
