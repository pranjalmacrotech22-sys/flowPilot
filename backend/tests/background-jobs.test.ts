import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { AuditRun, Subscription, User, Website } from '../src/models';
import {
  claimAuditRunLock,
  recoverExpiredAuditLocks,
  releaseAuditRunLock,
  renewAuditRunLock,
} from '../src/jobs/services/job-lock.service';
import {
  calculateRetryDelayMs,
  shouldRetryAudit,
} from '../src/jobs/services/retry.service';
import { scheduleDueAudits } from '../src/jobs/services/scheduler.service';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

describe('Phase 8 Background Jobs, Scheduling, Locking & Retries', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('schedules only due active non-deleted websites with Business priority', async () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const past = new Date(now.getTime() - 60_000);
    const future = new Date(now.getTime() + 60 * 60_000);

    const freeUser = await User.create({
      name: 'Free User',
      email: 'free-job@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });
    const bizUser = await User.create({
      name: 'Biz User',
      email: 'biz-job@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });
    const disabledUser = await User.create({
      name: 'Disabled User',
      email: 'disabled-job@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
      status: 'disabled',
    });

    await Subscription.create([
      { userId: freeUser._id, plan: 'free', status: 'active', provider: 'none' },
      { userId: bizUser._id, plan: 'business', status: 'active', provider: 'mock' },
      { userId: disabledUser._id, plan: 'free', status: 'active', provider: 'none' },
    ]);

    await Website.create([
      {
        userId: freeUser._id,
        name: 'Free Due',
        url: 'https://free-due.example.com',
        normalizedUrl: 'https://free-due.example.com',
        hostname: 'free-due.example.com',
        status: 'active',
        scheduleIntervalMinutes: 60, // Should clamp to 1440 for Free
        nextAuditAt: past,
      },
      {
        userId: bizUser._id,
        name: 'Biz Due',
        url: 'https://biz-due.example.com',
        normalizedUrl: 'https://biz-due.example.com',
        hostname: 'biz-due.example.com',
        status: 'active',
        scheduleIntervalMinutes: 15,
        nextAuditAt: past,
      },
      {
        userId: bizUser._id,
        name: 'Biz Future',
        url: 'https://biz-future.example.com',
        normalizedUrl: 'https://biz-future.example.com',
        hostname: 'biz-future.example.com',
        status: 'active',
        scheduleIntervalMinutes: 15,
        nextAuditAt: future,
      },
      {
        userId: bizUser._id,
        name: 'Biz Paused',
        url: 'https://biz-paused.example.com',
        normalizedUrl: 'https://biz-paused.example.com',
        hostname: 'biz-paused.example.com',
        status: 'paused',
        pauseReason: 'manual',
        scheduleIntervalMinutes: 15,
        nextAuditAt: past,
      },
      {
        userId: bizUser._id,
        name: 'Biz Deleted',
        url: 'https://biz-deleted.example.com',
        normalizedUrl: 'https://biz-deleted.example.com',
        hostname: 'biz-deleted.example.com',
        status: 'active',
        deletedAt: now,
        scheduleIntervalMinutes: 15,
        nextAuditAt: past,
      },
      {
        userId: disabledUser._id,
        name: 'Disabled Site',
        url: 'https://disabled.example.com',
        normalizedUrl: 'https://disabled.example.com',
        hostname: 'disabled.example.com',
        status: 'active',
        scheduleIntervalMinutes: 1440,
        nextAuditAt: past,
      },
    ]);

    const first = await scheduleDueAudits(now);
    expect(first.queued).toHaveLength(2);

    const bizRun = first.queued.find((q) => q.priority === 10);
    const freeRun = first.queued.find((q) => q.priority === 0);
    expect(bizRun).toBeDefined();
    expect(freeRun).toBeDefined();

    // Free website interval clamped to 1440 min on scheduling
    const refreshedFree = await Website.findOne({ name: 'Free Due' });
    expect(refreshedFree?.scheduleIntervalMinutes).toBe(1440);

    // Repeating scheduler immediately creates zero duplicates
    const second = await scheduleDueAudits(now);
    expect(second.queued).toHaveLength(0);
  });

  it('prevents concurrent overlapping claims, renews locks, and recovers expired locks', async () => {
    const user = await User.create({
      name: 'Lock User',
      email: 'lock@flowpilot.dev',
      passwordHash: '$2a$12$hashed',
    });
    const website = await Website.create({
      userId: user._id,
      name: 'Lock Site',
      url: 'https://lock.example.com',
      normalizedUrl: 'https://lock.example.com',
      hostname: 'lock.example.com',
      scheduleIntervalMinutes: 1440,
    });

    const run = await AuditRun.create({
      websiteId: website._id,
      userId: user._id,
      idempotencyKey: 'lock:test:1',
      trigger: 'manual',
      status: 'queued',
      maxAttempts: 2,
    });

    const [claim1, claim2] = await Promise.all([
      claimAuditRunLock(run._id, 'worker-A', 60_000),
      claimAuditRunLock(run._id, 'worker-B', 60_000),
    ]);

    const winners = [claim1, claim2].filter(Boolean);
    expect(winners).toHaveLength(1);
    const winner = winners[0]!;
    expect(winner.attemptCount).toBe(1);
    expect(winner.lockVersion).toBe(1);

    // Lock renewal works for owner+version, fails for wrong worker/version
    expect(
      await renewAuditRunLock(run._id, winner.lockOwner!, winner.lockVersion, 60_000),
    ).toBe(true);
    expect(await renewAuditRunLock(run._id, 'wrong-worker', winner.lockVersion, 60_000)).toBe(
      false,
    );

    // Simulate worker crash by setting lockedUntil in the past
    await AuditRun.updateOne(
      { _id: run._id },
      { $set: { lockedUntil: new Date(Date.now() - 10_000) } },
    );

    const recovered = await recoverExpiredAuditLocks();
    expect(recovered.requeued).toBe(1);

    // Claim attempt 2, expire again -> terminal failed
    const secondClaim = await claimAuditRunLock(run._id, 'worker-C', 60_000);
    expect(secondClaim?.attemptCount).toBe(2);
    await AuditRun.updateOne(
      { _id: run._id },
      { $set: { lockedUntil: new Date(Date.now() - 10_000) } },
    );
    const exhausted = await recoverExpiredAuditLocks();
    expect(exhausted.failed).toBe(1);

    const finalRun = await AuditRun.findById(run._id);
    expect(finalRun?.status).toBe('failed');
    await releaseAuditRunLock(run._id, 'worker-C', secondClaim!.lockVersion);
  });

  it('calculates exponential backoff with bounded jitter and enforces manual audit cooldown', async () => {
    expect(calculateRetryDelayMs(1, { baseDelayMs: 60_000, jitterFraction: 0 })).toBe(60_000);
    expect(calculateRetryDelayMs(2, { baseDelayMs: 60_000, jitterFraction: 0 })).toBe(120_000);
    expect(
      calculateRetryDelayMs(5, { baseDelayMs: 60_000, maxDelayMs: 900_000, jitterFraction: 0 }),
    ).toBe(900_000);
    expect(shouldRetryAudit(true, 1, 3)).toBe(true);
    expect(shouldRetryAudit(true, 3, 3)).toBe(false);
    expect(shouldRetryAudit(false, 1, 3)).toBe(false);

    // Manual audit endpoint returns 202 Accepted and enforces cooldown
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Manual User',
      email: 'manual@flowpilot.dev',
      password: 'StrongPassword123!',
    });
    const token = reg.body.data.accessToken as string;
    const userId = reg.body.data.user.id as string;

    const website = await Website.create({
      userId,
      name: 'Manual Site',
      url: 'https://manual.example.com',
      normalizedUrl: 'https://manual.example.com',
      hostname: 'manual.example.com',
      status: 'active',
      scheduleIntervalMinutes: 1440,
      lastAuditAt: null,
    });

    const firstTrigger = await request(app)
      .post(`/api/v1/websites/${website._id}/audits`)
      .set('Authorization', `Bearer ${token}`);
    expect(firstTrigger.status).toBe(202);
    expect(firstTrigger.body.data.reused).toBe(false);

    // Second trigger returns reused existing queued run
    const secondTrigger = await request(app)
      .post(`/api/v1/websites/${website._id}/audits`)
      .set('Authorization', `Bearer ${token}`);
    expect(secondTrigger.status).toBe(202);
    expect(secondTrigger.body.data.reused).toBe(true);

    // Once recently completed, Free cooldown (1440 min) blocks immediate re-run
    await AuditRun.updateOne(
      { _id: firstTrigger.body.data.auditRun.id },
      { $set: { status: 'completed' } },
    );
    await Website.updateOne({ _id: website._id }, { $set: { lastAuditAt: new Date() } });

    const cooldownBlocked = await request(app)
      .post(`/api/v1/websites/${website._id}/audits`)
      .set('Authorization', `Bearer ${token}`);
    expect(cooldownBlocked.status).toBe(429);
  });
});
