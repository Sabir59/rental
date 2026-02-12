rental-backend/
├── src/
│   ├── common/
│   │   ├── constants/
│   │   ├── decorators/
│   │   ├── filters/
│   │   ├── guards/
│   │   ├── interceptors/
│   │   ├── middleware/
│   │   └── utils/
│   ├── config/
│   │   └── configuration.ts
│   ├── database/
│   │   ├── migrations/
│   │   └── seeders/
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── dto/
│   │   │   ├── entities/
│   │   │   ├── strategies/
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.module.ts
│   │   ├── users/
│   │   ├── properties/
│   │   ├── bookings/
│   │   ├── payments/
│   │   ├── reviews/
│   │   ├── notifications/
│   │   └── uploads/
│   ├── shared/
│   │   ├── types/
│   │   └── interfaces/
│   ├── app.module.ts
│   ├── app.controller.ts
│   ├── app.service.ts
│   └── main.ts
├── prisma/
│   └── schema.prisma
├── test/
├── docker/
├── .env
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── nest-cli.json
├── package.json
├── tsconfig.json
└── tsconfig.build.json