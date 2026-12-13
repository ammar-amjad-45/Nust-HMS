import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsDefined,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class GeoJsonPolygonDto {
  @ApiProperty({ example: 'Polygon', enum: ['Polygon'] })
  @IsString()
  @Equals('Polygon')
  type: 'Polygon';

  @ApiProperty({
    example: [
      [
        [72.989, 33.6415],
        [72.991, 33.6415],
        [72.991, 33.643],
        [72.989, 33.643],
        [72.989, 33.6415],
      ],
    ],
  })
  @IsArray()
  @ArrayMinSize(1)
  coordinates: number[][][];
}

export class UpsertHostelGeofenceDto {
  @ApiProperty({ type: GeoJsonPolygonDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => GeoJsonPolygonDto)
  boundary: GeoJsonPolygonDto;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ maxLength: 300 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
