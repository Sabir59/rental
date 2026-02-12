import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';

export class CancelBookingDto {
  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  cancellationReason?: string;
}