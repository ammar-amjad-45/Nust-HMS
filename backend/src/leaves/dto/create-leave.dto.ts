import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateLeaveDto {
  @ApiProperty({ example: '2026-12-15T10:00:00+05:00' })
  @IsDateString()
  departureAt: string;

  @ApiProperty({ example: '2026-12-20T18:00:00+05:00' })
  @IsDateString()
  expectedReturnAt: string;

  @ApiProperty({ example: 'Lahore', minLength: 2, maxLength: 200 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  destination: string;

  @ApiProperty({
    example: 'Family wedding ceremony',
    minLength: 3,
    maxLength: 1000,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason: string;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 500,
    example: 'https://example.edu.pk/docs/leave-1.pdf',
  })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  supportingDocumentUrl?: string | null;
}
