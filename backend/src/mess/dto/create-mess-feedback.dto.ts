import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MealType, MessFeedbackCategory } from '../../common/constants/enums';

export class CreateMessFeedbackDto {
  @ApiProperty({ example: '2026-12-13' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'mealDate must be formatted as YYYY-MM-DD',
  })
  mealDate: string;

  @ApiProperty({ enum: MealType, example: MealType.DINNER })
  @IsEnum(MealType)
  mealType: MealType;

  @ApiProperty({
    enum: MessFeedbackCategory,
    example: MessFeedbackCategory.FOOD_QUALITY,
  })
  @IsEnum(MessFeedbackCategory)
  category: MessFeedbackCategory;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}
