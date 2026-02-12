export interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: any;
  };
  created: number;
  livemode: boolean;
}

export interface PaymentIntentMetadata {
  bookingId?: string;
  userId?: string;
  propertyId?: string;
  hostId?: string;
}

export interface WebhookHandler {
  handle(event: StripeWebhookEvent): Promise<void>;
}