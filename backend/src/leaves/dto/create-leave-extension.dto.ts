import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateLeaveExtensionDto {
  @ApiProperty({ example: '2026-12-22T18:00:00+05:00' })
  @IsDateString()
  requestedReturnAt: string;

  @ApiProperty({
    example: 'Return train delayed due to weather',
    minLength: 3,
    maxLength: 500,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason: string;
}
