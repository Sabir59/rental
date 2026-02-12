import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient, Role } from '@prisma/client';

// Prisma 7 requires connection string in constructor
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });

const prisma = new PrismaClient({
  adapter,
});

async function main() {
  console.log('Seeding database...');

  // Clear existing data
  await prisma.refreshToken.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.review.deleteMany();
  await prisma.property.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();

  // Create admin user
  const adminPassword = await bcrypt.hash('admin123', 10);
  const admin = await prisma.user.create({
    data: {
      email: 'admin@rental.com',
      password: adminPassword,
      name: 'Admin User',
      role: Role.ADMIN,
      isEmailVerified: true,
    },
  });

  // Create host user
  const hostPassword = await bcrypt.hash('host123', 10);
  const host = await prisma.user.create({
    data: {
      email: 'host@rental.com',
      password: hostPassword,
      name: 'Property Host',
      role: Role.HOST,
      isEmailVerified: true,
    },
  });

  // Create guest user
  const guestPassword = await bcrypt.hash('guest123', 10);
  const guest = await prisma.user.create({
    data: {
      email: 'guest@rental.com',
      password: guestPassword,
      name: 'Guest User',
      role: Role.GUEST,
      isEmailVerified: true,
    },
  });

  console.log('Seeded users:', { admin, host, guest });
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
