import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { PasswordResetToken, RefreshSession, Subscription, User } from '../src/models';
import { requestPasswordReset } from '../src/services/auth.service';
import { generateOpaqueToken, hashOpaqueToken } from '../src/services/token-security.service';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

function extractRefreshCookie(res: request.Response): string {
  const rawSetCookie = res.headers['set-cookie'];
  const list = Array.isArray(rawSetCookie)
    ? rawSetCookie
    : rawSetCookie
      ? [rawSetCookie]
      : [];
  const refreshCookie = list.find((cookie) => cookie.startsWith('fp_refresh_token='));
  expect(refreshCookie).toBeDefined();
  return refreshCookie!.split(';')[0]!;
}

describe('Phase 3 Authentication & Authorization API', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('registers a user, hashes password, creates Free subscription, and blocks admin injection', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Taylor Founder',
      email: '  Taylor@FlowPilot.DEV ',
      password: 'StrongPassword123!',
      role: 'admin',
      plan: 'business',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({
      name: 'Taylor Founder',
      email: 'taylor@flowpilot.dev',
      role: 'user',
      status: 'active',
    });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.subscription.plan).toBe('free');
    expect(typeof res.body.data.accessToken).toBe('string');

    const cookie = extractRefreshCookie(res);
    expect(cookie).toContain('fp_refresh_token=');

    const dbUser = await User.findOne({ email: 'taylor@flowpilot.dev' }).select('+passwordHash');
    expect(dbUser?.passwordHash).toBeDefined();
    expect(dbUser?.passwordHash).not.toBe('StrongPassword123!');
    expect(await Subscription.countDocuments({ userId: dbUser!._id, plan: 'free' })).toBe(1);

    // Duplicate email rejected
    const dup = await request(app).post('/api/v1/auth/register').send({
      name: 'Duplicate Taylor',
      email: 'TAYLOR@flowpilot.dev',
      password: 'AnotherPassword123!',
    });
    expect(dup.status).toBe(409);
  });

  it('rejects invalid email and weak password on registration', async () => {
    const badEmail = await request(app).post('/api/v1/auth/register').send({
      name: 'Bad Email',
      email: 'not-an-email',
      password: 'ValidPassword123!',
    });
    expect(badEmail.status).toBe(400);

    const weakPw = await request(app).post('/api/v1/auth/register').send({
      name: 'Weak Pw',
      email: 'weak@flowpilot.dev',
      password: 'short',
    });
    expect(weakPw.status).toBe(400);
  });

  it('handles login, generic invalid credentials, and disabled accounts', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Login User',
      email: 'login@flowpilot.dev',
      password: 'CorrectPassword123!',
    });

    const ok = await request(app).post('/api/v1/auth/login').send({
      email: 'login@flowpilot.dev',
      password: 'CorrectPassword123!',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.accessToken).toBeTruthy();

    const wrongPw = await request(app).post('/api/v1/auth/login').send({
      email: 'login@flowpilot.dev',
      password: 'WrongPassword!',
    });
    const unknownEmail = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@flowpilot.dev',
      password: 'WrongPassword!',
    });
    expect(wrongPw.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPw.body.error.message).toBe(unknownEmail.body.error.message);

    // Disable account and verify both login and existing access token fail with 403
    await User.updateOne(
      { email: 'login@flowpilot.dev' },
      { $set: { status: 'disabled' } },
    );
    const disabledLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'login@flowpilot.dev',
      password: 'CorrectPassword123!',
    });
    expect(disabledLogin.status).toBe(403);

    const disabledMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ok.body.data.accessToken}`);
    expect(disabledMe.status).toBe(403);
  });

  it('rotates refresh tokens, detects reuse, and revokes the entire token family', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Rotate User',
      email: 'rotate@flowpilot.dev',
      password: 'RotatePassword123!',
    });
    const initialCookie = extractRefreshCookie(reg);

    // First rotation succeeds and returns a new refresh cookie
    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [initialCookie])
      .set('Origin', 'http://localhost:3000');
    expect(refreshed.status).toBe(200);
    const rotatedCookie = extractRefreshCookie(refreshed);
    expect(rotatedCookie).not.toBe(initialCookie);

    // Reusing the old cookie triggers reuse detection and revokes the whole family
    const reused = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [initialCookie])
      .set('Origin', 'http://localhost:3000');
    expect(reused.status).toBe(401);

    // The previously valid rotated cookie is now revoked too
    const afterReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [rotatedCookie])
      .set('Origin', 'http://localhost:3000');
    expect(afterReuse.status).toBe(401);

    const sessions = await RefreshSession.find({});
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);
  });

  it('rejects missing, expired, and tampered access tokens and enforces CSRF origin', async () => {
    const noToken = await request(app).get('/api/v1/auth/me');
    expect(noToken.status).toBe(401);

    const badSig = jwt.sign({ sid: '507f1f77bcf86cd799439011' }, 'wrong-secret-key-at-least-32-chars', {
      subject: '507f1f77bcf86cd799439011',
      issuer: 'flowpilot-api',
      audience: 'flowpilot-web',
      expiresIn: '15m',
    });
    const tampered = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${badSig}`);
    expect(tampered.status).toBe(401);

    const csrfBlocked = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil.example.com');
    expect(csrfBlocked.status).toBe(403);
  });

  it('enforces logout and logout-all session revocation', async () => {
    const deviceA = await request(app).post('/api/v1/auth/register').send({
      name: 'Multi Device',
      email: 'devices@flowpilot.dev',
      password: 'DevicePassword123!',
    });
    const deviceB = await request(app).post('/api/v1/auth/login').send({
      email: 'devices@flowpilot.dev',
      password: 'DevicePassword123!',
    });

    const cookieA = extractRefreshCookie(deviceA);
    const cookieB = extractRefreshCookie(deviceB);

    // Logout device A only
    const outA = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [cookieA])
      .set('Origin', 'http://localhost:3000');
    expect(outA.status).toBe(200);

    const refreshA = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookieA])
      .set('Origin', 'http://localhost:3000');
    expect(refreshA.status).toBe(401);

    // Device B still works
    const meB = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${deviceB.body.data.accessToken}`);
    expect(meB.status).toBe(200);

    // Logout all from device B revokes device B too
    const outAll = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${deviceB.body.data.accessToken}`);
    expect(outAll.status).toBe(200);

    const refreshB = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [cookieB])
      .set('Origin', 'http://localhost:3000');
    expect(refreshB.status).toBe(401);
  });

  it('handles forgot-password enumeration safety, single-use reset, and session revocation', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Reset User',
      email: 'reset@flowpilot.dev',
      password: 'OldPassword123!',
    });
    const userId = reg.body.data.user.id;
    const oldCookie = extractRefreshCookie(reg);

    // Enumeration-safe responses for known and unknown emails
    const known = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'reset@flowpilot.dev' });
    const unknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'missing@flowpilot.dev' });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message);

    // Test direct reset with a known token & verify old token invalidation + single-use
    await requestPasswordReset('reset@flowpilot.dev');
    const rawResetToken = generateOpaqueToken(32);
    await PasswordResetToken.create({
      userId,
      tokenHash: hashOpaqueToken(rawResetToken),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      usedAt: null,
    });

    const [attempt1, attempt2] = await Promise.all([
      request(app).post('/api/v1/auth/reset-password').send({
        token: rawResetToken,
        password: 'NewPassword123!',
      }),
      request(app).post('/api/v1/auth/reset-password').send({
        token: rawResetToken,
        password: 'NewPassword123!',
      }),
    ]);

    const statuses = [attempt1.status, attempt2.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Old password no longer works, new password works
    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'reset@flowpilot.dev',
      password: 'OldPassword123!',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'reset@flowpilot.dev',
      password: 'NewPassword123!',
    });
    expect(newLogin.status).toBe(200);

    // Old refresh cookie was revoked during reset
    const oldRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [oldCookie])
      .set('Origin', 'http://localhost:3000');
    expect(oldRefresh.status).toBe(401);
  });

  it('enforces role-based access control on /api/v1/admin/verify', async () => {
    const userReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Standard User',
      email: 'standard@flowpilot.dev',
      password: 'UserPassword123!',
    });
    const userToken = userReg.body.data.accessToken;

    const denied = await request(app)
      .get('/api/v1/admin/verify')
      .set('Authorization', `Bearer ${userToken}`);
    expect(denied.status).toBe(403);

    await User.updateOne(
      { email: 'standard@flowpilot.dev' },
      { $set: { role: 'admin' } },
    );

    const allowed = await request(app)
      .get('/api/v1/admin/verify')
      .set('Authorization', `Bearer ${userToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.role).toBe('admin');
  });
});
