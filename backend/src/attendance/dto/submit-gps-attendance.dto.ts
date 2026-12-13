import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Max, Min } from 'class-validator';

export class SubmitGpsAttendanceDto {
  @ApiProperty({ example: 33.6422, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: 72.99, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiProperty({ example: 15.5, minimum: 0, maximum: 100000 })
  @IsNumber()
  @Min(0)
  @Max(100000)
  accuracyMeters: number;
}
