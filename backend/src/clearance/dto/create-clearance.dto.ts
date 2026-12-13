import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateClearanceDto {
  @ApiProperty({
    description: 'Planned hostel checkout date (YYYY-MM-DD)',
    example: '2026-12-28',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'plannedCheckoutDate must be formatted as YYYY-MM-DD',
  })
  plannedCheckoutDate: string;

  @ApiProperty({
    description: 'Reason for final hostel checkout & clearance',
    example: 'Graduating after completing BS Computer Science degree.',
    minLength: 5,
    maxLength: 1000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(1000)
  reason: string;
}
