import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { VehicleType } from '../../common/constants/enums';

export class CreateVehicleDto {
  @ApiProperty({
    description: 'Vehicle registration / license plate number (auto-normalized uppercase)',
    example: 'ICT-9999',
    minLength: 2,
    maxLength: 40,
  })
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(40)
  registrationNumber: string;

  @ApiProperty({
    enum: VehicleType,
    example: VehicleType.MOTORCYCLE,
  })
  @IsEnum(VehicleType)
  vehicleType: VehicleType;

  @ApiProperty({
    description: 'Vehicle make, model, and year',
    example: 'Honda CD 70 (2024)',
    minLength: 2,
    maxLength: 120,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  makeModel: string;

  @ApiProperty({
    description: 'Vehicle colour',
    example: 'Black',
    minLength: 2,
    maxLength: 40,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(40)
  colour: string;

  @ApiProperty({
    description: 'Registered owner name / relationship & authorization info',
    example: 'Father (Tariq Mahmood) - Authority letter uploaded',
    minLength: 2,
    maxLength: 200,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(200)
  ownershipInfo: string;

  @ApiPropertyOptional({
    description: 'Optional engine number',
    maxLength: 80,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(80)
  engineNumber?: string;

  @ApiPropertyOptional({
    description: 'Optional chassis / frame number',
    maxLength: 80,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(80)
  chassisNumber?: string;

  @ApiPropertyOptional({
    description: 'Optional driving licence number',
    maxLength: 80,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(80)
  drivingLicenceNumber?: string;

  @ApiPropertyOptional({
    description: 'Reason for requesting campus/hostel parking permission',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(1000)
  parkingReason?: string;

  @ApiPropertyOptional({
    description:
      'Optional supporting registration/licence document URLs or storage paths (max 10)',
    type: [String],
    example: ['https://storage.nust.edu.pk/vehicles/reg-card.pdf'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  @Matches(/^(https?:\/\/|\/).+/i, {
    each: true,
    message: 'Each documentUrl must be a valid HTTP(S) URL or relative path',
  })
  documentUrls?: string[];
}
