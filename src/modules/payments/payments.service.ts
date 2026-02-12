import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/database/prisma.service';
import { StripeService } from './stripe.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { CreateRefundDto } from './dto/create-refund.dto';
import { CreatePayoutDto } from './dto/create-payout.dto';
import { PaymentEntity, PaymentStatus, PaymentMethod } from './entities/payment.entity';
import { TransactionEntity, TransactionType, TransactionStatus } from './entities/transaction.entity';
import {
  PaymentIntentResponse,
  PaymentResult,
} from './interfaces/payment-intent.interface';
import { StripeWebhookEvent } from './interfaces/stripe-webhook.interface';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly currency: string;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private stripeService: StripeService,
  ) {
    this.currency = this.configService.get('CURRENCY', 'usd');
  }

  private enumValueOrCast<TEnum extends Record<string, string>>(
    enumObj: TEnum,
    value: unknown,
    label: string,
  ): TEnum[keyof TEnum] {
    if (typeof value === 'string') {
      const values = Object.values(enumObj);
      if (values.includes(value)) {
        return value as TEnum[keyof TEnum];
      }

      this.logger.warn(`Unexpected ${label} value "${value}" encountered. Preserving value.`);
      return value as TEnum[keyof TEnum];
    }

    if (value !== undefined && value !== null) {
      this.logger.warn(`Unexpected ${label} type "${typeof value}" encountered. Preserving value.`);
    }

    return value as TEnum[keyof TEnum];
  }

  private coerceTransactionEntityInput(transaction: any): Partial<TransactionEntity> {
    if (!transaction || typeof transaction !== 'object') {
      return transaction as Partial<TransactionEntity>;
    }

    const t: any = { ...transaction };

    if ('type' in t) {
      t.type = this.enumValueOrCast(TransactionType as any, t.type, 'transaction type') as any;
    }

    if ('status' in t) {
      t.status = this.enumValueOrCast(TransactionStatus as any, t.status, 'transaction status') as any;
    }

    return t as Partial<TransactionEntity>;
  }

  private coercePaymentEntityInput(payment: any): Partial<PaymentEntity> {
    if (!payment || typeof payment !== 'object') {
      return payment as Partial<PaymentEntity>;
    }

    const p: any = { ...payment };

    if ('status' in p) {
      p.status = this.enumValueOrCast(PaymentStatus as any, p.status, 'payment status') as any;
    }

    if ('paymentMethod' in p) {
      p.paymentMethod = this.enumValueOrCast(PaymentMethod as any, p.paymentMethod, 'payment method') as any;
    }

    if (Array.isArray(p.transactions)) {
      p.transactions = p.transactions.map((t: any) => this.coerceTransactionEntityInput(t));
    }

    return p as Partial<PaymentEntity>;
  }

  async createPaymentIntent(createPaymentDto: CreatePaymentDto): Promise<PaymentIntentResponse> {
    const { amount, currency, metadata, bookingId, paymentMethodId, customerId } = createPaymentDto;

    // Validate booking if provided
    if (bookingId) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
      });

      if (!booking) {
        throw new NotFoundException('Booking not found');
      }

      // Check if booking already has a payment
      const existingPayment = await this.prisma.payment.findFirst({
        where: { bookingId, status: { in: ['succeeded', 'processing'] } },
      });

      if (existingPayment) {
        throw new BadRequestException('Booking already has an active payment');
      }
    }

    // Create Stripe payment intent
    const stripeMetadata = {
      ...metadata,
      bookingId,
      timestamp: new Date().toISOString(),
    };

    const paymentIntent = await this.stripeService.createPaymentIntent(
      amount,
      currency || this.currency,
      stripeMetadata,
    );

    // Save payment record
    const payment = await this.prisma.payment.create({
      data: {
        amount,
        currency: currency || this.currency,
        status: PaymentStatus.PENDING,
        paymentMethod: PaymentMethod.CARD,
        paymentIntentId: paymentIntent.id,
        customerId,
        bookingId,
        metadata: stripeMetadata,
      },
    });

    // Create transaction record
    await this.prisma.transaction.create({
      data: {
        amount,
        currency: currency || this.currency,
        type: TransactionType.PAYMENT,
        status: TransactionStatus.PENDING,
        referenceId: paymentIntent.id,
        paymentId: payment.id,
        metadata: stripeMetadata,
      },
    });

    const nextActionUrl = paymentIntent.next_action?.use_stripe_sdk?.stripe_js;

    return {
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount,
      currency: currency || this.currency,
      status: paymentIntent.status,
      nextAction: paymentIntent.next_action
        ? {
          type: paymentIntent.next_action.type,
          url: typeof nextActionUrl === 'string' ? nextActionUrl : undefined,
        }
        : undefined,
    };
  }

  async confirmPayment(paymentIntentId: string): Promise<PaymentResult> {
    try {
      // Retrieve payment from database
      const payment = await this.prisma.payment.findUnique({
        where: { paymentIntentId },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found');
      }

      // Confirm with Stripe
      const confirmedIntent = await this.stripeService.confirmPaymentIntent(
        paymentIntentId,
      );

      // Update payment status
      const updatedPayment = await this.prisma.payment.update({
        where: { paymentIntentId },
        data: {
          status: confirmedIntent.status as PaymentStatus,
        },
      });

      // Update transaction status
      await this.prisma.transaction.updateMany({
        where: { referenceId: paymentIntentId },
        data: {
          status:
            confirmedIntent.status === 'succeeded'
              ? TransactionStatus.COMPLETED
              : (confirmedIntent.status as TransactionStatus),
        },
      });

      // If booking is associated, update booking status
      if (updatedPayment.bookingId) {
        await this.prisma.booking.update({
          where: { id: updatedPayment.bookingId },
          data: {
            status: confirmedIntent.status === 'succeeded' ? 'CONFIRMED' : 'PENDING',
          },
        });
      }

      return {
        success: confirmedIntent.status === 'succeeded',
        paymentIntentId,
        amount: confirmedIntent.amount / 100,
        currency: confirmedIntent.currency,
        status: confirmedIntent.status,
      };
    } catch (error) {
      this.logger.error('Error confirming payment:', error);
      throw error;
    }
  }

  async capturePayment(paymentIntentId: string): Promise<PaymentResult> {
    try {
      const capturedIntent = await this.stripeService.capturePaymentIntent(
        paymentIntentId,
      );

      await this.prisma.payment.update({
        where: { paymentIntentId },
        data: {
          status: capturedIntent.status as PaymentStatus,
        },
      });

      return {
        success: capturedIntent.status === 'succeeded',
        paymentIntentId,
        amount: capturedIntent.amount / 100,
        currency: capturedIntent.currency,
        status: capturedIntent.status,
      };
    } catch (error) {
      this.logger.error('Error capturing payment:', error);
      throw error;
    }
  }

  async createRefund(createRefundDto: CreateRefundDto): Promise<any> {
    const { paymentIntentId, amount, reason } = createRefundDto;

    // Find payment
    const payment = await this.prisma.payment.findUnique({
      where: { paymentIntentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Payment must be succeeded to refund');
    }

    // Create refund with Stripe
    const refund = await this.stripeService.createRefund(
      paymentIntentId,
      amount,
    );

    // Update payment record
    const updatedPayment = await this.prisma.payment.update({
      where: { paymentIntentId },
      data: {
        status: amount && amount < payment.amount ? PaymentStatus.PARTIALLY_REFUNDED : PaymentStatus.REFUNDED,
        refundAmount: (payment.refundAmount || 0) + (amount || payment.amount),
        refundReason: reason,
      },
    });

    // Create refund transaction
    await this.prisma.transaction.create({
      data: {
        amount: amount || payment.amount,
        currency: payment.currency,
        type: TransactionType.REFUND,
        status: TransactionStatus.COMPLETED,
        referenceId: refund.id,
        paymentId: payment.id,
        description: reason || 'Refund',
        metadata: { refundId: refund.id, reason },
      },
    });

    return {
      refundId: refund.id,
      amount: refund.amount / 100,
      currency: refund.currency,
      status: refund.status,
      payment: new PaymentEntity(this.coercePaymentEntityInput(updatedPayment)),
    };
  }

  async createPayout(createPayoutDto: CreatePayoutDto, userId: string): Promise<any> {
    const { amount, currency, destination, metadata } = createPayoutDto;

    // Create payout with Stripe
    const payout = await this.stripeService.createPayout(
      amount,
      currency || this.currency,
      destination,
      { ...metadata, userId },
    );

    // Create payout transaction
    const transaction = await this.prisma.transaction.create({
      data: {
        amount,
        currency: currency || this.currency,
        type: TransactionType.PAYOUT,
        status: payout.status === 'paid' ? TransactionStatus.COMPLETED : TransactionStatus.PENDING,
        referenceId: payout.id,
        description: 'Host payout',
        metadata: { ...metadata, payoutId: payout.id, userId },
      },
    });

    return {
      payoutId: payout.id,
      amount: payout.amount / 100,
      currency: payout.currency,
      status: payout.status,
      transaction: new TransactionEntity(this.coerceTransactionEntityInput(transaction)),
    };
  }

  async handleWebhook(signature: string, payload: Buffer): Promise<void> {
    try {
      const event = await this.stripeService.constructWebhookEvent(
        payload,
        signature,
      );

      this.logger.log(`Received webhook event: ${event.type}`);

      switch (event.type) {
        case 'payment_intent.succeeded':
          await this.handlePaymentIntentSucceeded(event);
          break;

        case 'payment_intent.payment_failed':
          await this.handlePaymentIntentFailed(event);
          break;

        case 'payment_intent.canceled':
          await this.handlePaymentIntentCanceled(event);
          break;

        case 'charge.refunded':
          await this.handleChargeRefunded(event);
          break;

        case 'payout.paid':
          await this.handlePayoutPaid(event);
          break;

        case 'payout.failed':
          await this.handlePayoutFailed(event);
          break;

        default:
          this.logger.debug(`Unhandled event type: ${event.type}`);
      }
    } catch (error) {
      this.logger.error('Error handling webhook:', error);
      throw error;
    }
  }

  private async handlePaymentIntentSucceeded(event: StripeWebhookEvent): Promise<void> {
    const paymentIntent = event.data.object as any;

    await this.prisma.payment.updateMany({
      where: { paymentIntentId: paymentIntent.id },
      data: {
        status: PaymentStatus.SUCCEEDED,
      },
    });

    await this.prisma.transaction.updateMany({
      where: { referenceId: paymentIntent.id },
      data: {
        status: TransactionStatus.COMPLETED,
      },
    });

    // Update booking if exists
    if (paymentIntent.metadata?.bookingId) {
      await this.prisma.booking.update({
        where: { id: paymentIntent.metadata.bookingId },
        data: {
          status: 'CONFIRMED',
        },
      });
    }
  }

  private async handlePaymentIntentFailed(event: StripeWebhookEvent): Promise<void> {
    const paymentIntent = event.data.object as any;

    await this.prisma.payment.updateMany({
      where: { paymentIntentId: paymentIntent.id },
      data: {
        status: PaymentStatus.FAILED,
      },
    });

    await this.prisma.transaction.updateMany({
      where: { referenceId: paymentIntent.id },
      data: {
        status: TransactionStatus.FAILED,
      },
    });
  }

  private async handlePaymentIntentCanceled(event: StripeWebhookEvent): Promise<void> {
    const paymentIntent = event.data.object as any;

    await this.prisma.payment.updateMany({
      where: { paymentIntentId: paymentIntent.id },
      data: {
        status: PaymentStatus.CANCELED,
      },
    });

    await this.prisma.transaction.updateMany({
      where: { referenceId: paymentIntent.id },
      data: {
        status: TransactionStatus.REVERSED,
      },
    });
  }

  private async handleChargeRefunded(event: StripeWebhookEvent): Promise<void> {
    const charge = event.data.object as any;

    if (charge.payment_intent) {
      const paymentIntentId = typeof charge.payment_intent === 'string'
        ? charge.payment_intent
        : charge.payment_intent.id;

      await this.prisma.payment.updateMany({
        where: { paymentIntentId },
        data: {
          status: charge.refunded ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
          refundAmount: charge.amount_refunded / 100,
        },
      });
    }
  }

  private async handlePayoutPaid(event: StripeWebhookEvent): Promise<void> {
    const payout = event.data.object as any;

    await this.prisma.transaction.updateMany({
      where: { referenceId: payout.id },
      data: {
        status: TransactionStatus.COMPLETED,
      },
    });
  }

  private async handlePayoutFailed(event: StripeWebhookEvent): Promise<void> {
    const payout = event.data.object as any;

    await this.prisma.transaction.updateMany({
      where: { referenceId: payout.id },
      data: {
        status: TransactionStatus.FAILED,
      },
    });
  }

  async getPayment(paymentIntentId: string): Promise<PaymentEntity> {
    const payment = await this.prisma.payment.findUnique({
      where: { paymentIntentId },
      include: {
        transactions: true,
        booking: {
          include: {
            property: true,
            guest: true,  // This is correct based on your schema
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return new PaymentEntity(this.coercePaymentEntityInput(payment));
  }

  async getPaymentsByUser(userId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;

    const [payments, total] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          OR: [
            { booking: { guestId: userId } },
            { booking: { property: { hostId: userId } } },
          ],
        },
        include: {
          booking: {
            include: {
              property: true,
            },
          },
          transactions: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.payment.count({
        where: {
          OR: [
            { booking: { guestId: userId } },
            { booking: { property: { hostId: userId } } },
          ],
        },
      }),
    ]);

    return {
      payments: payments.map(p => new PaymentEntity(this.coercePaymentEntityInput(p))),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
 * Get payment by booking ID
 */
  async getPaymentByBooking(bookingId: string): Promise<PaymentEntity> {
    // First, verify the booking exists and user has access
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: true,
        guest: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${bookingId} not found`);
    }

    // Find payment(s) for this booking
    // Using findFirst since booking might have multiple payments (initial, refunds, etc.)
    const payment = await this.prisma.payment.findFirst({
      where: {
        bookingId,
        OR: [
          { status: PaymentStatus.SUCCEEDED },
          { status: PaymentStatus.PROCESSING },
          { status: PaymentStatus.PENDING },
        ]
      },
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
        },
        booking: {
          include: {
            property: true,
            guest: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!payment) {
      throw new NotFoundException(`No payment found for booking ${bookingId}`);
    }

    return new PaymentEntity(this.coercePaymentEntityInput(payment));
  }

  /**
   * Alternative: Get all payments for a booking
   */
  async getAllPaymentsByBooking(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
    });

    if (!booking) {
      throw new NotFoundException(`Booking with ID ${bookingId} not found`);
    }

    const payments = await this.prisma.payment.findMany({
      where: { bookingId },
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
        },
        booking: {
          include: {
            property: true,
            guest: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return payments.map(payment => new PaymentEntity(this.coercePaymentEntityInput(payment)));
  }

}
