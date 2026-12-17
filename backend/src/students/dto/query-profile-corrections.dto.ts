import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ProfileCorrectionCategory,
  ProfileCorrectionStatus,
} from '../../common/constants/enums';

export class QueryMyProfileCorrectionsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ enum: ProfileCorrectionStatus })
  @IsOptional()
  @IsEnum(ProfileCorrectionStatus)
  status?: ProfileCorrectionStatus;

  @ApiPropertyOptional({ enum: ProfileCorrectionCategory })
  @IsOptional()
  @IsEnum(ProfileCorrectionCategory)
  fieldCategory?: ProfileCorrectionCategory;
}

export class QueryProfileCorrectionsDto extends QueryMyProfileCorrectionsDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  hostelId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(100)
  search?: string;
}
