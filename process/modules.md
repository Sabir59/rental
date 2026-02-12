1. Let's Start with Properties Module:
src/modules/bookings/
├── dto/
│   ├── create-booking.dto.ts
│   ├── update-booking.dto.ts
│   ├── cancel-booking.dto.ts
│   ├── check-availability.dto.ts
│   └── booking-search.dto.ts
├── entities/
│   └── booking.entity.ts
├── interfaces/
│   └── availability.interface.ts
├── bookings.controller.ts
├── bookings.service.ts
└── bookings.module.ts


src/modules/payments/
├── dto/
│   ├── create-payment.dto.ts
│   ├── create-payout.dto.ts
│   ├── create-refund.dto.ts
│   └── webhook.dto.ts
├── entities/
│   ├── payment.entity.ts
│   └── transaction.entity.ts
├── interfaces/
│   ├── stripe-webhook.interface.ts
│   └── payment-intent.interface.ts
├── payments.controller.ts
├── payments.service.ts
├── stripe.service.ts
└── payments.module.ts