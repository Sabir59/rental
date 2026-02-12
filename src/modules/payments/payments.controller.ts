import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Query,
  Headers,
  Req,
  RawBodyRequest,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Request } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiHeader,
} from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { CreateRefundDto } from './dto/create-refund.dto';
import { CreatePayoutDto } from './dto/create-payout.dto';
import { PaymentEntity } from './entities/payment.entity';
import { RolesGuard } from '@/common/guards/roles.guard';
import { Roles } from '@/common/decorators/roles.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) { }

  @Post('create-intent')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create payment intent' })
  @ApiResponse({
    status: 201,
    description: 'Payment intent created',
  })
  async createPaymentIntent(@Req() req: any, @Body() createPaymentDto: CreatePaymentDto) {
    return this.paymentsService.createPaymentIntent({
      ...createPaymentDto,
      metadata: {
        ...createPaymentDto.metadata,
        userId: req.user.id,
      },
    });
  }

  @Post('confirm/:paymentIntentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm payment' })
  @ApiResponse({
    status: 200,
    description: 'Payment confirmed',
  })
  async confirmPayment(
    @Param('paymentIntentId') paymentIntentId: string,
  ) {
    return this.paymentsService.confirmPayment(paymentIntentId);
  }

  @Post('capture/:paymentIntentId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HOST', 'ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Capture payment (Host/Admin only)' })
  @ApiResponse({
    status: 200,
    description: 'Payment captured',
  })
  async capturePayment(
    @Param('paymentIntentId') paymentIntentId: string,
  ) {
    return this.paymentsService.capturePayment(paymentIntentId);
  }

  @Post('refund')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HOST', 'ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create refund (Host/Admin only)' })
  @ApiResponse({
    status: 201,
    description: 'Refund created',
  })
  async createRefund(@Body() createRefundDto: CreateRefundDto) {
    return this.paymentsService.createRefund(createRefundDto);
  }

  @Post('payout')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('HOST', 'ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create payout to host (Host/Admin only)' })
  @ApiResponse({
    status: 201,
    description: 'Payout created',
  })
  async createPayout(@Req() req: any, @Body() createPayoutDto: CreatePayoutDto) {
    return this.paymentsService.createPayout(createPayoutDto, req.user.id);
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Stripe webhook handler' })
  @ApiHeader({
    name: 'stripe-signature',
    description: 'Stripe webhook signature',
    required: true,
  })
  @ApiResponse({ status: 200, description: 'Webhook processed' })
  async handleWebhook(
    @Headers('stripe-signature') signature: string,
    @Req() req: RawBodyRequest<Request>,
  ) {
    return this.paymentsService.handleWebhook(signature, req.rawBody as Buffer);
  }

  @Get('intent/:paymentIntentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get payment by intent ID' })
  @ApiResponse({
    status: 200,
    description: 'Payment details',
    type: PaymentEntity,
  })
  async getPayment(
    @Param('paymentIntentId') paymentIntentId: string,
  ) {
    return this.paymentsService.getPayment(paymentIntentId);
  }

  @Get('my-payments')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get user payments' })
  @ApiResponse({
    status: 200,
    description: 'List of user payments',
    type: [PaymentEntity],
  })
  async getMyPayments(
    @Req() req: any,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
  ) {
    return this.paymentsService.getPaymentsByUser(req.user.id, page, limit);
  }

  @Get('booking/:bookingId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get payment by booking ID' })
  @ApiResponse({
    status: 200,
    description: 'Payment details',
    type: PaymentEntity,
  })
  async getPaymentByBooking(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ) {
    const payment = await this.paymentsService.getPaymentByBooking(bookingId);
    return payment;
  }
}
