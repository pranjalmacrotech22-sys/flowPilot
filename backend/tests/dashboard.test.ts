import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { AIRecommendation, AuditReport, AuditRun, Subscription, Website } from '../src/models';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

async function registerAndLogin(email: string, name = 'Test User') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
  });
  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
  };
}

describe('Phase 4 Dashboard & read-only APIs', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('rejects unauthenticated access across dashboard, websites, audits, billing, and recommendations', async () => {
    const endpoints = [
      '/api/v1/dashboard/overview',
      '/api/v1/dashboard/health-trends',
      '/api/v1/dashboard/recent-audits',
      '/api/v1/websites',
      '/api/v1/audits',
      '/api/v1/recommendations',
      '/api/v1/billing/subscription',
      '/api/v1/billing/usage',
    ];

    for (const endpoint of endpoints) {
      const res = await request(app).get(endpoint);
      expect(res.status).toBe(401);
    }
  });

  it('returns genuine zero counts and null average score for an empty account', async () => {
    const { token } = await registerAndLogin('empty@flowpilot.dev');

    const res = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.metrics).toEqual({
      monitoredWebsites: 0,
      activeWebsites: 0,
      averageHealthScore: null,
      completedAudits: 0,
      issuesDetected: 0,
    });
    expect(res.body.data.usage.plan).toBe('free');
    expect(res.body.data.usage.websiteLimit).toBe(1);
    expect(res.body.data.usage.aiRecommendationsEnabled).toBe(false);
    expect(res.body.data.recentAudits).toEqual([]);
    expect(res.body.data.websites).toEqual([]);
  });

  it('computes real metrics and enforces website and audit ownership isolation', async () => {
    const userA = await registerAndLogin('owner-a@flowpilot.dev', 'Owner A');
    const userB = await registerAndLogin('owner-b@flowpilot.dev', 'Owner B');

    await Subscription.updateOne(
      { userId: userA.userId },
      { $set: { plan: 'pro', status: 'active' } },
    );

    const siteA = await Website.create({
      userId: userA.userId,
      name: 'Alpha Site',
      url: 'https://alpha.example.com',
      normalizedUrl: 'https://alpha.example.com',
      hostname: 'alpha.example.com',
      scheduleIntervalMinutes: 60,
      latestOverallScore: 84,
    });

    const runA = await AuditRun.create({
      websiteId: siteA._id,
      userId: userA.userId,
      idempotencyKey: 'audit:alpha:1',
      trigger: 'manual',
      status: 'completed',
      completedAt: new Date(),
      durationMs: 1450,
    });

    const reportA = await AuditReport.create({
      auditRunId: runA._id,
      websiteId: siteA._id,
      userId: userA.userId,
      overallScore: 84,
      categoryScores: {
        seo: 80,
        performance: 85,
        accessibility: 82,
        technicalHealth: 89,
      },
      summary: {
        totalPagesAudited: 1,
        totalIssues: 3,
        criticalIssues: 0,
        highIssues: 1,
        mediumIssues: 2,
        lowIssues: 0,
        infoIssues: 0,
        robotsTxt: { present: true, statusCode: 200, url: null, notes: null },
        sitemapXml: { present: true, statusCode: 200, url: null, notes: null },
      },
    });

    await AIRecommendation.create({
      auditReportId: reportA._id,
      auditRunId: runA._id,
      websiteId: siteA._id,
      userId: userA.userId,
      status: 'completed',
      summary: 'Improve meta descriptions.',
      recommendations: [
        {
          category: 'seo',
          priority: 'high',
          title: 'Add missing meta description',
          explanation: 'Homepage meta description is missing.',
          suggestedFix: 'Add a concise 150-character meta description.',
          expectedBenefit: 'Improves click-through rate in search.',
          effort: 'low',
          relatedIssueCodes: ['SEO_META_MISSING'],
        },
      ],
      generatedAt: new Date(),
    });

    // Owner A receives real calculated metrics
    const overviewA = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(overviewA.status).toBe(200);
    expect(overviewA.body.data.metrics).toEqual({
      monitoredWebsites: 1,
      activeWebsites: 1,
      averageHealthScore: 84,
      completedAudits: 1,
      issuesDetected: 3,
    });
    expect(overviewA.body.data.aiRecommendationsPreview).toHaveLength(1);

    // Owner B cannot access Owner A's website or audit
    const crossSite = await request(app)
      .get(`/api/v1/websites/${siteA._id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(crossSite.status).toBe(404);

    const crossAudit = await request(app)
      .get(`/api/v1/audits/${runA._id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(crossAudit.status).toBe(404);

    // Recommendations entitlement reflects plan
    const recA = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(recA.status).toBe(200);
    expect(recA.body.data.aiEnabled).toBe(true);
    expect(recA.body.data.items).toHaveLength(1);

    const recB = await request(app)
      .get('/api/v1/recommendations')
      .set('Authorization', `Bearer ${userB.token}`);
    expect(recB.status).toBe(200);
    expect(recB.body.data.aiEnabled).toBe(false);
    expect(recB.body.data.items).toHaveLength(0);
  });

  it('validates pagination query params and supports profile updates', async () => {
    const { token } = await registerAndLogin('valid@flowpilot.dev', 'Initial Name');

    const badPage = await request(app)
      .get('/api/v1/websites?page=0&limit=100')
      .set('Authorization', `Bearer ${token}`);
    expect(badPage.status).toBe(400);

    const badId = await request(app)
      .get('/api/v1/websites/not-a-valid-id')
      .set('Authorization', `Bearer ${token}`);
    expect(badId.status).toBe(400);

    const updated = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Updated Name', role: 'admin' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.name).toBe('Updated Name');
    expect(updated.body.data.user.role).toBe('user');

    const billing = await request(app)
      .get('/api/v1/billing/subscription')
      .set('Authorization', `Bearer ${token}`);
    expect(billing.status).toBe(200);
    expect(billing.body.data.plans).toHaveLength(3);
  });
});
