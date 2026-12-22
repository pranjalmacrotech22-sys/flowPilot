import dotenv from 'dotenv';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { AdminActivity, Subscription, User } from '../models';
import { hashPassword } from '../utils/auth-crypto';
import { normalizeEmail } from '../utils/database';

dotenv.config();

const shouldPromote = process.argv.includes('--promote');

function validatePasswordStrength(password: string): void {
  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long.');
  }
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  if (!hasUpper || !hasLower || !hasDigit) {
    throw new Error(
      'ADMIN_PASSWORD must contain uppercase, lowercase, and numeric characters.',
    );
  }
}

async function provisionAdmin() {
  const rawEmail = process.env.ADMIN_EMAIL?.trim();
  const rawName = process.env.ADMIN_NAME?.trim() || 'FlowPilot Admin';
  const rawPassword = process.env.ADMIN_PASSWORD;

  if (!rawEmail) {
    throw new Error('ADMIN_EMAIL environment variable is required.');
  }
  const email = normalizeEmail(rawEmail);

  await connectDatabase();

  const existing = await User.findOne({ email }).select('name email role status');

  if (existing) {
    if (existing.role === 'admin') {
      console.info(
        `[seed:admin] Admin account already exists for ${existing.email} (status=${existing.status}). Password was NOT reset.`,
      );
      return;
    }

    if (!shouldPromote) {
      throw new Error(
        `Account ${existing.email} already exists with role='user'. Pass --promote explicitly to elevate this user to admin.`,
      );
    }

    existing.role = 'admin';
    existing.status = 'active';
    await existing.save();

    await AdminActivity.create({
      actorUserId: null,
      action: 'ADMIN_PROMOTED',
      targetType: 'user',
      targetId: existing._id.toString(),
      safeMetadata: { email: existing.email, via: 'cli' },
      reason: 'Explicit CLI promotion via seed:admin --promote',
      outcome: 'success',
    });

    console.info(`[seed:admin] Promoted existing user ${existing.email} to admin.`);
    return;
  }

  if (!rawPassword) {
    throw new Error(
      'ADMIN_PASSWORD environment variable is required when creating a new admin account.',
    );
  }
  validatePasswordStrength(rawPassword);

  const passwordHash = await hashPassword(rawPassword);
  const adminUser = await User.create({
    name: rawName,
    email,
    passwordHash,
    role: 'admin',
    status: 'active',
    emailVerified: true,
  });

  await Subscription.create({
    userId: adminUser._id,
    plan: 'free',
    status: 'active',
    provider: 'none',
  });

  await AdminActivity.create({
    actorUserId: null,
    action: 'ADMIN_PROVISIONED',
    targetType: 'user',
    targetId: adminUser._id.toString(),
    safeMetadata: { email: adminUser.email, via: 'cli' },
    reason: 'Initial CLI provisioning via seed:admin',
    outcome: 'success',
  });

  console.info(`[seed:admin] Created admin account for ${adminUser.email}.`);
}

provisionAdmin()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Admin provisioning failed.';
    console.error(`[seed:admin] Error: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase().catch(() => undefined);
  });
