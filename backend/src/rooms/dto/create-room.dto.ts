import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RoomStatus, RoomType } from '../../common/constants/enums';

export class CreateRoomDto {
  @ApiProperty({ example: '101', maxLength: 30 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  roomNumber: string;

  @ApiProperty({ enum: RoomType, example: RoomType.DOUBLE })
  @IsEnum(RoomType)
  roomType: RoomType;

  @ApiProperty({ example: 2, minimum: 1, maximum: 10 })
  @IsInt()
  @Min(1)
  @Max(10)
  capacity: number;

  @ApiPropertyOptional({
    enum: [RoomStatus.AVAILABLE, RoomStatus.MAINTENANCE, RoomStatus.INACTIVE],
    default: RoomStatus.AVAILABLE,
  })
  @IsOptional()
  @IsIn([RoomStatus.AVAILABLE, RoomStatus.MAINTENANCE, RoomStatus.INACTIVE])
  status?: RoomStatus;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoCreateBeds?: boolean;
}
