import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ReopenMaintenanceDto {
  @ApiProperty({
    description: 'Mandatory reason explaining why the issue remains unresolved',
    example: 'Socket still sparks intermittently when plugged in.',
    minLength: 3,
    maxLength: 1000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(1000)
  reason: string;
}
