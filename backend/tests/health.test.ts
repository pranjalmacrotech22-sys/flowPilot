import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';

describe('FlowPilot API foundation', () => {
  it('GET /api/v1/health returns a consistent health response without secrets', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.headers['x-content-type-options']).toBe('nosniff');

    expect(response.body.success).toBe(true);
    expect(typeof response.body.message).toBe('string');
    expect(response.body.meta).toBeDefined();
    expect(typeof response.body.meta.timestamp).toBe('string');

    expect(response.body.data).toMatchObject({
      status: 'ok',
      service: 'flowpilot-api',
      environment: 'test',
      database: {
        status: 'disconnected',
        configured: false,
      },
    });
    expect(typeof response.body.data.uptimeSeconds).toBe('number');
    expect(typeof response.body.data.timestamp).toBe('string');

    // Ensure sensitive environment fields are never exposed
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain('MONGODB_URI');
    expect(serialized).not.toContain('JWT_ACCESS_SECRET');
    expect(serialized).not.toContain('JWT_REFRESH_SECRET');
  });

  it('returns a consistent 404 JSON error for unknown API routes', async () => {
    const response = await request(app).get('/api/v1/non-existent-endpoint');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'NOT_FOUND',
      },
    });
    expect(response.body.error.message).toContain('/api/v1/non-existent-endpoint');
    expect(typeof response.body.meta?.timestamp).toBe('string');
  });

  it('returns a consistent 400 JSON error for malformed JSON payloads', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"invalidJson":');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
    expect(typeof response.body.meta?.timestamp).toBe('string');
  });

  it('blocks disallowed CORS origins with a consistent 403 error response', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted.example.com');

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: 'FORBIDDEN',
      },
    });
  });
});
