import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AIRecommendation,
  AuditReport,
  AuditRun,
  PasswordResetToken,
  RefreshSession,
  Subscription,
  User,
  Website,
  WebhookEvent,
} from '../src/models';
import {
  applySubscriptionEntitlements,
  checkAuditExecutionEntitlement,
  ensureDefaultSubscription,
} from '../src/services/subscription-entitlement.service';
import {
  consumePasswordResetTokenAtomic,
  findActiveRefreshSession,
  generateOpaqueToken,
  hashOpaqueToken,
} from '../src/services/token-security.service';
import { createWebsiteWithQuotaCheck } from '../src/services/website-quota.service';
import { normalizeWebsiteUrl } from '../src/utils/url-normalizer';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

describe('MongoDB models and Phase 2 business rules', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('normalizes user email, enforces uniqueness, sets default role, and hides passwordHash', async () => {
    const user = await User.create({
      name: 'Alice Example',
      email: '  Alice.Example@FlowPilot.DEV  ',
      passwordHash: '$2a$12$hashedPasswordValueForTestingOnly',
    });

    expect(user.email).toBe('alice.example@flowpilot.dev');
    expect(user.role).toBe('user');
    expect(user.status).toBe('active');
    expect(user.toJSON()).not.toHaveProperty('passwordHash');

    const queried = await User.findById(user._id);
    expect(queried).not.toBeNull();
    expect(queried?.passwordHash).toBeUndefined();

    await expect(
      User.create({
        name: 'Duplicate Alice',
        email: 'ALICE.EXAMPLE@flowpilot.dev',
        passwordHash: '$2a$12$anotherHashedValue',
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('defaults new user subscription to the Free plan with one record per user', async () => {
    const user = await User.create({
      name: 'Bob Free',
      email: 'bob@flowpilot.dev',
      passwordHash: '$2a$12$hashedValue',
    });

    const sub = await ensureDefaultSubscription(user._id);
    expect(sub.plan).toBe('free');
    expect(sub.status).toBe('active');
    expect(sub.provider).toBe('none');

    // Calling again returns the same record
    const subAgain = await ensureDefaultSubscription(user._id);
    expect(subAgain._id.toString()).toBe(sub._id.toString());

    await expect(
      Subscription.create({
        userId: user._id,
        plan: 'pro',
        status: 'active',
        provider: 'none',
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('prevents duplicate normalized website URLs per user while allowing cross-user monitoring', async () => {
    const userA = await User.create({
      name: 'User A',
      email: 'a@flowpilot.dev',
      passwordHash: '$2a$12$hashedA',
    });
    const userB = await User.create({
      name: 'User B',
      email: 'b@flowpilot.dev',
      passwordHash: '$2a$12$hashedB',
    });
    await ensureDefaultSubscription(userA._id);
    await ensureDefaultSubscription(userB._id);

    const first = normalizeWebsiteUrl('https://EXAMPLE.com:443/');
    const duplicate = normalizeWebsiteUrl('https://example.com');
    expect(first.normalizedUrl).toBe(duplicate.normalizedUrl);

    await Website.create({
      userId: userA._id,
      name: 'Example A',
      url: first.originalUrl,
      normalizedUrl: first.normalizedUrl,
      hostname: first.hostname,
      scheduleIntervalMinutes: 1440,
    });

    await expect(
      Website.create({
        userId: userA._id,
        name: 'Example A Duplicate',
        url: duplicate.originalUrl,
        normalizedUrl: duplicate.normalizedUrl,
        hostname: duplicate.hostname,
        scheduleIntervalMinutes: 1440,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    const otherUserSite = await Website.create({
      userId: userB._id,
      name: 'Example B',
      url: duplicate.originalUrl,
      normalizedUrl: duplicate.normalizedUrl,
      hostname: duplicate.hostname,
      scheduleIntervalMinutes: 1440,
    });
    expect(otherUserSite._id).toBeDefined();

    // Ownership-scoped query must not leak user A's website to user B
    const leaked = await Website.findOne({
      _id: otherUserSite._id,
      userId: userA._id,
    });
    expect(leaked).toBeNull();
  });

  it('validates audit score bounds, enforces AuditRun idempotency, and prevents duplicate reports', async () => {
    const user = await User.create({
      name: 'Audit Owner',
      email: 'auditor@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });
    const website = await Website.create({
      userId: user._id,
      name: 'Docs',
      url: 'https://docs.example.com',
      normalizedUrl: 'https://docs.example.com',
      hostname: 'docs.example.com',
      scheduleIntervalMinutes: 1440,
    });

    const run = await AuditRun.create({
      websiteId: website._id,
      userId: user._id,
      idempotencyKey: 'scheduled:docs:2026-12-22T00:00Z',
      trigger: 'scheduled',
      status: 'completed',
    });

    await expect(
      AuditRun.create({
        websiteId: website._id,
        userId: user._id,
        idempotencyKey: 'scheduled:docs:2026-12-22T00:00Z',
        trigger: 'retry',
        status: 'queued',
      }),
    ).rejects.toMatchObject({ code: 11000 });

    const validSummary = {
      totalPagesAudited: 1,
      totalIssues: 0,
      criticalIssues: 0,
      highIssues: 0,
      mediumIssues: 0,
      lowIssues: 0,
      infoIssues: 0,
      robotsTxt: { present: true, statusCode: 200, url: null, notes: null },
      sitemapXml: { present: false, statusCode: 404, url: null, notes: null },
    };

    await expect(
      AuditReport.create({
        auditRunId: run._id,
        websiteId: website._id,
        userId: user._id,
        overallScore: 105,
        categoryScores: {
          seo: 90,
          performance: 85,
          accessibility: 80,
          technicalHealth: 95,
        },
        summary: validSummary,
      }),
    ).rejects.toThrow(/overallScore/);

    const report = await AuditReport.create({
      auditRunId: run._id,
      websiteId: website._id,
      userId: user._id,
      overallScore: 88,
      categoryScores: {
        seo: 90,
        performance: 85,
        accessibility: 80,
        technicalHealth: 95,
      },
      summary: validSummary,
    });

    await expect(
      AuditReport.create({
        auditRunId: run._id,
        websiteId: website._id,
        userId: user._id,
        overallScore: 70,
        categoryScores: {
          seo: 70,
          performance: 70,
          accessibility: 70,
          technicalHealth: 70,
        },
        summary: validSummary,
      }),
    ).rejects.toMatchObject({ code: 11000 });

    // One AIRecommendation document per AuditReport
    await AIRecommendation.create({
      auditReportId: report._id,
      auditRunId: run._id,
      websiteId: website._id,
      userId: user._id,
      status: 'completed',
      summary: 'Strong baseline health.',
      recommendations: [],
    });

    await expect(
      AIRecommendation.create({
        auditReportId: report._id,
        auditRunId: run._id,
        websiteId: website._id,
        userId: user._id,
        status: 'pending',
        recommendations: [],
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('deduplicates webhook events by provider and providerEventId', async () => {
    await WebhookEvent.create({
      provider: 'razorpay',
      providerEventId: 'evt_123456',
      eventType: 'subscription.charged',
      status: 'received',
      payloadHash: 'sha256_abc',
    });

    await expect(
      WebhookEvent.create({
        provider: 'razorpay',
        providerEventId: 'evt_123456',
        eventType: 'subscription.charged',
        status: 'received',
        payloadHash: 'sha256_abc',
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('downgrades Business user with 40 active websites to Free idempotently while preserving history', async () => {
    const user = await User.create({
      name: 'Business Downgrade',
      email: 'biz@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });
    const sub = await Subscription.create({
      userId: user._id,
      plan: 'business',
      status: 'active',
      provider: 'mock',
    });

    const baseTime = new Date('2026-01-01T00:00:00.000Z').getTime();
    const sites = Array.from({ length: 40 }, (_, index) => ({
      userId: user._id,
      name: `Site ${index + 1}`,
      url: `https://site-${index + 1}.example.com`,
      normalizedUrl: `https://site-${index + 1}.example.com`,
      hostname: `site-${index + 1}.example.com`,
      status: 'active' as const,
      pauseReason: null,
      scheduleIntervalMinutes: 15,
      createdAt: new Date(baseTime + index * 1000),
      updatedAt: new Date(baseTime + index * 1000),
    }));
    const insertedSites = await Website.insertMany(sites);
    const oldestSite = insertedSites[0]!;
    const newestSite = insertedSites[39]!;

    // Attach historical AIRecommendation to a site that will be paused
    const run = await AuditRun.create({
      websiteId: newestSite._id,
      userId: user._id,
      idempotencyKey: 'hist:biz:newest',
      trigger: 'scheduled',
      status: 'completed',
    });
    const report = await AuditReport.create({
      auditRunId: run._id,
      websiteId: newestSite._id,
      userId: user._id,
      overallScore: 91,
      categoryScores: {
        seo: 92,
        performance: 90,
        accessibility: 89,
        technicalHealth: 93,
      },
      summary: {
        totalPagesAudited: 1,
        totalIssues: 0,
        criticalIssues: 0,
        highIssues: 0,
        mediumIssues: 0,
        lowIssues: 0,
        infoIssues: 0,
        robotsTxt: { present: true, statusCode: 200, url: null, notes: null },
        sitemapXml: { present: true, statusCode: 200, url: null, notes: null },
      },
    });
    await AIRecommendation.create({
      auditReportId: report._id,
      auditRunId: run._id,
      websiteId: newestSite._id,
      userId: user._id,
      status: 'completed',
      summary: 'Preserved recommendation',
      recommendations: [],
    });

    // Downgrade to Free
    sub.plan = 'free';
    await sub.save();

    const firstPass = await applySubscriptionEntitlements(user._id);
    expect(firstPass.effectivePlan).toBe('free');
    expect(firstPass.keptActiveWebsiteIds).toHaveLength(5);
    expect(firstPass.keptActiveWebsiteIds[0]).toBe(oldestSite._id.toString());
    expect(firstPass.pausedWebsiteIds).toHaveLength(35);
    expect(firstPass.adjustedScheduleWebsiteIds).toHaveLength(5);

    // Repeated downgrade pass is strictly idempotent
    const secondPass = await applySubscriptionEntitlements(user._id);
    expect(secondPass.keptActiveWebsiteIds).toHaveLength(5);
    expect(secondPass.pausedWebsiteIds).toHaveLength(0);
    expect(secondPass.adjustedScheduleWebsiteIds).toHaveLength(0);

    // All 40 websites and historical AI recommendations are preserved
    expect(await Website.countDocuments({ userId: user._id })).toBe(40);
    expect(
      await Website.countDocuments({
        userId: user._id,
        status: 'paused',
        pauseReason: 'plan_limit',
      }),
    ).toBe(35);
    expect(await AIRecommendation.countDocuments({ userId: user._id })).toBe(1);

    // Oldest site schedule raised to Free minimum (1440 minutes)
    const refreshedOldest = await Website.findById(oldestSite._id);
    expect(refreshedOldest?.scheduleIntervalMinutes).toBe(1440);

    // Paused website fails execution entitlement check
    const pausedCheck = await checkAuditExecutionEntitlement(user._id, newestSite._id);
    expect(pausedCheck.allowed).toBe(false);
    expect(pausedCheck.reason).toBe('website_paused');
    expect(pausedCheck.aiEnabled).toBe(true);

    // Upgrading back does NOT auto-reactivate manually paused websites
    const manualSite = insertedSites[10]!;
    await Website.updateOne(
      { _id: manualSite._id },
      { $set: { pauseReason: 'manual' } },
    );
    sub.plan = 'business';
    await sub.save();
    await applySubscriptionEntitlements(user._id);

    const refreshedManual = await Website.findById(manualSite._id);
    expect(refreshedManual?.status).toBe('paused');
    expect(refreshedManual?.pauseReason).toBe('manual');
  });

  it('prevents concurrent website creation from bypassing the Free plan limit', async () => {
    const user = await User.create({
      name: 'Race User',
      email: 'race@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });
    await ensureDefaultSubscription(user._id);

    // Seed 4 active websites so the next two concurrent creates race for slot #5
    await Website.insertMany(
      [1, 2, 3, 4].map((n) => ({
        userId: user._id,
        name: `Existing ${n}`,
        url: `https://existing-${n}.example.com`,
        normalizedUrl: `https://existing-${n}.example.com`,
        hostname: `existing-${n}.example.com`,
        status: 'active',
        scheduleIntervalMinutes: 1440,
      })),
    );

    const results = await Promise.allSettled([
      createWebsiteWithQuotaCheck({
        userId: user._id,
        name: 'First Site',
        url: 'https://first-race.example.com',
      }),
      createWebsiteWithQuotaCheck({
        userId: user._id,
        name: 'Second Site',
        url: 'https://second-race.example.com',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(await Website.countDocuments({ userId: user._id, status: 'active' })).toBe(5);
  });

  it('enforces refresh token expiration and single-use atomic password reset tokens', async () => {
    const user = await User.create({
      name: 'Token User',
      email: 'tokens@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });

    const now = new Date('2026-12-22T12:00:00.000Z');
    const expiredToken = generateOpaqueToken();
    const validToken = generateOpaqueToken();

    await RefreshSession.create({
      userId: user._id,
      tokenHash: hashOpaqueToken(expiredToken),
      tokenFamilyId: 'fam-expired',
      expiresAt: new Date(now.getTime() - 1000),
    });
    await RefreshSession.create({
      userId: user._id,
      tokenHash: hashOpaqueToken(validToken),
      tokenFamilyId: 'fam-valid',
      expiresAt: new Date(now.getTime() + 60_000),
    });

    // App-level check rejects expired token even if TTL monitor hasn't deleted it yet
    expect(await findActiveRefreshSession(expiredToken, now)).toBeNull();
    expect(await findActiveRefreshSession(validToken, now)).not.toBeNull();

    const resetExpired = generateOpaqueToken();
    const resetValid = generateOpaqueToken();
    await PasswordResetToken.create({
      userId: user._id,
      tokenHash: hashOpaqueToken(resetExpired),
      expiresAt: new Date(now.getTime() - 1000),
    });
    await PasswordResetToken.create({
      userId: user._id,
      tokenHash: hashOpaqueToken(resetValid),
      expiresAt: new Date(now.getTime() + 60_000),
    });

    expect(await consumePasswordResetTokenAtomic(resetExpired, now)).toBeNull();

    // Two concurrent consumption attempts: exactly one succeeds
    const [attempt1, attempt2] = await Promise.all([
      consumePasswordResetTokenAtomic(resetValid, now),
      consumePasswordResetTokenAtomic(resetValid, now),
    ]);
    const succeeded = [attempt1, attempt2].filter(Boolean);
    expect(succeeded).toHaveLength(1);
  });
});
