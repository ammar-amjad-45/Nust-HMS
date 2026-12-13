import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { MessFeedbackStatus } from '../../common/constants/enums';

export class UpdateMessFeedbackStatusDto {
  @ApiProperty({
    enum: [MessFeedbackStatus.REVIEWED, MessFeedbackStatus.ADDRESSED],
    example: MessFeedbackStatus.REVIEWED,
  })
  @IsIn([MessFeedbackStatus.REVIEWED, MessFeedbackStatus.ADDRESSED])
  status: MessFeedbackStatus.REVIEWED | MessFeedbackStatus.ADDRESSED;

  @ApiPropertyOptional({ maxLength: 500 })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  staffRemarks?: string;
}
