import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { signSessionToken, verifySessionToken } from './security/session.js';

function extractCookieMap(setCookieHeader: string | string[] | undefined): Record<string, string> {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  const out: Record<string, string> = {};
  for (const item of list) {
    const [kv] = item.split(';');
    const eq = kv.indexOf('=');
    if (eq > 0) {
      out[kv.slice(0, eq).trim()] = decodeURIComponent(kv.slice(eq + 1).trim());
    }
  }
  return out;
}

describe('@arcade/server API & Step 6.1 Session Security', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({
      env: {
        NODE_ENV: 'test',
        DATABASE_URL: undefined,
        CORS_ORIGIN: 'https://arcade.example.com',
        SESSION_SECRET_KID: 'v2',
        SESSION_SECRET_CURRENT: 'ephemeral-test-secret-current-32chars!!',
        SESSION_SECRET_PREVIOUS_KID: 'v1',
        SESSION_SECRET_PREVIOUS: 'ephemeral-test-secret-previous-32chars!',
      },
      logger: false,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns service status and timestamp', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ ok: boolean; service: string; timestamp: string }>();
    expect(body.ok).toBe(true);
    expect(body.service).toBe('arcade-api');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it('requires SESSION_SECRET_CURRENT >= 32 chars in production', () => {
    expect(() => parseEnv({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET_CURRENT/);
  });

  it('defaults TRUST_PROXY to false, validates IP/CIDR allowlist, and rejects untrusted spoofed headers', async () => {
    expect(parseEnv({}).TRUST_PROXY).toBe(false);
    expect(parseEnv({ TRUST_PROXY: '127.0.0.1,::1' }).TRUST_PROXY).toEqual(['127.0.0.1', '::1']);
    expect(parseEnv({ TRUST_PROXY: '10.0.0.0/8' }).TRUST_PROXY).toEqual(['10.0.0.0/8']);
    expect(() => parseEnv({ TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ TRUST_PROXY: '1' })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ TRUST_PROXY: 'not-an-ip' })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ TRUST_PROXY: '10.0.0.1/99' })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ TRUST_PROXY: '0.0.0.0/0' })).toThrow(/TRUST_PROXY/);
    expect(() => parseEnv({ TRUST_PROXY: '::/0' })).toThrow(/TRUST_PROXY/);

    // 1. Unset TRUST_PROXY (false): ignores spoofed X-Forwarded-For
    const defaultApp = await buildApp({
      env: { NODE_ENV: 'test', DATABASE_URL: undefined },
      logger: false,
    });
    defaultApp.get('/_test-ip', async (req) => ({ ip: req.ip }));
    const defaultRes = await defaultApp.inject({
      method: 'GET',
      url: '/_test-ip',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.50' },
    });
    expect(defaultRes.json<{ ip: string }>().ip).toBe('127.0.0.1');
    await defaultApp.close();

    // 2. Explicit allowlist: trusts forwarded header ONLY from trusted proxy IP
    const proxiedApp = await buildApp({
      env: { NODE_ENV: 'test', DATABASE_URL: undefined, TRUST_PROXY: ['10.0.0.5'] },
      logger: false,
    });
    proxiedApp.get('/_test-ip', async (req) => ({ ip: req.ip }));

    const fromTrusted = await proxiedApp.inject({
      method: 'GET',
      url: '/_test-ip',
      remoteAddress: '10.0.0.5',
      headers: { 'x-forwarded-for': '203.0.113.50' },
    });
    expect(fromTrusted.json<{ ip: string }>().ip).toBe('203.0.113.50');

    const fromUntrusted = await proxiedApp.inject({
      method: 'GET',
      url: '/_test-ip',
      remoteAddress: '198.51.100.9',
      headers: { 'x-forwarded-for': '203.0.113.50' },
    });
    expect(fromUntrusted.json<{ ip: string }>().ip).toBe('198.51.100.9');
    await proxiedApp.close();
  });

  it('supports key-versioned HMAC rotation (v1 previous -> v2 current)', () => {
    const oldToken = signSessionToken('sess-123', {
      currentKid: 'v1',
      currentSecret: 'ephemeral-test-secret-previous-32chars!',
    });
    const verified = verifySessionToken(oldToken, {
      currentKid: 'v2',
      currentSecret: 'ephemeral-test-secret-current-32chars!!',
      previousKid: 'v1',
      previousSecret: 'ephemeral-test-secret-previous-32chars!',
    });
    expect(verified).toEqual({ sessionId: 'sess-123', kid: 'v1' });
    expect(verifySessionToken(`${oldToken}tampered`, {
      currentKid: 'v2',
      currentSecret: 'ephemeral-test-secret-current-32chars!!',
    })).toBeNull();
  });

  it('prevents guestCode-only hijacking and requires high-entropy recoveryToken', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/session',
      payload: { username: 'ArcadeAce', avatar: 'neon-gold' },
    });
    expect(createRes.statusCode).toBe(200);
    const created = createRes.json<{
      profile: { id: string; guestCode: string; username: string };
      recoveryToken: string;
    }>();
    expect(created.recoveryToken).toMatch(/^R-[A-F0-9]{32}$/);

    // Guessable guestCode alone must NOT resume the existing account
    const hijackRes = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/session',
      payload: { guestCode: created.profile.guestCode },
    });
    expect(hijackRes.statusCode).toBe(200);
    expect(hijackRes.json<{ profile: { id: string } }>().profile.id).not.toBe(created.profile.id);

    // Wrong recoveryToken is rejected with 401
    const badRecover = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/recover',
      payload: { guestCode: created.profile.guestCode, recoveryToken: 'R-00000000000000000000000000000000' },
    });
    expect(badRecover.statusCode).toBe(401);

    // Valid recoveryToken recovers the account & rotates recoveryToken
    const goodRecover = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/recover',
      payload: { guestCode: created.profile.guestCode, recoveryToken: created.recoveryToken },
    });
    expect(goodRecover.statusCode).toBe(200);
    const recovered = goodRecover.json<{ profile: { id: string }; recoveryToken: string }>();
    expect(recovered.profile.id).toBe(created.profile.id);
    expect(recovered.recoveryToken).not.toBe(created.recoveryToken);
  });

  it('enforces session auth, CSRF, Origin, spoofed userId rejection, and logout revocation on /progression/sync', async () => {
    // 1. Unauthenticated -> 401
    const unauth = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      payload: { xpDelta: 100 },
    });
    expect(unauth.statusCode).toBe(401);

    // Create two sessions
    const s1 = await app.inject({ method: 'POST', url: '/api/v1/guest/session', payload: {} });
    const cookies1 = extractCookieMap(s1.headers['set-cookie']);
    const p1 = s1.json<{ profile: { id: string } }>().profile;

    const s2 = await app.inject({ method: 'POST', url: '/api/v1/guest/session', payload: {} });
    const p2 = s2.json<{ profile: { id: string } }>().profile;

    // 2. Missing CSRF header -> 403
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      headers: {
        cookie: `arcade_sid=${cookies1.arcade_sid}; arcade_csrf=${cookies1.arcade_csrf}`,
      },
      payload: { xpDelta: 100 },
    });
    expect(noCsrf.statusCode).toBe(403);

    // 3. Disallowed Origin -> 403
    const badOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      headers: {
        origin: 'https://evil.example.net',
        cookie: `arcade_sid=${cookies1.arcade_sid}; arcade_csrf=${cookies1.arcade_csrf}`,
        'x-csrf-token': cookies1.arcade_csrf,
      },
      payload: { xpDelta: 100 },
    });
    expect(badOrigin.statusCode).toBe(403);

    // 4. Spoofed userId in body -> 403
    const spoofed = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      headers: {
        origin: 'https://arcade.example.com',
        cookie: `arcade_sid=${cookies1.arcade_sid}; arcade_csrf=${cookies1.arcade_csrf}`,
        'x-csrf-token': cookies1.arcade_csrf,
      },
      payload: { userId: p2.id, xpDelta: 100 },
    });
    expect(spoofed.statusCode).toBe(403);

    // 5. Valid authenticated sync (server derives userId, clamps XP 2500 -> 500)
    const okSync = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      headers: {
        origin: 'https://arcade.example.com',
        cookie: `arcade_sid=${cookies1.arcade_sid}; arcade_csrf=${cookies1.arcade_csrf}`,
        'x-csrf-token': cookies1.arcade_csrf,
      },
      payload: { xpDelta: 2500, winsDelta: 50, lossesDelta: 1, drawsDelta: 0, currentStreak: 3 },
    });
    expect(okSync.statusCode).toBe(200);
    const synced = okSync.json<{ profile: { id: string; xp: number; level: number; totalWins: number } }>().profile;
    expect(synced.id).toBe(p1.id);
    expect(synced.xp).toBe(500);
    expect(synced.level).toBe(6);
    expect(synced.totalWins).toBe(25);

    // 6. Logout revokes session -> subsequent sync returns 401
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/logout',
      headers: {
        origin: 'https://arcade.example.com',
        cookie: `arcade_sid=${cookies1.arcade_sid}; arcade_csrf=${cookies1.arcade_csrf}`,
        'x-csrf-token': cookies1.arcade_csrf,
      },
    });
    expect(logoutRes.statusCode).toBe(200);

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      headers: {
        origin: 'https://arcade.example.com',
        cookie: `arcade_sid=${cookies1.arcade_sid}; arcade_csrf=${cookies1.arcade_csrf}`,
        'x-csrf-token': cookies1.arcade_csrf,
      },
      payload: { xpDelta: 50 },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('GET /api/v1/daily/drop-four and /leaderboard/drop-four work cleanly', async () => {
    const daily = await app.inject({ method: 'GET', url: '/api/v1/daily/drop-four' });
    expect(daily.statusCode).toBe(200);
    expect(daily.json<{ challenge: { gameId: string } }>().challenge.gameId).toBe('drop-four');

    const lb = await app.inject({ method: 'GET', url: '/api/v1/leaderboard/drop-four?limit=10' });
    expect(lb.statusCode).toBe(200);
    expect(lb.json<{ gameId: string; entries: unknown[] }>().entries).toEqual([]);
  });
});
