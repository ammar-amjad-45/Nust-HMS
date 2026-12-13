import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class HostelStageVerificationDto {
  @ApiProperty({
    enum: ['CLEARED', 'HOLD'],
    example: 'CLEARED',
  })
  @IsIn(['CLEARED', 'HOLD'], {
    message: 'decision must be CLEARED or HOLD',
  })
  decision: 'CLEARED' | 'HOLD';

  @ApiProperty({ example: true })
  @IsBoolean()
  roomConditionOk: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  inventoryCheckedOk: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  keysAndCardReturned: boolean;

  @ApiPropertyOptional({
    description: 'Optional room/inventory damage charges in PKR (2 decimals)',
    example: '0.00',
    default: '0.00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(?:\.\d{1,2})?$/, {
    message: 'damageChargesPkr must be a non-negative 2-decimal PKR amount',
  })
  damageChargesPkr?: string;

  @ApiProperty({
    description: 'Mandatory Hostel Manager inspection remarks',
    example: 'Room inspected; inventory intact; keys and hostel card returned.',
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

export class MessStageVerificationDto {
  @ApiProperty({
    enum: ['CLEARED', 'HOLD'],
    example: 'CLEARED',
  })
  @IsIn(['CLEARED', 'HOLD'], {
    message: 'decision must be CLEARED or HOLD',
  })
  decision: 'CLEARED' | 'HOLD';

  @ApiProperty({
    description: 'Mess Department / Accountant signatory name',
    example: 'Javed Iqbal (Mess Accountant)',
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
    description: 'Optional mess clearance remarks',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}

export class FeeStageVerificationDto {
  @ApiProperty({
    enum: ['CLEARED', 'HOLD'],
    example: 'CLEARED',
  })
  @IsIn(['CLEARED', 'HOLD'], {
    message: 'decision must be CLEARED or HOLD',
  })
  decision: 'CLEARED' | 'HOLD';

  @ApiProperty({
    description: 'Student Fee Section / Accounts officer name',
    example: 'Muhammad Tariq (Fee Section Officer)',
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
    description: 'Approved refundable security deposit amount in PKR (2 decimals)',
    example: '10000.00',
    default: '0.00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(?:\.\d{1,2})?$/, {
    message: 'securityRefundAmountPkr must be a non-negative 2-decimal PKR amount',
  })
  securityRefundAmountPkr?: string;

  @ApiPropertyOptional({
    description: 'Optional fee section remarks',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}
