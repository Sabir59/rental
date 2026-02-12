import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreatePropertyDto } from './dto/create-property.dto';
import { UpdatePropertyDto } from './dto/update-property.dto';
import { SearchPropertyDto } from './dto/search-property.dto';
import { PropertyEntity } from './entities/property.entity';
import {
  PropertySearchParams,
  PropertySearchResult,
  LocationRange,
} from './interfaces/property-search.interface';

@Injectable()
export class PropertiesService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, createPropertyDto: CreatePropertyDto) {
    const { location, ...propertyData } = createPropertyDto;

    const property = await this.prisma.property.create({
      data: {
        ...propertyData,
        location: location.address,
        lat: location.lat,
        lng: location.lng,
        host: {
          connect: { id: userId },
        },
        amenities: propertyData.amenities || [],
        images: propertyData.images,
        isAvailable: propertyData.isAvailable ?? true,
        bedrooms: propertyData.bedrooms,
        beds: propertyData.beds,
        bathrooms: propertyData.bathrooms,
        maxGuests: propertyData.maxGuests,
        houseRules: propertyData.houseRules || [],
        cancellationPolicy: propertyData.cancellationPolicy,
      },
      include: {
        host: {
          select: {
            id: true,
            email: true,
            name: true,
            avatar: true,
          },
        },
      },
    });

    return new PropertyEntity(property);
  }

  async findAll(searchDto: SearchPropertyDto): Promise<PropertySearchResult> {
    const {
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      ...filters
    } = searchDto;

    const skip = (page - 1) * limit;

    const where = this.buildSearchFilters(filters as any);

    const [properties, total] = await Promise.all([
      this.prisma.property.findMany({
        where,
        include: {
          host: {
            select: {
              id: true,
              email: true,
              name: true,
              avatar: true,
            },
          },
          reviews: {
            select: {
              rating: true,
            },
          },
        },
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),
      this.prisma.property.count({ where }),
    ]);

    // Calculate average rating for each property
    const propertiesWithRating = properties.map((property) => ({
      ...property,
      averageRating: this.calculateAverageRating(property.reviews),
    }));

    return {
      properties: propertiesWithRating.map((p) => new PropertyEntity(p)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string) {
    const property = await this.prisma.property.findUnique({
      where: { id },
      include: {
        host: {
          select: {
            id: true,
            email: true,
            name: true,
            avatar: true,
            phone: true,
          },
        },
        reviews: {
          include: {
            guest: {
              select: {
                id: true,
                name: true,
                avatar: true,
              },
            },
          },
        },
        bookings: {
          where: {
            status: 'CONFIRMED',
          },
          select: {
            checkIn: true,
            checkOut: true,
          },
        },
      },
    });

    if (!property) {
      throw new NotFoundException(`Property with ID ${id} not found`);
    }

    const averageRating = this.calculateAverageRating(property.reviews);

    return new PropertyEntity({
      ...property,
      averageRating,
    });
  }

  async update(
    id: string,
    userId: string,
    updatePropertyDto: UpdatePropertyDto,
  ) {
    // Check if property exists and user owns it
    const property = await this.prisma.property.findUnique({
      where: { id },
    });

    if (!property) {
      throw new NotFoundException(`Property with ID ${id} not found`);
    }

    if (property.hostId !== userId) {
      throw new ForbiddenException('You can only update your own properties');
    }

    const { location, ...updateData } = updatePropertyDto;

    const data: any = {
      ...updateData,
    };

    if (location) {
      data.location = location.address;
      data.lat = location.lat;
      data.lng = location.lng;
    }

    if (updateData.amenities !== undefined) {
      data.amenities = updateData.amenities;
    }

    if (updateData.images !== undefined) {
      data.images = updateData.images;
    }

    const updatedProperty = await this.prisma.property.update({
      where: { id },
      data,
      include: {
        host: {
          select: {
            id: true,
            email: true,
            name: true,
            avatar: true,
          },
        },
      },
    });

    return new PropertyEntity(updatedProperty);
  }

  async remove(id: string, userId: string) {
    // Check if property exists and user owns it
    const property = await this.prisma.property.findUnique({
      where: { id },
    });

    if (!property) {
      throw new NotFoundException(`Property with ID ${id} not found`);
    }

    if (property.hostId !== userId) {
      throw new ForbiddenException('You can only delete your own properties');
    }

    // Check if property has active bookings
    const activeBookings = await this.prisma.booking.findFirst({
      where: {
        propertyId: id,
        status: {
          in: ['PENDING', 'CONFIRMED'],
        },
      },
    });

    if (activeBookings) {
      throw new BadRequestException(
        'Cannot delete property with active bookings',
      );
    }

    await this.prisma.property.delete({
      where: { id },
    });

    return { message: 'Property deleted successfully' };
  }

  async findByHost(userId: string, searchDto: SearchPropertyDto) {
    // Cast searchDto to include hostId
    const searchParams: any = {
      ...searchDto,
      hostId: userId,
    };
    
    return this.findAll(searchParams);
  }

  // Private helper methods
  private buildSearchFilters(filters: Partial<PropertySearchParams>) {
    const where: any = {};

    if (filters.query) {
      where.OR = [
        { title: { contains: filters.query, mode: 'insensitive' } },
        { description: { contains: filters.query, mode: 'insensitive' } },
        { location: { contains: filters.query, mode: 'insensitive' } },
      ];
    }

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      where.price = {};
      if (filters.minPrice !== undefined) {
        where.price.gte = filters.minPrice;
      }
      if (filters.maxPrice !== undefined) {
        where.price.lte = filters.maxPrice;
      }
    }

    if (filters.bedrooms !== undefined) {
      where.bedrooms = filters.bedrooms;
    }

    if (filters.bathrooms !== undefined) {
      where.bathrooms = filters.bathrooms;
    }

    if (filters.minGuests !== undefined) {
      where.maxGuests = { gte: filters.minGuests };
    }

    if (filters.lat && filters.lng && filters.radius) {
      const range = this.calculateLocationRange(
        filters.lat,
        filters.lng,
        filters.radius,
      );
      where.lat = { gte: range.minLat, lte: range.maxLat };
      where.lng = { gte: range.minLng, lte: range.maxLng };
    }

    if (filters.amenities && filters.amenities.length > 0) {
      where.amenities = {
        hasEvery: filters.amenities,
      };
    }

    if (filters.isAvailable !== undefined) {
      where.isAvailable = filters.isAvailable;
    }

    if (filters.hostId) {
      where.hostId = filters.hostId;
    }

    return where;
  }

  private calculateLocationRange(
    lat: number,
    lng: number,
    radius: number,
  ): LocationRange {
    // Earth radius in kilometers
    const earthRadius = 6371;
    const latRange = (radius / earthRadius) * (180 / Math.PI);
    const lngRange =
      (radius / (earthRadius * Math.cos((Math.PI * lat) / 180))) *
      (180 / Math.PI);

    return {
      minLat: lat - latRange,
      maxLat: lat + latRange,
      minLng: lng - lngRange,
      maxLng: lng + lngRange,
    };
  }

  private calculateAverageRating(reviews: any[]): number {
    if (!reviews || reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, review) => acc + review.rating, 0);
    return sum / reviews.length;
  }
}