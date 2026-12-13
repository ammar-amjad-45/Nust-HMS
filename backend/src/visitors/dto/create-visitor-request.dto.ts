import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateVisitorRequestDto {
  @ApiProperty({
    description: 'Full name of the visitor',
    example: 'Salman Tariq',
    minLength: 2,
    maxLength: 150,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(150)
  visitorName: string;

  @ApiProperty({
    description: 'Visitor CNIC / passport identifier',
    example: '35202-1112223-1',
    minLength: 5,
    maxLength: 30,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(30)
  visitorCnic: string;

  @ApiProperty({
    description: 'Visitor contact phone number',
    example: '+92-300-5551234',
    minLength: 7,
    maxLength: 30,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(7)
  @MaxLength(30)
  visitorPhone: string;

  @ApiProperty({
    description: 'Relationship with the student',
    example: 'Brother',
    minLength: 2,
    maxLength: 60,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(60)
  relationship: string;

  @ApiProperty({
    description: 'Scheduled visit date (YYYY-MM-DD in Asia/Karachi)',
    example: '2026-12-20',
  })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'visitDate must be formatted as YYYY-MM-DD',
  })
  visitDate: string;

  @ApiProperty({
    description: 'Expected arrival time in 24-hour HH:mm format',
    example: '16:00',
  })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'expectedArrivalTime must be a valid 24-hour HH:mm time',
  })
  expectedArrivalTime: string;

  @ApiProperty({
    description: 'Purpose of campus visit',
    example: 'Delivering books and winter luggage at campus gate',
    minLength: 3,
    maxLength: 1000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(1000)
  purpose: string;
}
