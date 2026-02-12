import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

@Injectable()
export class StripeService {
  private stripe: Stripe;
  private logger = new Logger(StripeService.name);

  constructor(private configService: ConfigService) {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');

    if (!secretKey) {
      this.logger.error('STRIPE_SECRET_KEY is not configured');
      throw new Error('STRIPE_SECRET_KEY is not configured');
    }

    const apiVersion = (this.configService.get<string>('STRIPE_API_VERSION') || '2024-04-10') as Stripe.LatestApiVersion;

    this.stripe = new Stripe(secretKey, {
      apiVersion, // Latest version
      typescript: true,
    });
  }

  private normalizeMetadata(metadata: Record<string, any> = {}) {
    const normalized: Record<string, string> = {};

    if (!metadata) {
      return normalized;
    }

    for (const [key, value] of Object.entries(metadata)) {
      if (value === undefined || value === null) {
        continue;
      }

      if (typeof value === 'string') {
        normalized[key] = value;
        continue;
      }

      try {
        normalized[key] = JSON.stringify(value);
      } catch (error) {
        normalized[key] = String(value);
      }
    }

    return normalized;
  }

  private assertValidAmount(amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invalid amount');
    }
  }

  private normalizeCurrency(currency: string) {
    return String(currency || '').trim().toLowerCase();
  }

  async createPaymentIntent(
    amount: number,
    currency: string,
    metadata: Record<string, any>,
  ) {
    try {
      this.assertValidAmount(amount);

      const normalizedCurrency = this.normalizeCurrency(currency);
      const normalizedMetadata = this.normalizeMetadata(metadata);

      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // Convert to cents
        currency: normalizedCurrency,
        metadata: normalizedMetadata,
        automatic_payment_methods: {
          enabled: true,
        },
      });

      return paymentIntent;
    } catch (error) {
      this.logger.error('Error creating payment intent:', error);
      throw error;
    }
  }

  async confirmPaymentIntent(paymentIntentId: string) {
    try {
      return await this.stripe.paymentIntents.confirm(paymentIntentId);
    } catch (error) {
      this.logger.error('Error confirming payment intent:', error);
      throw error;
    }
  }

  async capturePaymentIntent(paymentIntentId: string) {
    try {
      return await this.stripe.paymentIntents.capture(paymentIntentId);
    } catch (error) {
      this.logger.error('Error capturing payment intent:', error);
      throw error;
    }
  }

  async cancelPaymentIntent(paymentIntentId: string) {
    try {
      return await this.stripe.paymentIntents.cancel(paymentIntentId);
    } catch (error) {
      this.logger.error('Error canceling payment intent:', error);
      throw error;
    }
  }

  async createRefund(paymentIntentId: string, amount?: number) {
    try {
      const refundParams: any = {
        payment_intent: paymentIntentId,
      };

      if (amount) {
        this.assertValidAmount(amount);
        refundParams.amount = Math.round(amount * 100);
      }

      return await this.stripe.refunds.create(refundParams);
    } catch (error) {
      this.logger.error('Error creating refund:', error);
      throw error;
    }
  }

  async constructWebhookEvent(
    payload: Buffer,
    signature: string,
  ): Promise<Stripe.Event> {
    const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');

    if (!webhookSecret) {
      this.logger.error('STRIPE_WEBHOOK_SECRET is not configured');
      throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
    }

    if (!signature) {
      throw new Error('Missing Stripe signature');
    }

    if (!payload || payload.length === 0) {
      throw new Error('Missing webhook payload');
    }

    try {
      return this.stripe.webhooks.constructEvent(
        payload,
        signature,
        webhookSecret,
      );
    } catch (error) {
      this.logger.error('Webhook signature verification failed:', error);
      throw error;
    }
  }

  async createCustomer(email: string, name?: string) {
    try {
      return await this.stripe.customers.create({
        email,
        name,
      });
    } catch (error) {
      this.logger.error('Error creating customer:', error);
      throw error;
    }
  }

  async createPayout(
    amount: number,
    currency: string,
    destination: string,
    metadata: Record<string, any>,
  ) {
    try {
      this.assertValidAmount(amount);

      const normalizedCurrency = this.normalizeCurrency(currency);
      const normalizedMetadata = this.normalizeMetadata(metadata);

      return await this.stripe.payouts.create({
        amount: Math.round(amount * 100),
        currency: normalizedCurrency,
        destination,
        metadata: normalizedMetadata,
      });
    } catch (error) {
      this.logger.error('Error creating payout:', error);
      throw error;
    }
  }

  async retrievePaymentIntent(paymentIntentId: string) {
    try {
      return await this.stripe.paymentIntents.retrieve(paymentIntentId);
    } catch (error) {
      this.logger.error('Error retrieving payment intent:', error);
      throw error;
    }
  }
}
