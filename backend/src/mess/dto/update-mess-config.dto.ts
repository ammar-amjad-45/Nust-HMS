import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { LateFineMode } from '../../common/constants/enums';

export class LateFineStageDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  stage: number;

  @ApiProperty({ example: 1, minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  daysAfterDueDate: number;

  @ApiProperty({ example: 5, minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  percentage: number;
}

export class UpdateMessConfigDto {
  @ApiPropertyOptional({
    example: '20700.00',
    description: 'Positive PKR amount (string or number, formatted to 2 decimals)',
  })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value.toFixed(2) : String(value);
    }
    if (typeof value === 'string') {
      return value.trim();
    }
    return value;
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'monthlyRatePkr must be a positive decimal amount with up to 2 decimal places',
  })
  monthlyRatePkr?: string;

  @ApiPropertyOptional({ example: 31, minimum: 28, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(28)
  @Max(31)
  referenceDaysPerMonth?: number;

  @ApiPropertyOptional({ example: 12, minimum: 0, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(31)
  maxMessOffDaysPerMonth?: number;

  @ApiPropertyOptional({ example: 10, minimum: 1, maximum: 28 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  defaultDueDayOfMonth?: number;

  @ApiPropertyOptional({ enum: LateFineMode })
  @IsOptional()
  @IsEnum(LateFineMode)
  lateFineMode?: LateFineMode;

  @ApiPropertyOptional({ type: [LateFineStageDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LateFineStageDto)
  lateFineStages?: LateFineStageDto[];

  @ApiPropertyOptional({ example: '2026-12-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
