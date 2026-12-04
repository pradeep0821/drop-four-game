import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';

describe('@arcade/server API', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({
      env: {
        NODE_ENV: 'test',
        DATABASE_URL: undefined,
      },
      logger: false,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns service status and timestamp', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ ok: boolean; service: string; timestamp: string }>();
    expect(body.ok).toBe(true);
    expect(body.service).toBe('arcade-api');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it('POST /api/v1/guest/session creates and resumes a guest profile', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/session',
      payload: { username: 'ArcadeAce', avatar: 'neon-gold' },
    });

    expect(createRes.statusCode).toBe(200);
    const created = createRes.json<{
      profile: {
        id: string;
        accountType: string;
        guestCode: string;
        username: string;
        avatar: string;
        xp: number;
        level: number;
      };
    }>();

    expect(created.profile.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(created.profile.accountType).toBe('guest');
    expect(created.profile.guestCode).toMatch(/^G-[A-F0-9]{8}$/);
    expect(created.profile.username).toBe('ArcadeAce');
    expect(created.profile.avatar).toBe('neon-gold');
    expect(created.profile.xp).toBe(0);
    expect(created.profile.level).toBe(1);

    const resumeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/session',
      payload: { guestCode: created.profile.guestCode },
    });

    expect(resumeRes.statusCode).toBe(200);
    const resumed = resumeRes.json<{ profile: { id: string; guestCode: string } }>();
    expect(resumed.profile.id).toBe(created.profile.id);
    expect(resumed.profile.guestCode).toBe(created.profile.guestCode);
  });

  it('POST /api/v1/progression/sync validates and clamps XP/stats', async () => {
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/api/v1/guest/session',
      payload: {},
    });
    const { profile } = sessionRes.json<{ profile: { id: string } }>();

    // Valid sync with over-limit xpDelta (2500 -> clamped to 500) and winsDelta (50 -> clamped to 25)
    const syncRes = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      payload: {
        userId: profile.id,
        xpDelta: 2500,
        winsDelta: 50,
        lossesDelta: 1,
        drawsDelta: 0,
        currentStreak: 3,
      },
    });

    expect(syncRes.statusCode).toBe(200);
    const synced = syncRes.json<{
      profile: {
        xp: number;
        level: number;
        totalWins: number;
        totalLosses: number;
        currentStreak: number;
        bestStreak: number;
      };
    }>();

    expect(synced.profile.xp).toBe(500);
    expect(synced.profile.level).toBe(6);
    expect(synced.profile.totalWins).toBe(25);
    expect(synced.profile.totalLosses).toBe(1);
    expect(synced.profile.currentStreak).toBe(3);
    expect(synced.profile.bestStreak).toBe(3);

    // Invalid payload (negative xpDelta, invalid UUID) returns 400
    const invalidRes = await app.inject({
      method: 'POST',
      url: '/api/v1/progression/sync',
      payload: {
        userId: 'not-a-uuid',
        xpDelta: -50,
      },
    });
    expect(invalidRes.statusCode).toBe(400);
  });

  it('GET /api/v1/daily/drop-four returns canonical UTC date and deterministic metadata', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/daily/drop-four',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      challenge: {
        gameId: string;
        dateUtc: string;
        resetsAtUtc: string;
        seed: string;
        title: string;
        metadata: Record<string, unknown>;
      };
    }>();

    const todayUtc = new Date().toISOString().slice(0, 10);
    expect(body.challenge.gameId).toBe('drop-four');
    expect(body.challenge.dateUtc).toBe(todayUtc);
    expect(body.challenge.seed).toHaveLength(16);
    expect(body.challenge.metadata).toMatchObject({
      boardColumns: 7,
      boardRows: 6,
      connectLength: 4,
    });
  });

  it('GET /api/v1/leaderboard/drop-four returns rankings list', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/leaderboard/drop-four?limit=10',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ gameId: string; entries: unknown[] }>();
    expect(body.gameId).toBe('drop-four');
    expect(Array.isArray(body.entries)).toBe(true);
  });
});
