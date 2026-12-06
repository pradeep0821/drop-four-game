import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify, {
  type FastifyInstance,
  type FastifyPluginAsync,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import { z } from 'zod';
import { parseEnv, type EnvConfig } from './config/env.js';
import {
  createArcadeRepository,
  type ArcadeRepository,
  type SessionRecord,
} from './repositories/arcade-repository.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  buildSigningConfig,
  generateCsrfToken,
  hashSecret,
  isAllowedOrigin,
  parseCookies,
  serializeCookie,
  signSessionToken,
  verifySessionToken,
  type SessionSigningConfig,
} from './security/session.js';
import { RoomManager } from './ws/roomManager.js';
import { createRoomsPlugin } from './ws/roomsPlugin.js';

export interface BuildAppOptions {
  env?: Partial<EnvConfig>;
  repository?: ArcadeRepository;
  logger?: FastifyServerOptions['logger'];
}

const guestSessionBodySchema = z
  .object({
    guestCode: z.string().trim().min(3).max(64).optional(),
    username: z.string().trim().min(1).max(32).optional(),
    avatar: z.string().trim().min(1).max(32).optional(),
  })
  .optional()
  .default({});

const recoverSessionBodySchema = z.object({
  guestCode: z.string().trim().min(3).max(64),
  recoveryToken: z.string().trim().min(10).max(128),
});

const progressionSyncBodySchema = z.object({
  userId: z.string().uuid().optional(),
  xpDelta: z.number().int().min(0).max(5000).default(0),
  winsDelta: z.number().int().min(0).max(500).default(0),
  lossesDelta: z.number().int().min(0).max(500).default(0),
  drawsDelta: z.number().int().min(0).max(500).default(0),
  currentStreak: z.number().int().min(0).max(100_000).optional(),
  dailyStreak: z.number().int().min(0).max(100_000).optional(),
});

const gameIdParamsSchema = z.object({
  gameId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/i, 'Invalid gameId format'),
});

const leaderboardQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function resolveCorsOrigin(corsOrigin: string): boolean | string | string[] {
  if (corsOrigin === '*') {
    return true;
  }
  const origins = corsOrigin
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return origins.length === 1 ? origins[0] : origins;
}

function issueAuthCookies(
  reply: FastifyReply,
  sessionToken: string,
  csrfToken: string,
  env: EnvConfig,
): void {
  const secure = env.NODE_ENV === 'production';
  const maxAgeSec = env.SESSION_TTL_DAYS * 24 * 60 * 60;
  reply.header('Set-Cookie', [
    serializeCookie(SESSION_COOKIE_NAME, sessionToken, { httpOnly: true, secure, maxAgeSec }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, { httpOnly: false, secure, maxAgeSec }),
  ]);
}

function clearAuthCookies(reply: FastifyReply, env: EnvConfig): void {
  const secure = env.NODE_ENV === 'production';
  reply.header('Set-Cookie', [
    serializeCookie(SESSION_COOKIE_NAME, '', { httpOnly: true, secure, maxAgeSec: 0 }),
    serializeCookie(CSRF_COOKIE_NAME, '', { httpOnly: false, secure, maxAgeSec: 0 }),
  ]);
}

async function authenticateRequest(
  request: FastifyRequest,
  repo: ArcadeRepository,
  signing: SessionSigningConfig,
  env: EnvConfig,
  reply?: FastifyReply,
): Promise<{ session: SessionRecord; viaCookie: boolean; cookies: Record<string, string> } | null> {
  const cookies = parseCookies(request.headers.cookie);
  const authHeader = request.headers.authorization;
  let rawToken: string | undefined;
  let viaCookie = false;

  if (cookies[SESSION_COOKIE_NAME]) {
    rawToken = cookies[SESSION_COOKIE_NAME];
    viaCookie = true;
  } else if (authHeader?.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  }

  if (!rawToken) return null;
  const verified = verifySessionToken(rawToken, signing);
  if (!verified) return null;

  const active = await repo.findActiveSession(verified.sessionId);
  if (!active) return null;

  // Sliding renewal when < 7 days remain
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  if (reply && active.expiresAt.getTime() - Date.now() < sevenDaysMs) {
    const nextExp = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
    await repo.renewSession(active.id, nextExp);
    const refreshedToken = signSessionToken(active.id, signing);
    const csrfToken = cookies[CSRF_COOKIE_NAME] || generateCsrfToken();
    issueAuthCookies(reply, refreshedToken, csrfToken, env);
  }

  return { session: active, viaCookie, cookies };
}

