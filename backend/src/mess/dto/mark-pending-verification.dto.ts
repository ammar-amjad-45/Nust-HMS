import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaymentChannel } from '../../common/constants/enums';

export class MarkPendingVerificationDto {
  @ApiPropertyOptional({
    enum: PaymentChannel,
    example: PaymentChannel.ONE_BILL,
  })
  @IsOptional()
  @IsEnum(PaymentChannel)
  paymentChannel?: PaymentChannel;

  @ApiPropertyOptional({
    description: 'Optional bank/1BILL transaction reference submitted by student',
    example: '1BILL-99887766',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(100)
  submittedReference?: string;

  @ApiPropertyOptional({
    description: 'Optional student-reported payment timestamp (ISO)',
    example: '2026-12-08T14:20:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @ApiPropertyOptional({
    description: 'Optional student note',
    maxLength: 300,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(300)
  remarks?: string;
}
