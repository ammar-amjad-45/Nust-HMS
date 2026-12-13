import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { VehicleStatus } from '../../common/constants/enums';

export class VehicleDecisionDto {
  @ApiProperty({
    enum: [VehicleStatus.APPROVED, VehicleStatus.REJECTED],
    example: VehicleStatus.APPROVED,
  })
  @IsIn([VehicleStatus.APPROVED, VehicleStatus.REJECTED], {
    message: 'decision must be APPROVED or REJECTED',
  })
  decision: VehicleStatus.APPROVED | VehicleStatus.REJECTED;

  @ApiPropertyOptional({
    description: 'Optional Hostel Manager verification remarks',
    example: 'Original registration card and licence verified.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}
