import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateProfileCorrectionDto {
  @ApiProperty({
    description: 'Profile field key to correct (cmsId is permanently rejected)',
    example: 'phone',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MaxLength(60)
  fieldKey: string;

  @ApiProperty({
    description: 'New requested value as string',
    example: '+92-300-7778899',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MaxLength(500)
  requestedValue: string;

  @ApiProperty({
    description: 'Reason for requesting this profile correction',
    example: 'Updated personal mobile number after SIM change.',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(1000)
  reason: string;

  @ApiPropertyOptional({
    type: [String],
    example: [],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  attachmentUrls?: string[];
}
