import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateAttendanceConfigDto {
  @ApiPropertyOptional({ example: '22:30', description: '24-hour HH:mm' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'windowStartTime must be HH:mm in 24-hour format',
  })
  windowStartTime?: string;

  @ApiPropertyOptional({ example: '23:30', description: '24-hour HH:mm' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'windowEndTime must be HH:mm in 24-hour format',
  })
  windowEndTime?: string;

  @ApiPropertyOptional({ example: 'Asia/Karachi', maxLength: 64 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ example: 50, minimum: 5, maximum: 500 })
  @IsOptional()
  @IsNumber()
  @Min(5)
  @Max(500)
  gpsAccuracyThresholdMeters?: number;

  @ApiPropertyOptional({ example: 3, minimum: 1, maximum: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxGpsAttempts?: number;

  @ApiPropertyOptional({ maxLength: 300 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
