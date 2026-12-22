import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import type { PaymentProvider, SubscriptionPlan, UserRole } from '../constants/domain';
import { Subscription, User } from '../models';
import { normalizeEmail } from '../utils/database';

const seedEnvSchema = z.object({
  SEED_ADMIN_EMAIL: z.string().email(),
  SEED_ADMIN_PASSWORD: z.string().min(8),
  SEED_FREE_EMAIL: z.string().email(),
  SEED_FREE_PASSWORD: z.string().min(8),
  SEED_PRO_EMAIL: z.string().email(),
  SEED_PRO_PASSWORD: z.string().min(8),
  SEED_BUSINESS_EMAIL: z.string().email(),
  SEED_BUSINESS_PASSWORD: z.string().min(8),
  ALLOW_REMOTE_SEED: z
    .enum(['true', 'false'])
    .optional()
    .default('false'),
});

interface SeedAccountDefinition {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  plan: SubscriptionPlan;
  provider: PaymentProvider;
}

const BCRYPT_SALT_ROUNDS = 12;

function isLocalMongoUri(uri: string): boolean {
  return (
    uri.startsWith('mongodb://localhost') ||
    uri.startsWith('mongodb://127.0.0.1') ||
    uri.startsWith('mongodb://0.0.0.0')
  );
}

async function seedAccount(account: SeedAccountDefinition): Promise<void> {
  const email = normalizeEmail(account.email);
  let user = await User.findOne({ email });

  if (!user) {
    const passwordHash = await bcrypt.hash(account.password, BCRYPT_SALT_ROUNDS);
    user = await User.create({
      name: account.name,
      email,
      passwordHash,
      role: account.role,
      status: 'active',
      emailVerified: true,
    });
    console.info(`[seed] Created user ${email} (${account.role}).`);
  } else {
    // Preserve existing user password and profile fields to stay idempotent and safe
    console.info(`[seed] User ${email} already exists; keeping existing password.`);
  }

  const existingSubscription = await Subscription.findOne({ userId: user._id });
  if (!existingSubscription) {
    await Subscription.create({
      userId: user._id,
      plan: account.plan,
      status: 'active',
      provider: account.provider,
      providerCustomerId: null,
      providerSubscriptionId: null,
      currentPeriodStart: new Date(),
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    });
    console.info(
      `[seed] Created ${account.plan} subscription (${account.provider}) for ${email}.`,
    );
  } else {
    console.info(`[seed] Subscription already exists for ${email}; skipping.`);
  }
}

async function runSeed(): Promise<void> {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set before running the seed script.');
  }

  const parsedSeedEnv = seedEnvSchema.safeParse(process.env);
  if (!parsedSeedEnv.success) {
    const details = parsedSeedEnv.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid seed environment configuration:\n${details}`);
  }

  const seedConfig = parsedSeedEnv.data;
  const isRemote = !isLocalMongoUri(env.MONGODB_URI) || env.isProduction;

  if (isRemote && seedConfig.ALLOW_REMOTE_SEED !== 'true') {
    throw new Error(
      'Refusing to seed a non-local or production database without ALLOW_REMOTE_SEED=true.',
    );
  }

  const accounts: SeedAccountDefinition[] = [
    {
      name: 'FlowPilot Admin',
      email: seedConfig.SEED_ADMIN_EMAIL,
      password: seedConfig.SEED_ADMIN_PASSWORD,
      role: 'admin',
      plan: 'business',
      // Seeded demo entitlement uses `mock`, never a fabricated verified payment
      provider: 'mock',
    },
    {
      name: 'Free Demo User',
      email: seedConfig.SEED_FREE_EMAIL,
      password: seedConfig.SEED_FREE_PASSWORD,
      role: 'user',
      plan: 'free',
      provider: 'none',
    },
    {
      name: 'Pro Demo User',
      email: seedConfig.SEED_PRO_EMAIL,
      password: seedConfig.SEED_PRO_PASSWORD,
      role: 'user',
      plan: 'pro',
      provider: 'mock',
    },
    {
      name: 'Business Demo User',
      email: seedConfig.SEED_BUSINESS_EMAIL,
      password: seedConfig.SEED_BUSINESS_PASSWORD,
      role: 'user',
      plan: 'business',
      provider: 'mock',
    },
  ];

  await connectDatabase();
  try {
    for (const account of accounts) {
      await seedAccount(account);
    }
    console.info('[seed] Completed successfully.');
  } finally {
    await disconnectDatabase();
  }
}

runSeed().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[seed] Failed: ${message}`);
  process.exit(1);
});
