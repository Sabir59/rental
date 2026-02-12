import { ApiProperty } from '@nestjs/swagger';
import { BookingStatus } from '@prisma/client';

export class BookingEntity {
  @ApiProperty()
  id: string;

  @ApiProperty()
  propertyId: string;

  @ApiProperty()
  guestId: string;

  @ApiProperty()
  checkIn: Date;

  @ApiProperty()
  checkOut: Date;

  @ApiProperty()
  totalPrice: number;

  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;

  @ApiProperty({ required: false })
  paymentId?: string;

  @ApiProperty()
  guestsCount: number;

  @ApiProperty({ required: false })
  specialRequests?: string;

  @ApiProperty({ required: false })
  cancellationReason?: string;

  @ApiProperty({ required: false })
  refundAmount?: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ required: false })
  cancelledAt?: Date;

  @ApiProperty({ required: false })
  confirmedAt?: Date;

  // Relations
  @ApiProperty({ required: false })
  property?: any;

  @ApiProperty({ required: false })
  guest?: any;

  constructor(partial: Partial<BookingEntity>) {
    Object.assign(this, partial);
  }
}