import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Req,
  ParseUUIDPipe,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { CancelBookingDto } from './dto/cancel-booking.dto';
import { CheckAvailabilityDto } from './dto/check-availability.dto';
import { BookingSearchDto } from './dto/booking-search.dto';
import { BookingEntity } from './entities/booking.entity';
import { RolesGuard } from '@/common/guards/roles.guard';
import { Roles } from '@/common/decorators/roles.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';

@ApiTags('bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) { }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new booking' })
  @ApiResponse({
    status: 201,
    description: 'Booking created successfully',
    type: BookingEntity,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async create(@Req() req: any, @Body() createBookingDto: CreateBookingDto) {
    return this.bookingsService.create(req.user.id, createBookingDto);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all bookings (Admin only)' })
  @ApiResponse({
    status: 200,
    description: 'List of bookings',
    type: [BookingEntity],
  })
  async findAll(@Query() searchDto: BookingSearchDto) {
    return this.bookingsService.findAll(searchDto);
  }

  @Get('my-bookings')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user bookings' })
  @ApiResponse({
    status: 200,
    description: 'List of user bookings',
    type: [BookingEntity],
  })
  async getMyBookings(
    @Req() req: any,
    @Query() searchDto: BookingSearchDto,
  ) {
    return this.bookingsService.getUserBookings(req.user.id, searchDto);
  }

  @Get('host-bookings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HOST', 'ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get bookings for host properties' })
  @ApiResponse({
    status: 200,
    description: 'List of host bookings',
    type: [BookingEntity],
  })
  async getHostBookings(
    @Req() req: any,
    @Query() searchDto: BookingSearchDto,
  ) {
    return this.bookingsService.getHostBookings(req.user.id, searchDto);
  }

  @Get('stats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get booking statistics' })
  @ApiResponse({ status: 200, description: 'Booking statistics' })
  async getStats(@Req() req: any) {
    return this.bookingsService.getBookingStats(req.user.id, req.user.role);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get booking by ID' })
  @ApiResponse({
    status: 200,
    description: 'Booking details',
    type: BookingEntity,
  })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const booking = await this.bookingsService.findOne(id);

    // Check permissions
    if (
      req.user.role !== 'ADMIN' &&
      booking.guestId !== req.user.id &&
      booking.property?.hostId !== req.user.id
    ) {
      throw new ForbiddenException('You can only view your own bookings');
    }

    return booking;
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update booking' })
  @ApiResponse({
    status: 200,
    description: 'Booking updated',
    type: BookingEntity,
  })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() updateBookingDto: UpdateBookingDto,
  ) {
    return this.bookingsService.update(
      id,
      req.user.id,
      req.user.role,
      updateBookingDto,
    );
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel booking' })
  @ApiResponse({
    status: 200,
    description: 'Booking cancelled',
    type: BookingEntity,
  })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() cancelDto: CancelBookingDto,
  ) {
    return this.bookingsService.cancel(id, req.user.id, cancelDto);
  }

  @Post(':id/confirm')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HOST', 'ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm booking (Host only)' })
  @ApiResponse({
    status: 200,
    description: 'Booking confirmed',
    type: BookingEntity,
  })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async confirm(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.bookingsService.confirm(id, req.user.id);
  }

  @Post('availability/:propertyId')
  @ApiOperation({ summary: 'Check property availability' })
  @ApiResponse({ status: 200, description: 'Availability check result' })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async checkAvailability(
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Body() checkAvailabilityDto: CheckAvailabilityDto,
  ) {
    return this.bookingsService.checkAvailability(
      propertyId,
      checkAvailabilityDto,
    );
  }

  @Get('availability/:propertyId/calendar')
  @ApiOperation({ summary: 'Get property availability calendar' })
  @ApiQuery({ name: 'year', required: true, example: 2024 })
  @ApiQuery({ name: 'month', required: true, example: 1 })
  @ApiResponse({ status: 200, description: 'Availability calendar' })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async getAvailabilityCalendar(
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Query('year') year: number,
    @Query('month') month: number,
  ) {
    return this.bookingsService.getPropertyAvailability(
      propertyId,
      year,
      month,
    );
  }
}