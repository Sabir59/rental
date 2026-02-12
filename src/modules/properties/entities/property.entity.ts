import { ApiProperty } from '@nestjs/swagger';
import { PropertyType } from '@prisma/client';

export class PropertyEntity {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ required: false })
  description?: string;

  @ApiProperty({ enum: PropertyType })
  type: PropertyType;

  @ApiProperty()
  price: number;

  @ApiProperty()
  location: string;

  @ApiProperty()
  lat: number;

  @ApiProperty()
  lng: number;

  @ApiProperty({ type: [String] })
  amenities: string[];

  @ApiProperty({ type: [String] })
  images: string[];

  @ApiProperty()
  isAvailable: boolean;

  @ApiProperty()
  hostId: string;

  @ApiProperty()
  host?: any;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ required: false })
  bedrooms?: number;

  @ApiProperty({ required: false })
  beds?: number;

  @ApiProperty({ required: false })
  bathrooms?: number;

  @ApiProperty({ required: false })
  maxGuests?: number;

  @ApiProperty({ required: false, type: [String] })
  houseRules?: string[];

  @ApiProperty({ required: false })
  cancellationPolicy?: string;

  @ApiProperty({ required: false })
  averageRating?: number; // Add this line

  constructor(partial: Partial<PropertyEntity>) {
    Object.assign(this, partial);
  }
}