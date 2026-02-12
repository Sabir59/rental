import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber, Min, IsObject, IsOptional } from 'class-validator';

export class CreatePayoutDto {
  @ApiProperty()
  @IsNumber()
  @Min(1)
  amount: number;

  @ApiProperty({ default: 'usd' })
  @IsString()
  @IsOptional()
  currency?: string = 'usd';

  @ApiProperty()
  @IsString()
  destination: string; // Stripe connected account ID or bank account ID

  @ApiProperty({ required: false })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, any>;
}