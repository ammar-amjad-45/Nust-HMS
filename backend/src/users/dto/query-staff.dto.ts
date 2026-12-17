import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AccountStatus,
  StaffTitle,
  UserRole,
} from '../../common/constants/enums';

export class QueryStaffDto {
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

  @ApiPropertyOptional({ enum: [UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN] })
  @IsOptional()
  @IsIn([UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN])
  role?: UserRole.HOSTEL_MANAGER | UserRole.SYSTEM_ADMIN;

  @ApiPropertyOptional({ enum: StaffTitle })
  @IsOptional()
  @IsEnum(StaffTitle)
  staffTitle?: StaffTitle;

  @ApiPropertyOptional({ enum: AccountStatus })
  @IsOptional()
  @IsEnum(AccountStatus)
  status?: AccountStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  hostelId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(100)
  search?: string;
}
