import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class RecordLeaveReturnDto {
  @ApiPropertyOptional({
    example: '2026-12-18T14:00:00+05:00',
    description: 'Defaults to current server timestamp if omitted',
  })
  @IsOptional()
  @IsDateString()
  actualReturnAt?: string;

  @ApiPropertyOptional({ maxLength: 500, example: 'Returned early in person' })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
