import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ComplaintCategory } from '../../common/constants/enums';

export class CreateComplaintDto {
  @ApiProperty({
    enum: ComplaintCategory,
    example: ComplaintCategory.ADMIN_GRIEVANCE,
  })
  @IsEnum(ComplaintCategory)
  category: ComplaintCategory;

  @ApiProperty({
    description: 'Short subject line summarizing the complaint',
    example: 'Mess Food Hygiene & Cold Rotis',
    minLength: 3,
    maxLength: 200,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(200)
  subject: string;

  @ApiProperty({
    description: 'Detailed complaint description',
    example: 'Food was served cold repeatedly over the last 3 evenings.',
    minLength: 5,
    maxLength: 2000,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({
    description: 'Optional evidence/attachment URLs or paths (max 5)',
    type: [String],
    example: ['https://storage.nust.edu.pk/complaints/evidence1.jpg'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  @Matches(/^(https?:\/\/|\/).+/i, {
    each: true,
    message:
      'Each attachmentUrl must be a valid HTTP(S) URL or relative path',
  })
  attachmentUrls?: string[];
}
