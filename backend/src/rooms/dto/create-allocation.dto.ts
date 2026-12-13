import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateAllocationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  studentId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  bedId: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
