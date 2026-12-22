import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { Subscription, User, Website } from '../src/models';
import {
  isBlockedHostname,
  isPublicIpAddress,
  performSecureHttpRequest,
} from '../src/services/secure-http-client.service';
import { normalizeWebsiteUrl } from '../src/utils/url-normalizer';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

async function registerUser(email: string, name = 'Website User') {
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

describe('Phase 6 URL normalization, SSRF protection, and Website management', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('normalizes valid URLs and rejects unsafe schemes, credentials, and non-standard ports', () => {
    expect(normalizeWebsiteUrl('example.com').normalizedUrl).toBe('https://example.com');
    expect(normalizeWebsiteUrl('https://EXAMPLE.com:443/#section').normalizedUrl).toBe(
      'https://example.com',
    );
    expect(normalizeWebsiteUrl('http://example.com:80/docs/?a=1').normalizedUrl).toBe(
      'http://example.com/docs?a=1',
    );
    expect(normalizeWebsiteUrl('https://example.com/blog/').normalizedUrl).toBe(
      'https://example.com/blog',
    );

    expect(() => normalizeWebsiteUrl('ftp://example.com')).toThrow(/HTTP and HTTPS/);
    expect(() => normalizeWebsiteUrl('file:///etc/passwd')).toThrow(/HTTP and HTTPS/);
    expect(() => normalizeWebsiteUrl('javascript:alert(1)')).toThrow(/HTTP and HTTPS/);
    expect(() => normalizeWebsiteUrl('data:text/html,<h1>hi</h1>')).toThrow(/HTTP and HTTPS/);
    expect(() => normalizeWebsiteUrl('https://user:pass@example.com')).toThrow(/credentials/);
    expect(() => normalizeWebsiteUrl('https://example.com:8080')).toThrow(/ports/);
    expect(() => normalizeWebsiteUrl('   ')).toThrow(/enter a website URL/);
  });

  it('blocks loopback, private, link-local, metadata, IPv6 local, and IPv4-mapped IPv6 addresses', () => {
    // Public IPs allowed
    expect(isPublicIpAddress('93.184.216.34')).toBe(true);
    expect(isPublicIpAddress('1.1.1.1')).toBe(true);
    expect(isPublicIpAddress('2606:2800:220:1:248:1893:25c8:1946')).toBe(true);

    // Non-public IPs blocked
    const blockedIps = [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.5',
      '192.168.1.10',
      '169.254.169.254', // AWS/GCP metadata
      '0.0.0.0',
      '224.0.0.1',
      '100.64.0.1',
      '::1',
      '::',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.2',
    ];
    for (const ip of blockedIps) {
      expect(isPublicIpAddress(ip), `Expected ${ip} to be blocked`).toBe(false);
    }

    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('api.localhost')).toBe(true);
    expect(isBlockedHostname('metadata.google.internal')).toBe(true);
    expect(isBlockedHostname('service.internal')).toBe(true);
    expect(isBlockedHostname('example.com')).toBe(false);
  });

  it('rejects mixed public and private DNS records before connecting', async () => {
    await expect(
      performSecureHttpRequest('https://rebind.example.com', {
        dnsLookup: async () => [
          { address: '93.184.216.34', family: 4 },
          { address: '10.0.0.5', family: 4 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'UNSAFE_DESTINATION' });
  });

  it('manages website lifecycle, quota enforcement, soft-delete, and ownership isolation', async () => {
    const userA = await registerUser('ws-a@flowpilot.dev');
    const userB = await registerUser('ws-b@flowpilot.dev');

    // Mock live validator inside the service module for deterministic DB lifecycle tests
    const validationModule = await import('../src/services/website-validation.service');
    vi.spyOn(validationModule, 'validatePublicWebsite').mockImplementation(async (rawUrl) => {
      const normalized = normalizeWebsiteUrl(rawUrl);
      return {
        originalUrl: normalized.originalUrl,
        normalizedUrl: normalized.normalizedUrl,
        finalUrl: normalized.normalizedUrl,
        hostname: normalized.hostname,
        httpStatusCode: 200,
        isHttps: normalized.protocol === 'https:',
        responseTimeMs: 120,
        validatedAt: new Date(),
        reachable: true,
      };
    });

    // Free user cannot set hourly schedule
    const badInterval = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Fast Site', url: 'https://example.com', scheduleIntervalMinutes: 60 });
    expect(badInterval.status).toBe(400);
    expect(badInterval.body.error.code).toBe('INVALID_AUDIT_INTERVAL');

    // Create first website
    const created = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Example', url: 'example.com' });
    expect(created.status).toBe(201);
    const siteId = created.body.data.website.id as string;
    expect(created.body.data.website.normalizedUrl).toBe('https://example.com');
    expect(created.body.data.website.validationStatus).toBe('verified');

    // Duplicate website rejected
    const dup = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Example Dup', url: 'https://EXAMPLE.com/' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_WEBSITE');

    // Fill remaining 4 Free plan slots so total active websites = 5
    for (let i = 2; i <= 5; i += 1) {
      const extra = await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ name: `Extra ${i}`, url: `https://extra-${i}.example.org` });
      expect(extra.status).toBe(201);
    }

    // Free limit reached on 6th distinct website
    const sixth = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'IANA', url: 'https://www.iana.org' });
    expect(sixth.status).toBe(403);
    expect(sixth.body.error.code).toBe('WEBSITE_LIMIT_REACHED');

    // Cross-user access denied
    const crossEdit = await request(app)
      .patch(`/api/v1/websites/${siteId}`)
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ name: 'Hijacked' });
    expect(crossEdit.status).toBe(404);

    // Edit website name
    const edited = await request(app)
      .patch(`/api/v1/websites/${siteId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Example Renamed' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.website.name).toBe('Example Renamed');

    // Pause & resume
    const paused = await request(app)
      .post(`/api/v1/websites/${siteId}/pause`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(paused.status).toBe(200);
    expect(paused.body.data.website.status).toBe('paused');
    expect(paused.body.data.website.pauseReason).toBe('manual');

    const resumed = await request(app)
      .post(`/api/v1/websites/${siteId}/resume`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.website.status).toBe('active');

    // Soft-delete releases quota & allows re-creation of the same URL
    const deleted = await request(app)
      .delete(`/api/v1/websites/${siteId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(deleted.status).toBe(200);
    expect(await Website.countDocuments({ userId: userA.userId, deletedAt: null })).toBe(4);

    const recreated = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Example Re-added', url: 'https://example.com' });
    expect(recreated.status).toBe(201);

    // Disabled user rejected
    await User.updateOne({ _id: userA.userId }, { $set: { status: 'disabled' } });
    const disabledRes = await request(app)
      .get('/api/v1/websites')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(disabledRes.status).toBe(403);

    // Business plan allows 15-minute intervals
    await Subscription.updateOne(
      { userId: userB.userId },
      { $set: { plan: 'business', status: 'active' } },
    );
    const bizSite = await request(app)
      .post('/api/v1/websites')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ name: 'Biz Site', url: 'https://www.iana.org', scheduleIntervalMinutes: 15 });
    expect(bizSite.status).toBe(201);
    expect(bizSite.body.data.website.scheduleIntervalMinutes).toBe(15);
  });
});
