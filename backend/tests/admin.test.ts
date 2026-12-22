import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import {
  AIRecommendation,
  AdminActivity,
  AuditRun,
  PaymentTransaction,
  RefreshSession,
  Subscription,
  User,
  Website,
  WorkerHeartbeat,
} from '../src/models';
import {
  clearTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/test-db';

async function registerUser(email: string, name = 'Test User') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
  };
}

async function createAdminUser(email = 'admin@flowpilot.dev', name = 'Admin User') {
  const user = await registerUser(email, name);
  await User.updateOne({ _id: user.userId }, { $set: { role: 'admin' } });
  return user;
}

describe('Phase 10 Admin Panel, RBAC & System Monitoring', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  it('enforces RBAC: rejects unauthenticated (401), normal user (403), and disabled admin (403)', async () => {
    const unauth = await request(app).get('/api/v1/admin/overview');
    expect(unauth.status).toBe(401);

    const normal = await registerUser('user@flowpilot.dev');
    const forbidden = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${normal.token}`);
    expect(forbidden.status).toBe(403);

    const admin = await createAdminUser();
    const ok = await request(app)
      .get('/api/v1/admin/verify')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.role).toBe('admin');

    // Disable admin directly in DB -> fresh DB check rejects immediately
    await User.updateOne({ _id: admin.userId }, { $set: { status: 'disabled' } });
    const disabledAdmin = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(disabledAdmin.status).toBe(403);
  });

  it('lists/searches users safely, disables & re-enables account, revokes sessions, and cancels queued audits', async () => {
    const admin = await createAdminUser();
    const target = await registerUser('alice@flowpilot.dev', 'Alice Example');

    const site = await Website.create({
      userId: target.userId,
      name: 'Alice Site',
      url: 'https://alice.example.com',
      normalizedUrl: 'https://alice.example.com',
      hostname: 'alice.example.com',
      status: 'active',
      scheduleIntervalMinutes: 1440,
    });
    const manualSite = await Website.create({
      userId: target.userId,
      name: 'Paused Site',
      url: 'https://paused.example.com',
      normalizedUrl: 'https://paused.example.com',
      hostname: 'paused.example.com',
      status: 'paused',
      pauseReason: 'manual',
      scheduleIntervalMinutes: 1440,
    });

    const queuedAudit = await AuditRun.create({
      websiteId: site._id,
      userId: target.userId,
      idempotencyKey: 'audit:alice:queued-1',
      trigger: 'scheduled',
      status: 'queued',
    });

    // Search users (including regex chars safely)
    const list = await request(app)
      .get('/api/v1/admin/users?search=alice@')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].passwordHash).toBeUndefined();

    // Self-disable blocked
    const selfDisable = await request(app)
      .patch(`/api/v1/admin/users/${admin.userId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'disabled' });
    expect(selfDisable.status).toBe(400);

    // Disable target user
    const disableRes = await request(app)
      .patch(`/api/v1/admin/users/${target.userId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'disabled', reason: 'Assessment suspension test' });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.changed).toBe(true);
    expect(disableRes.body.data.revokedSessions).toBeGreaterThanOrEqual(1);
    expect(disableRes.body.data.cancelledQueuedAudits).toBe(1);

    // Idempotent repeat disable
    const repeatDisable = await request(app)
      .patch(`/api/v1/admin/users/${target.userId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'disabled' });
    expect(repeatDisable.status).toBe(200);
    expect(repeatDisable.body.data.changed).toBe(false);

    // Existing token rejected immediately
    const oldSessionCall = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${target.token}`);
    expect(oldSessionCall.status).toBe(401);

    // Refresh sessions revoked
    const activeSessions = await RefreshSession.countDocuments({
      userId: target.userId,
      revokedAt: null,
    });
    expect(activeSessions).toBe(0);

    // Queued audit cancelled
    const updatedAudit = await AuditRun.findById(queuedAudit._id);
    expect(updatedAudit?.status).toBe('cancelled');
    expect(updatedAudit?.errorCode).toBe('ACCOUNT_DISABLED');

    // Login rejected
    const blockedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@flowpilot.dev',
      password: 'StrongPassword123!',
    });
    expect(blockedLogin.status).toBe(403);

    // Re-enable user
    const enableRes = await request(app)
      .patch(`/api/v1/admin/users/${target.userId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'active', reason: 'Restored after check' });
    expect(enableRes.status).toBe(200);
    expect(enableRes.body.data.changed).toBe(true);

    // Manual pause preserved
    const refreshedManual = await Website.findById(manualSite._id);
    expect(refreshedManual?.status).toBe('paused');
    expect(refreshedManual?.pauseReason).toBe('manual');

    // Login works again
    const restoredLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@flowpilot.dev',
      password: 'StrongPassword123!',
    });
    expect(restoredLogin.status).toBe(200);

    // Activity logs recorded
    const logs = await AdminActivity.find({
      targetType: 'user',
      targetId: target.userId,
    }).sort({ createdAt: 1 });
    expect(logs.map((l) => l.action)).toEqual(['USER_DISABLED', 'USER_ENABLED']);
  });

  it('prevents disabling the last active administrator', async () => {
    const admin1 = await createAdminUser('admin1@flowpilot.dev');
    const admin2 = await createAdminUser('admin2@flowpilot.dev');

    // Disabling admin2 succeeds while admin1 remains active
    const first = await request(app)
      .patch(`/api/v1/admin/users/${admin2.userId}/status`)
      .set('Authorization', `Bearer ${admin1.token}`)
      .send({ status: 'disabled' });
    expect(first.status).toBe(200);

    // Now admin1 is the only active admin and cannot disable self
    const self = await request(app)
      .patch(`/api/v1/admin/users/${admin1.userId}/status`)
      .set('Authorization', `Bearer ${admin1.token}`)
      .send({ status: 'disabled' });
    expect(self.status).toBe(400);
  });

  it('returns accurate database aggregations across overview, analytics, billing, jobs, AI, and health', async () => {
    const admin = await createAdminUser();
    const user = await registerUser('pro@flowpilot.dev', 'Pro User');
    const sub = await Subscription.findOneAndUpdate(
      { userId: user.userId },
      { $set: { plan: 'pro', status: 'active', provider: 'razorpay' } },
      { new: true },
    );

    await PaymentTransaction.create({
      userId: user.userId,
      subscriptionId: sub!._id,
      provider: 'razorpay',
      providerPaymentId: 'pay_test_12345',
      amount: 49900,
      currency: 'INR',
      status: 'successful',
      paidAt: new Date(),
    });

    const site = await Website.create({
      userId: user.userId,
      name: 'Pro Site',
      url: 'https://pro.example.com',
      normalizedUrl: 'https://pro.example.com',
      hostname: 'pro.example.com',
      latestOverallScore: 88,
      lastAuditAt: new Date(),
    });

    await AuditRun.create({
      websiteId: site._id,
      userId: user.userId,
      idempotencyKey: 'audit:pro:1',
      trigger: 'manual',
      status: 'completed',
      durationMs: 1200,
      completedAt: new Date(),
    });

    await WorkerHeartbeat.create({
      workerId: 'worker-test-1',
      processRole: 'combined',
      concurrency: 2,
      lastHeartbeatAt: new Date(),
      lastSchedulerRunAt: new Date(),
      lastJobCompletedAt: new Date(),
    });

    const overview = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.users.total).toBe(2);
    expect(overview.body.data.billing.isTestMode).toBe(true);
    expect(overview.body.data.billing.estimatedTestMrrMinor).toBe(49900);
    expect(overview.body.data.audits.successRate).toBe(100);
    expect(overview.body.data.websites.averageHealthScore).toBe(88);

    const analytics = await request(app)
      .get('/api/v1/admin/analytics?days=7')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.registrationsTrend).toHaveLength(7);

    const payments = await request(app)
      .get('/api/v1/admin/payments')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(payments.status).toBe(200);
    expect(payments.body.data.isTestMode).toBe(true);
    expect(payments.body.data.items).toHaveLength(1);

    const jobs = await request(app)
      .get('/api/v1/admin/jobs/summary')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(jobs.status).toBe(200);
    expect(jobs.body.data.workers).toHaveLength(1);
    expect(jobs.body.data.workers[0].isStale).toBe(false);

    const health = await request(app)
      .get('/api/v1/admin/system/health')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(health.status).toBe(200);
    expect(health.body.data.api.status).toBe('operational');
    expect(health.body.data.mongodb.status).toBe('operational');
    expect(health.body.data.workers.status).toBe('operational');

    const aiSummary = await request(app)
      .get('/api/v1/admin/ai/summary')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(aiSummary.status).toBe(200);
    expect(aiSummary.body.data.counts.total).toBe(await AIRecommendation.countDocuments({}));
  });
});
