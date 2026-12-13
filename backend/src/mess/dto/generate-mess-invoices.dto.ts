import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

export class GenerateMessInvoicesDto {
  @ApiProperty({
    description: 'Target billing month in YYYY-MM format',
    example: '2026-12',
  })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'billingMonth must be in YYYY-MM format',
  })
  billingMonth: string;

  @ApiPropertyOptional({
    description: 'Optional hostel UUID (omit for university-wide generation)',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('4')
  hostelId?: string;

  @ApiPropertyOptional({
    description: 'Issue date in YYYY-MM-DD (defaults to today in Asia/Karachi)',
    example: '2026-12-01',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'issueDate must be in YYYY-MM-DD format',
  })
  issueDate?: string;

  @ApiPropertyOptional({
    description:
      'Due date in YYYY-MM-DD (defaults to billingMonth + config.defaultDueDayOfMonth)',
    example: '2026-12-10',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dueDate must be in YYYY-MM-DD format',
  })
  dueDate?: string;

  @ApiPropertyOptional({
    description: 'Optional refundable security deposit in fixed 2-decimal PKR',
    example: '0.00',
    default: '0.00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(?:\.\d{1,2})?$/, {
    message: 'refundableSecurity must be a non-negative 2-decimal PKR amount',
  })
  refundableSecurity?: string;
}
