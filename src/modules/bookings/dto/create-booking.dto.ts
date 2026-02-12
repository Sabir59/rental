import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsDateString,
  IsNumber,
  IsOptional,
  IsEnum,
  Min,
  Max,
  Validate,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsAfterDate } from '@/common/validators/is-after-date.validator';

export class CreateBookingDto {
  @ApiProperty()
  @IsString()
  propertyId: string;

  @ApiProperty({ example: '2024-01-15' })
  @IsDateString()
  checkIn: string;

  @ApiProperty({ example: '2024-01-20' })
  @IsDateString()
  @Validate(IsAfterDate, ['checkIn'])
  checkOut: string;

  @ApiProperty({ required: false, default: 1 })
  @IsNumber()
  @Min(1)
  @Max(20)
  @IsOptional()
  @Type(() => Number)
  guestsCount?: number = 1;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  specialRequests?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  couponCode?: string;
}