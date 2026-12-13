import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaymentChannel } from '../../common/constants/enums';

export class VerifyMessPaymentDto {
  @ApiProperty({
    description: 'Full name of the Accounts Department signatory verifying payment',
    example: 'Muhammad Tariq (Accounts Officer)',
    minLength: 2,
    maxLength: 150,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(150)
  authorizedByName: string;

  @ApiProperty({
    enum: PaymentChannel,
    example: PaymentChannel.ASKARI_BANK,
  })
  @IsEnum(PaymentChannel)
  paymentChannel: PaymentChannel;

  @ApiProperty({
    description: 'Bank / 1BILL transaction reference number',
    example: 'ASK-20261209-44120',
    minLength: 3,
    maxLength: 100,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  bankTransactionRef: string;

  @ApiProperty({
    description: 'Exact PKR amount received (must equal full payable total as of paidAt)',
    example: '17940.00',
  })
  @IsString()
  @Matches(/^\d+(?:\.\d{1,2})?$/, {
    message: 'amountVerified must be a non-negative 2-decimal PKR amount',
  })
  amountVerified: string;

  @ApiProperty({
    description: 'Timestamp when payment was settled at bank/channel (ISO)',
    example: '2026-12-09T11:30:00.000Z',
  })
  @IsDateString()
  paidAt: string;

  @ApiPropertyOptional({
    description: 'Optional verification remarks',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  remarks?: string;
}
