import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { BedStatus } from '../../common/constants/enums';

export class CreateBedDto {
  @ApiProperty({ example: 'C', maxLength: 20 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  bedLabel: string;

  @ApiPropertyOptional({
    enum: [BedStatus.AVAILABLE, BedStatus.MAINTENANCE, BedStatus.INACTIVE],
    default: BedStatus.AVAILABLE,
  })
  @IsOptional()
  @IsIn([BedStatus.AVAILABLE, BedStatus.MAINTENANCE, BedStatus.INACTIVE])
  status?: BedStatus;
}
