import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class FinalDecisionFreezeDto {
  @ApiProperty({
    enum: ['APPROVED', 'REJECTED'],
    example: 'APPROVED',
  })
  @IsIn(['APPROVED', 'REJECTED'], {
    message: 'decision must be APPROVED or REJECTED',
  })
  decision: 'APPROVED' | 'REJECTED';

  @ApiProperty({
    description: 'DD Hostels authorizing official name',
    example: 'Col. (R) Kamran Ahmed (DD Hostels)',
    minLength: 2,
    maxLength: 150,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(150)
  authorizedByName: string;

  @ApiPropertyOptional({
    description: 'Optional final decision remarks',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}
