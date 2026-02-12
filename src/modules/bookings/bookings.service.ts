import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { PrismaService } from '@/database/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { CancelBookingDto } from './dto/cancel-booking.dto';
import { CheckAvailabilityDto } from './dto/check-availability.dto';
import { BookingSearchDto } from './dto/booking-search.dto';
import { BookingEntity } from './entities/booking.entity';
import { BookingStatus } from '@prisma/client';
import {
  AvailabilityCheck,
  BookingStats,
  BookingCalendar,
} from './interfaces/availability.interface';

@Injectable()
export class BookingsService {
  constructor(private prisma: PrismaService) {}

  async create(guestId: string, createBookingDto: CreateBookingDto) {
    const { propertyId, checkIn, checkOut, guestsCount, specialRequests } =
      createBookingDto;

    // 1. Check property exists and is available
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
    });

    if (!property) {
      throw new NotFoundException('Property not found');
    }

    if (!property.isAvailable) {
      throw new BadRequestException('Property is not available for booking');
    }

    // 2. Check availability for dates
    const availability = await this.checkAvailability(propertyId, {
      checkIn,
      checkOut,
      guestsCount,
    });

    if (!availability.isAvailable) {
      throw new BadRequestException(
        'Property is not available for the selected dates',
      );
    }

    // 3. Validate guest count
    if (guestsCount > property.maxGuests) {
      throw new BadRequestException(
        `Maximum ${property.maxGuests} guests allowed`,
      );
    }

    // 4. Calculate total price
    const totalPrice = this.calculateTotalPrice(
      property.price,
      new Date(checkIn),
      new Date(checkOut),
      guestsCount,
    );

    // 5. Create booking
    const booking = await this.prisma.booking.create({
      data: {
        propertyId,
        guestId,
        checkIn: new Date(checkIn),
        checkOut: new Date(checkOut),
        totalPrice,
        guestsCount,
        specialRequests,
        status: BookingStatus.PENDING,
      },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            images: true,
            host: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
        guest: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return new BookingEntity(booking);
  }

  async findAll(searchDto: BookingSearchDto) {
    const {
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      ...filters
    } = searchDto;

    const skip = (page - 1) * limit;
    const where = this.buildSearchFilters(filters);

    const [bookings, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: {
          property: {
            select: {
              id: true,
              title: true,
              images: true,
            },
          },
          guest: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      bookings: bookings.map((b) => new BookingEntity(b)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            description: true,
            images: true,
            amenities: true,
            location: true,
            host: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        guest: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${id} not found`);
    }

    return new BookingEntity(booking);
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    updateBookingDto: UpdateBookingDto,
  ) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        property: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    // Only guest can update their own booking, or admin
    if (booking.guestId !== userId && userRole !== 'ADMIN') {
      throw new ForbiddenException('You can only update your own bookings');
    }

    // Can't update confirmed or completed bookings
    if (['CONFIRMED', 'COMPLETED'].includes(booking.status)) {
      throw new BadRequestException(
        'Cannot update confirmed or completed bookings',
      );
    }

    // If dates are being updated, check availability
    if (updateBookingDto.checkIn || updateBookingDto.checkOut) {
      const propertyId = booking.propertyId;
      const checkIn = updateBookingDto.checkIn || booking.checkIn.toISOString().split('T')[0];
      const checkOut = updateBookingDto.checkOut || booking.checkOut.toISOString().split('T')[0];
      const guestsCount = updateBookingDto.guestsCount || booking.guestsCount;

      // Check availability for new dates
      const availability = await this.checkAvailability(propertyId, {
        checkIn,
        checkOut,
        guestsCount,
      });

      if (!availability.isAvailable) {
        // Exclude current booking from conflict check
        const otherConflicts = availability.conflictingBookings.filter(
          (conflict) => conflict.id !== id,
        );
        
        if (otherConflicts.length > 0) {
          throw new BadRequestException(
            'Property is not available for the selected dates',
          );
        }
      }
    }

    // Prepare update data
    const updateData: any = {};

    // Only update allowed fields
    if (updateBookingDto.specialRequests !== undefined) {
      updateData.specialRequests = updateBookingDto.specialRequests;
    }

    if (updateBookingDto.checkIn) {
      updateData.checkIn = new Date(updateBookingDto.checkIn);
    }

    if (updateBookingDto.checkOut) {
      updateData.checkOut = new Date(updateBookingDto.checkOut);
    }

    if (updateBookingDto.guestsCount !== undefined) {
      updateData.guestsCount = updateBookingDto.guestsCount;
      
      // Validate guest count with property
      if (updateBookingDto.guestsCount > booking.property.maxGuests) {
        throw new BadRequestException(
          `Maximum ${booking.property.maxGuests} guests allowed`,
        );
      }
    }

    // If dates or guest count changed, recalculate price
    if (updateBookingDto.checkIn || updateBookingDto.checkOut || updateBookingDto.guestsCount) {
      const checkIn = updateData.checkIn || booking.checkIn;
      const checkOut = updateData.checkOut || booking.checkOut;
      const guestsCount = updateData.guestsCount || booking.guestsCount;

      updateData.totalPrice = this.calculateTotalPrice(
        booking.property.price,
        new Date(checkIn),
        new Date(checkOut),
        guestsCount,
      );
    }

    const updatedBooking = await this.prisma.booking.update({
      where: { id },
      data: updateData,
      include: {
        property: {
          select: {
            id: true,
            title: true,
            images: true,
            host: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
        guest: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return new BookingEntity(updatedBooking);
  }

  async cancel(id: string, userId: string, cancelDto: CancelBookingDto) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        property: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    if (booking.guestId !== userId) {
      throw new ForbiddenException('You can only cancel your own bookings');
    }

    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException('Booking is already cancelled');
    }

    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException('Cannot cancel completed bookings');
    }

    // Calculate refund based on cancellation policy
    const refundAmount = this.calculateRefund(
      booking.totalPrice,
      new Date(booking.checkIn),
      new Date(),
      booking.property.cancellationPolicy,
    );

    const cancelledBooking = await this.prisma.booking.update({
      where: { id },
      data: {
        status: BookingStatus.CANCELLED,
        cancellationReason: cancelDto.cancellationReason,
        refundAmount,
        cancelledAt: new Date(),
      },
    });

    return new BookingEntity(cancelledBooking);
  }

  async confirm(id: string, hostId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        property: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    if (booking.property.hostId !== hostId) {
      throw new ForbiddenException('Only property host can confirm bookings');
    }

    if (booking.status !== BookingStatus.PENDING) {
      throw new BadRequestException(
        'Only pending bookings can be confirmed',
      );
    }

    const confirmedBooking = await this.prisma.booking.update({
      where: { id },
      data: {
        status: BookingStatus.CONFIRMED,
        confirmedAt: new Date(),
      },
    });

    return new BookingEntity(confirmedBooking);
  }

  async checkAvailability(
    propertyId: string,
    checkAvailabilityDto: CheckAvailabilityDto,
  ): Promise<AvailabilityCheck> {
    const { checkIn, checkOut, guestsCount } = checkAvailabilityDto;
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    // Get property
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
    });

    if (!property) {
      throw new NotFoundException('Property not found');
    }

    // Check if property is available
    if (!property.isAvailable) {
      return {
        propertyId,
        checkIn: checkInDate,
        checkOut: checkOutDate,
        isAvailable: false,
        conflictingBookings: [],
        totalNights: 0,
        totalPrice: 0,
        priceBreakdown: {
          nightlyRate: property.price,
          nights: 0,
          subtotal: 0,
          cleaningFee: 0,
          serviceFee: 0,
          taxes: 0,
          total: 0,
        },
      };
    }

    // Check for conflicting bookings
    const conflictingBookings = await this.prisma.booking.findMany({
      where: {
        propertyId,
        status: {
          in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
        },
        OR: [
          {
            checkIn: {
              lt: checkOutDate,
            },
            checkOut: {
              gt: checkInDate,
            },
          },
        ],
      },
    });

    const isAvailable = conflictingBookings.length === 0;

    // Calculate price
    const nights = Math.ceil(
      (checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    const subtotal = property.price * nights;
    const cleaningFee = 50; // Fixed cleaning fee
    const serviceFee = subtotal * 0.15; // 15% service fee
    const taxes = subtotal * 0.08; // 8% tax
    const total = subtotal + cleaningFee + serviceFee + taxes;

    return {
      propertyId,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      isAvailable,
      conflictingBookings,
      totalNights: nights,
      totalPrice: total,
      priceBreakdown: {
        nightlyRate: property.price,
        nights,
        subtotal,
        cleaningFee,
        serviceFee,
        taxes,
        total,
      },
    };
  }

  async getPropertyAvailability(
    propertyId: string,
    year: number,
    month: number,
  ): Promise<BookingCalendar[]> {
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0);

    // Get all bookings for the property in this period
    const bookings = await this.prisma.booking.findMany({
      where: {
        propertyId,
        status: {
          in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
        },
        OR: [
          {
            checkIn: {
              lte: endDate,
            },
            checkOut: {
              gte: startDate,
            },
          },
        ],
      },
    });

    // Generate calendar
    const calendar: BookingCalendar[] = [];
    const currentDate = new Date(startDate);

    while (currentDate <= endDate) {
      const isBooked = bookings.some(
        (booking) =>
          currentDate >= new Date(booking.checkIn) &&
          currentDate < new Date(booking.checkOut),
      );

      calendar.push({
        date: new Date(currentDate),
        isAvailable: !isBooked,
        price: 0,
        bookingId: isBooked
          ? bookings.find(
              (b) =>
                currentDate >= new Date(b.checkIn) &&
                currentDate < new Date(b.checkOut),
            )?.id
          : undefined,
      });

      currentDate.setDate(currentDate.getDate() + 1);
    }

    return calendar;
  }

  async getUserBookings(userId: string, searchDto: BookingSearchDto) {
    return this.findAll({
      ...searchDto,
      guestId: userId,
    });
  }

  async getHostBookings(hostId: string, searchDto: BookingSearchDto) {
    // Get all properties owned by host
    const properties = await this.prisma.property.findMany({
      where: { hostId },
      select: { id: true },
    });

    const propertyIds = properties.map((p) => p.id);

    const {
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      ...filters
    } = searchDto;

    const skip = (page - 1) * limit;
    const where = {
      ...this.buildSearchFilters(filters),
      propertyId: { in: propertyIds },
    };

    const [bookings, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: {
          property: {
            select: {
              id: true,
              title: true,
              images: true,
            },
          },
          guest: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return {
      bookings: bookings.map((b) => new BookingEntity(b)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getBookingStats(userId: string, userRole: string) {
    let where: any = {};

    if (userRole === 'GUEST') {
      where.guestId = userId;
    } else if (userRole === 'HOST') {
      const properties = await this.prisma.property.findMany({
        where: { hostId: userId },
        select: { id: true },
      });
      const propertyIds = properties.map((p) => p.id);
      where.propertyId = { in: propertyIds };
    }

    const bookings = await this.prisma.booking.findMany({
      where,
      select: {
        status: true,
        totalPrice: true,
        checkIn: true,
        checkOut: true,
      },
    });

    const stats: BookingStats = {
      totalBookings: bookings.length,
      completedBookings: bookings.filter((b) => b.status === 'COMPLETED')
        .length,
      pendingBookings: bookings.filter((b) => b.status === 'PENDING').length,
      cancelledBookings: bookings.filter((b) => b.status === 'CANCELLED')
        .length,
      totalRevenue: bookings
        .filter((b) => b.status === 'COMPLETED')
        .reduce((sum, b) => sum + b.totalPrice, 0),
      averageStayLength:
        bookings.length > 0
          ? bookings.reduce((sum, b) => {
              const nights =
                (new Date(b.checkOut).getTime() -
                  new Date(b.checkIn).getTime()) /
                (1000 * 60 * 60 * 24);
              return sum + nights;
            }, 0) / bookings.length
          : 0,
    };

    return stats;
  }

  // Private helper methods
  private buildSearchFilters(filters: Partial<BookingSearchDto>) {
    const where: any = {};

    if (filters.propertyId) {
      where.propertyId = filters.propertyId;
    }

    if (filters.guestId) {
      where.guestId = filters.guestId;
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.checkInFrom || filters.checkInTo) {
      where.checkIn = {};
      if (filters.checkInFrom) {
        where.checkIn.gte = new Date(filters.checkInFrom);
      }
      if (filters.checkInTo) {
        where.checkIn.lte = new Date(filters.checkInTo);
      }
    }

    return where;
  }

  private calculateTotalPrice(
    nightlyRate: number,
    checkIn: Date,
    checkOut: Date,
    guestsCount: number,
  ): number {
    const nights = Math.ceil(
      (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24),
    );

    let total = nightlyRate * nights;

    // Additional guest fee (optional)
    if (guestsCount > 2) {
      const extraGuests = guestsCount - 2;
      total += extraGuests * 20 * nights; // $20 per extra guest per night
    }

    // Add fees
    const cleaningFee = 50; // Fixed cleaning fee
    const serviceFee = total * 0.15; // 15% service fee
    const taxes = total * 0.08; // 8% tax

    return total + cleaningFee + serviceFee + taxes;
  }

  private calculateRefund(
    totalPrice: number,
    checkIn: Date,
    cancellationDate: Date,
    cancellationPolicy: string = 'MODERATE',
  ): number {
    const daysUntilCheckIn = Math.ceil(
      (checkIn.getTime() - cancellationDate.getTime()) / (1000 * 60 * 60 * 24),
    );

    switch (cancellationPolicy) {
      case 'FLEXIBLE':
        if (daysUntilCheckIn >= 1) {
          return totalPrice; // Full refund
        }
        return totalPrice * 0.5; // 50% refund

      case 'MODERATE':
        if (daysUntilCheckIn >= 5) {
          return totalPrice; // Full refund
        } else if (daysUntilCheckIn >= 2) {
          return totalPrice * 0.5; // 50% refund
        }
        return 0; // No refund

      case 'STRICT':
        if (daysUntilCheckIn >= 7) {
          return totalPrice; // Full refund
        } else if (daysUntilCheckIn >= 3) {
          return totalPrice * 0.5; // 50% refund
        }
        return 0; // No refund

      default:
        return 0;
    }
  }
}