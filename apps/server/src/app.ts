import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, {
  type FastifyInstance,
  type FastifyPluginAsync,
  type FastifyServerOptions,
} from 'fastify';
import { z } from 'zod';
import { parseEnv, type EnvConfig } from './config/env.js';
import {
  createArcadeRepository,
  type ArcadeRepository,
} from './repositories/arcade-repository.js';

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

const progressionSyncBodySchema = z.object({
  userId: z.string().uuid(),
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

function createV1Routes(repo: ArcadeRepository): FastifyPluginAsync {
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

      const profile = await repo.createOrGetGuestSession(parsed.data);
      return reply.code(200).send({ profile });
    });

    fastify.post('/progression/sync', async (request, reply) => {
      const parsed = progressionSyncBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Invalid progression sync payload',
          issues: parsed.error.issues,
        });
      }

      const updated = await repo.syncProgression(parsed.data);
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
 * Builds and configures the Fastify 5 application instance with security plugins and v1 routes.
 */
export async function buildApp(opts: BuildAppOptions = {}): Promise<FastifyInstance> {
  const baseEnv = parseEnv();
  const env: EnvConfig = {
    ...baseEnv,
    ...opts.env,
  };

  const app = Fastify({
    logger:
      opts.logger ??
      (env.NODE_ENV === 'test'
        ? false
        : {
            level: env.NODE_ENV === 'production' ? 'info' : 'debug',
          }),
    trustProxy: true,
  });

  const repo = opts.repository ?? createArcadeRepository(env.DATABASE_URL);

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: resolveCorsOrigin(env.CORS_ORIGIN),
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  await app.register(createV1Routes(repo), { prefix: '/api/v1' });

  app.addHook('onClose', async () => {
    await repo.close();
  });

  return app;
}