function verifyCsrfAndOrigin(
  request: FastifyRequest,
  viaCookie: boolean,
  cookies: Record<string, string>,
  corsOrigin: string,
): boolean {
  const origin = request.headers.origin;
  const fetchSite = request.headers['sec-fetch-site'] as string | undefined;
  if (!isAllowedOrigin(origin, fetchSite, corsOrigin)) {
    return false;
  }
  if (viaCookie) {
    const cookieCsrf = cookies[CSRF_COOKIE_NAME];
    const headerCsrf = request.headers['x-csrf-token'];
    if (!cookieCsrf || typeof headerCsrf !== 'string' || headerCsrf !== cookieCsrf) {
      return false;
    }
  }
  return true;
}

function createV1Routes(
  repo: ArcadeRepository,
  env: EnvConfig,
  signing: SessionSigningConfig,
): FastifyPluginAsync {
  return async (fastify) => {
    fastify.get('/health', async () => {
      return {
        ok: true,
        service: 'arcade-api',
        timestamp: new Date().toISOString(),
      };
    });

    fastify.post('/guest/session', async (request, reply) => {
      const parsed = guestSessionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid guest session payload',
          issues: parsed.error.issues,
        });
      }

      // Resume only if caller holds a valid, non-revoked session cookie/token
      const existingAuth = await authenticateRequest(request, repo, signing, env, reply);
      if (existingAuth) {
        const existingProfile = await repo.getProfileById(existingAuth.session.userId);
        if (existingProfile) {
          return reply.code(200).send({ profile: existingProfile, resumed: true });
        }
      }

      const { profile, recoveryToken } = await repo.createGuestWithRecovery(parsed.data);
      const sessionId = randomUUID();
      const sessionToken = signSessionToken(sessionId, signing);
      const csrfToken = generateCsrfToken();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

      await repo.createSessionRecord({
        sessionId,
        userId: profile.id,
        tokenHash: hashSecret(sessionToken),
        keyVersion: signing.currentKid,
        userAgent: request.headers['user-agent'],
        expiresAt,
      });

      issueAuthCookies(reply, sessionToken, csrfToken, env);
      return reply.code(200).send({ profile, recoveryToken, csrfToken });
    });

    fastify.post('/guest/recover', async (request, reply) => {
      const origin = request.headers.origin;
      const fetchSite = request.headers['sec-fetch-site'] as string | undefined;
      if (!isAllowedOrigin(origin, fetchSite, env.CORS_ORIGIN)) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: 'Invalid origin' });
      }

      const parsed = recoverSessionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid recovery payload',
          issues: parsed.error.issues,
        });
      }

      const recovered = await repo.recoverGuestAccount(parsed.data);
      if (!recovered) {
        return reply.code(401).send({
          error: 'UNAUTHORIZED',
          message: 'Invalid guestCode or recoveryToken',
        });
      }

      const sessionId = randomUUID();
      const sessionToken = signSessionToken(sessionId, signing);
      const csrfToken = generateCsrfToken();
      const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

      await repo.createSessionRecord({
        sessionId,
        userId: recovered.profile.id,
        tokenHash: hashSecret(sessionToken),
        keyVersion: signing.currentKid,
        userAgent: request.headers['user-agent'],
        expiresAt,
      });

      issueAuthCookies(reply, sessionToken, csrfToken, env);
      return reply.code(200).send({
        profile: recovered.profile,
        recoveryToken: recovered.recoveryToken,
        csrfToken,
      });
    });

    fastify.post('/guest/logout', async (request, reply) => {
      const auth = await authenticateRequest(request, repo, signing, env);
      if (!auth) {
        return reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Valid session required' });
      }
      if (!verifyCsrfAndOrigin(request, auth.viaCookie, auth.cookies, env.CORS_ORIGIN)) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: 'CSRF or Origin validation failed' });
      }
      await repo.revokeSession(auth.session.id);
      clearAuthCookies(reply, env);
      return reply.code(200).send({ ok: true });
    });

    fastify.post('/progression/sync', async (request, reply) => {
      const auth = await authenticateRequest(request, repo, signing, env, reply);
      if (!auth) {
        return reply.code(401).send({
          error: 'UNAUTHORIZED',
          message: 'Verified guest session required',
        });
      }
      if (!verifyCsrfAndOrigin(request, auth.viaCookie, auth.cookies, env.CORS_ORIGIN)) {
        return reply.code(403).send({
          error: 'FORBIDDEN',
          message: 'CSRF or Origin validation failed',
        });
      }

      const parsed = progressionSyncBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid progression sync payload',
          issues: parsed.error.issues,
        });
      }

      if (parsed.data.userId && parsed.data.userId !== auth.session.userId) {
        return reply.code(403).send({
          error: 'FORBIDDEN',
          message: 'Cannot sync progression for another user',
        });
      }

      const updated = await repo.syncProgression({
        ...parsed.data,
        userId: auth.session.userId,
      });
      if (!updated) {
        return reply.code(404).send({
          error: 'NOT_FOUND',
          message: 'Guest profile not found',
        });
      }

      return reply.code(200).send({ profile: updated });
    });

    fastify.get('/daily/:gameId', async (request, reply) => {
      const paramsParsed = gameIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid gameId parameter',
          issues: paramsParsed.error.issues,
        });
      }

      const challenge = await repo.getDailyChallenge(paramsParsed.data.gameId);
      return reply.code(200).send({ challenge });
    });

    fastify.get('/leaderboard/:gameId', async (request, reply) => {
      const paramsParsed = gameIdParamsSchema.safeParse(request.params);
      if (!paramsParsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid gameId parameter',
          issues: paramsParsed.error.issues,
        });
      }

      const queryParsed = leaderboardQuerySchema.safeParse(request.query);
      if (!queryParsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid leaderboard query parameters',
          issues: queryParsed.error.issues,
        });
      }

      const entries = await repo.getLeaderboard(
        paramsParsed.data.gameId,
        queryParsed.data.limit,
      );
      return reply.code(200).send({
        gameId: paramsParsed.data.gameId,
        entries,
      });
    });
  };
}

