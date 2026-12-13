import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateInvoiceAdjustmentDto {
  @ApiProperty({
    description: 'Signed PKR adjustment amount (2 decimals, non-zero)',
    example: '-1500.00',
  })
  @IsString()
  @Matches(/^-?\d+(?:\.\d{1,2})?$/, {
    message: 'amountDelta must be a valid 2-decimal PKR amount',
  })
  amountDelta: string;

  @ApiProperty({
    description: 'Mandatory audit reason for invoice adjustment',
    example: 'Approved medical mess-off adjustment for additional 2 days',
    minLength: 3,
    maxLength: 500,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason: string;
}
