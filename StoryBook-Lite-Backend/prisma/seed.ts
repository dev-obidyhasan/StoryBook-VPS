import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function seedAdminUser(): Promise<void> {
  const existing = await prisma.user.findFirst({
    where: { role: UserRole.SUPER_ADMIN },
  });
  if (existing) {
    console.log('  → Admin user already exists.');
    return;
  }

  const email = process.env.SEED_ADMIN_EMAIL || 'obidyhasan@gmail.com';
  const password = process.env.SEED_ADMIN_PASSWORD || '12345678';

  const passwordHash = await bcrypt.hash(password, 10);

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    },
  });
  console.log('  → Admin user created successfully.');
}

// ═══════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════
async function main(): Promise<void> {
  console.log('🌱 Starting database seed...\n');

  await seedAdminUser();

  console.log('\n✅ Seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