/**
 * Builds and configures the Fastify 5 application instance with security plugins,
 * log redaction, session verification, and v1 routes.
 */
export async function buildApp(opts: BuildAppOptions = {}): Promise<FastifyInstance> {
  const baseEnv = parseEnv();
  const env: EnvConfig = {
    ...baseEnv,
    ...opts.env,
  };
  const signing = buildSigningConfig(env);

  const app = Fastify({
    logger:
      opts.logger ??
      (env.NODE_ENV === 'test'
        ? false
        : {
            level: env.NODE_ENV === 'production' ? 'info' : 'debug',
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'body.recoveryToken',
                '*.recoveryToken',
                'DATABASE_URL',
                'SESSION_SECRET_CURRENT',
                'SESSION_SECRET_PREVIOUS',
              ],
              censor: '[REDACTED]',
            },
          }),
    trustProxy:
      env.TRUST_PROXY !== false
        ? env.TRUST_PROXY
        : env.TRUST_HOSTINGER_PROXY
          ? (_addr: string, hop: number) => hop <= 1
          : false,
  });

  const repo =
    opts.repository ??
    createArcadeRepository(env.DATABASE_URL, {
      ssl: env.DATABASE_SSL_MODE === 'disable' ? false : env.DATABASE_SSL_MODE,
      sslRootCertPath: env.PGSSLROOTCERT,
      caCertPem: env.DATABASE_CA_CERT,
      nodeEnv: env.NODE_ENV,
    });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: resolveCorsOrigin(env.CORS_ORIGIN),
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  await app.register(createV1Routes(repo, env, signing), { prefix: '/api/v1' });

  let roomManager: RoomManager | null = null;
  if (env.ENABLE_WS_MULTIPLAYER) {
    roomManager = new RoomManager(repo, signing);
    await app.register(websocket, {
      options: { maxPayload: 16 * 1024 },
    });
    await app.register(createRoomsPlugin(repo, env, signing, roomManager));
  }

  const webDistDir = path.resolve(process.cwd(), 'apps/web/dist');
  if (fs.existsSync(path.join(webDistDir, 'index.html'))) {
    const mimeTypes: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.ico': 'image/x-icon',
    };
    app.setNotFoundHandler(async (request, reply) => {
      const urlPath = request.url.split('?')[0];
      if (urlPath.startsWith('/api/') || urlPath.startsWith('/ws/')) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Route not found' });
      }
      const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const candidate = path.resolve(webDistDir, relPath);
      const filePath =
        candidate.startsWith(webDistDir + path.sep) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
          ? candidate
          : path.join(webDistDir, 'index.html');
      const ext = path.extname(filePath);
      if (path.basename(filePath) === 'sw.js' || ext === '.html') {
        reply.header('Cache-Control', 'no-cache');
      } else if (urlPath.startsWith('/assets/')) {
        reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      }
      return reply
        .type(mimeTypes[ext] ?? 'application/octet-stream')
        .send(fs.createReadStream(filePath));
    });
  }

  app.addHook('onClose', async () => {
    roomManager?.shutdown();
    await repo.close();
  });

  return app;
}
