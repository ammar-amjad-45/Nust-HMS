import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateSemesterFreezeDto {
  @ApiProperty({
    description: 'Planned hostel leaving date (YYYY-MM-DD)',
    example: '2026-12-20',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'leavingDate must be formatted as YYYY-MM-DD',
  })
  leavingDate: string;

  @ApiProperty({
    description: 'Expected semester rejoin date (YYYY-MM-DD, after leavingDate)',
    example: '2027-02-15',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'expectedRejoinDate must be formatted as YYYY-MM-DD',
  })
  expectedRejoinDate: string;

  @ApiProperty({
    description: 'Reason for semester freeze',
    example: 'Medical recovery / approved academic semester freeze.',
    minLength: 5,
    maxLength: 1000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(1000)
  reason: string;

  @ApiPropertyOptional({
    description: 'Optional URL or path to supporting academic/medical approval',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  @Matches(/^(https?:\/\/|\/).+/i, {
    message:
      'supportingDocumentUrl must be a valid HTTP(S) URL or relative path',
  })
  supportingDocumentUrl?: string;
}
