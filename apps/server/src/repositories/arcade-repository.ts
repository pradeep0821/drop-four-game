import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  createDb,
  dailyChallenges,
  games,
  leaderboardRatings,
  userProgression,
  users,
  type ArcadeDatabase,
} from '@arcade/db';
import { and, desc, eq } from 'drizzle-orm';
import type { Pool } from 'pg';

export interface GuestProfile {
  id: string;
  accountType: 'guest' | 'registered';
  guestCode: string;
  username: string;
  avatar: string;
  xp: number;
  level: number;
  totalWins: number;
  totalLosses: number;
  totalDraws: number;
  currentStreak: number;
  bestStreak: number;
  dailyStreak: number;
  bestDailyStreak: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateGuestSessionInput {
  guestCode?: string;
  username?: string;
  avatar?: string;
}

export interface SyncProgressionInput {
  userId: string;
  xpDelta: number;
  winsDelta: number;
  lossesDelta: number;
  drawsDelta: number;
  currentStreak?: number;
  dailyStreak?: number;
}

export interface DailyChallengeInfo {
  gameId: string;
  dateUtc: string;
  resetsAtUtc: string;
  seed: string;
  title: string;
  metadata: Record<string, unknown>;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  avatar: string;
  rating: number;
  peakRating: number;
  matchesPlayed: number;
}

export interface ArcadeRepository {
  createOrGetGuestSession(input: CreateGuestSessionInput): Promise<GuestProfile>;
  syncProgression(input: SyncProgressionInput): Promise<GuestProfile | null>;
  getDailyChallenge(gameId: string, dateUtc?: string): Promise<DailyChallengeInfo>;
  getLeaderboard(gameId: string, limit?: number): Promise<LeaderboardEntry[]>;
  close(): Promise<void>;
}

const MAX_XP_DELTA_PER_SYNC = 500;
const MAX_MATCH_DELTA_PER_SYNC = 25;
const MAX_STREAK = 10_000;

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function computeLevelFromXp(xp: number): number {
  return Math.floor(Math.max(0, xp) / 100) + 1;
}

export function getCanonicalUtcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getNextUtcMidnightIso(dateUtc: string): string {
  const date = new Date(`${dateUtc}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}

export function buildDailySeed(gameId: string, dateUtc: string): string {
  return createHash('sha256')
    .update(`${gameId}:${dateUtc}:arcade-daily-v1`)
    .digest('hex')
    .slice(0, 16);
}

function generateGuestCode(): string {
  return `G-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function applyClampedProgression(
  profile: GuestProfile,
  input: SyncProgressionInput,
): GuestProfile {
  const clampedXpDelta = clampInt(input.xpDelta, 0, MAX_XP_DELTA_PER_SYNC);
  const clampedWins = clampInt(input.winsDelta, 0, MAX_MATCH_DELTA_PER_SYNC);
  const clampedLosses = clampInt(input.lossesDelta, 0, MAX_MATCH_DELTA_PER_SYNC);
  const clampedDraws = clampInt(input.drawsDelta, 0, MAX_MATCH_DELTA_PER_SYNC);

  const nextXp = profile.xp + clampedXpDelta;
  const nextLevel = computeLevelFromXp(nextXp);
  const nextCurrentStreak =
    input.currentStreak !== undefined
      ? clampInt(input.currentStreak, 0, MAX_STREAK)
      : profile.currentStreak;
  const nextBestStreak = Math.max(profile.bestStreak, nextCurrentStreak);
  const nextDailyStreak =
    input.dailyStreak !== undefined
      ? clampInt(input.dailyStreak, 0, MAX_STREAK)
      : profile.dailyStreak;
  const nextBestDailyStreak = Math.max(profile.bestDailyStreak, nextDailyStreak);

  return {
    ...profile,
    xp: nextXp,
    level: nextLevel,
    totalWins: profile.totalWins + clampedWins,
    totalLosses: profile.totalLosses + clampedLosses,
    totalDraws: profile.totalDraws + clampedDraws,
    currentStreak: nextCurrentStreak,
    bestStreak: nextBestStreak,
    dailyStreak: nextDailyStreak,
    bestDailyStreak: nextBestDailyStreak,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * In-memory repository used when DATABASE_URL is unset (tests & zero-DB local dev).
 */
export class InMemoryArcadeRepository implements ArcadeRepository {
  private readonly profilesById = new Map<string, GuestProfile>();
  private readonly idByGuestCode = new Map<string, string>();
  private readonly leaderboardByGame = new Map<string, LeaderboardEntry[]>();

  async createOrGetGuestSession(
    input: CreateGuestSessionInput,
  ): Promise<GuestProfile> {
    if (input.guestCode) {
      const existingId = this.idByGuestCode.get(input.guestCode);
      if (existingId) {
        const existing = this.profilesById.get(existingId);
        if (existing) {
          return existing;
        }
      }
    }

    const id = randomUUID();
    const guestCode = input.guestCode ?? generateGuestCode();
    const now = new Date().toISOString();
    const profile: GuestProfile = {
      id,
      accountType: 'guest',
      guestCode,
      username: input.username?.trim() || `Player-${guestCode.slice(-4)}`,
      avatar: input.avatar?.trim() || 'classic-red',
      xp: 0,
      level: 1,
      totalWins: 0,
      totalLosses: 0,
      totalDraws: 0,
      currentStreak: 0,
      bestStreak: 0,
      dailyStreak: 0,
      bestDailyStreak: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.profilesById.set(id, profile);
    this.idByGuestCode.set(guestCode, id);
    return profile;
  }

  async syncProgression(input: SyncProgressionInput): Promise<GuestProfile | null> {
    const existing = this.profilesById.get(input.userId);
    if (!existing) {
      return null;
    }

    const updated = applyClampedProgression(existing, input);
    this.profilesById.set(updated.id, updated);
    return updated;
  }

  async getDailyChallenge(
    gameId: string,
    dateUtc: string = getCanonicalUtcDate(),
  ): Promise<DailyChallengeInfo> {
    const seed = buildDailySeed(gameId, dateUtc);
    return {
      gameId,
      dateUtc,
      resetsAtUtc: getNextUtcMidnightIso(dateUtc),
      seed,
      title: `Daily ${gameId} Challenge (${dateUtc})`,
      metadata: {
        boardColumns: 7,
        boardRows: 6,
        connectLength: 4,
        difficulty: 'standard',
      },
    };
  }

  async getLeaderboard(
    gameId: string,
    limit: number = 20,
  ): Promise<LeaderboardEntry[]> {
    const clampedLimit = clampInt(limit, 1, 100);
    const entries = this.leaderboardByGame.get(gameId) ?? [];
    return entries
      .slice()
      .sort((a, b) => b.rating - a.rating)
      .slice(0, clampedLimit)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }

  async close(): Promise<void> {
    this.profilesById.clear();
    this.idByGuestCode.clear();
    this.leaderboardByGame.clear();
  }
}

/**
 * PostgreSQL-backed repository using Drizzle ORM & @arcade/db.
 */
export class PostgresArcadeRepository implements ArcadeRepository {
  private readonly db: ArcadeDatabase;
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    const { db, pool } = createDb(databaseUrl);
    this.db = db;
    this.pool = pool;
  }

  async createOrGetGuestSession(
    input: CreateGuestSessionInput,
  ): Promise<GuestProfile> {
    if (input.guestCode) {
      const existing = await this.db
        .select({
          user: users,
          progression: userProgression,
        })
        .from(users)
        .leftJoin(userProgression, eq(users.id, userProgression.userId))
        .where(eq(users.guestCode, input.guestCode))
        .limit(1);

      if (existing[0]) {
        return this.mapRowToProfile(existing[0].user, existing[0].progression);
      }
    }

    const guestCode = input.guestCode ?? generateGuestCode();
    const username = input.username?.trim() || `Player-${guestCode.slice(-4)}`;
    const avatar = input.avatar?.trim() || 'classic-red';

    const [createdUser] = await this.db
      .insert(users)
      .values({
        accountType: 'guest',
        guestCode,
        username,
        avatar,
      })
      .returning();

    const [createdProg] = await this.db
      .insert(userProgression)
      .values({
        userId: createdUser.id,
      })
      .returning();

    return this.mapRowToProfile(createdUser, createdProg);
  }

  async syncProgression(input: SyncProgressionInput): Promise<GuestProfile | null> {
    const existing = await this.db
      .select({
        user: users,
        progression: userProgression,
      })
      .from(users)
      .leftJoin(userProgression, eq(users.id, userProgression.userId))
      .where(eq(users.id, input.userId))
      .limit(1);

    if (!existing[0]) {
      return null;
    }

    const currentProfile = this.mapRowToProfile(
      existing[0].user,
      existing[0].progression,
    );
    const updated = applyClampedProgression(currentProfile, input);

    await this.db
      .insert(userProgression)
      .values({
        userId: updated.id,
        xp: updated.xp,
        level: updated.level,
        totalWins: updated.totalWins,
        totalLosses: updated.totalLosses,
        totalDraws: updated.totalDraws,
        currentStreak: updated.currentStreak,
        bestStreak: updated.bestStreak,
        dailyStreak: updated.dailyStreak,
        bestDailyStreak: updated.bestDailyStreak,
        updatedAt: new Date(updated.updatedAt),
      })
      .onConflictDoUpdate({
        target: userProgression.userId,
        set: {
          xp: updated.xp,
          level: updated.level,
          totalWins: updated.totalWins,
          totalLosses: updated.totalLosses,
          totalDraws: updated.totalDraws,
          currentStreak: updated.currentStreak,
          bestStreak: updated.bestStreak,
          dailyStreak: updated.dailyStreak,
          bestDailyStreak: updated.bestDailyStreak,
          updatedAt: new Date(updated.updatedAt),
        },
      });

    return updated;
  }

  async getDailyChallenge(
    gameId: string,
    dateUtc: string = getCanonicalUtcDate(),
  ): Promise<DailyChallengeInfo> {
    const existing = await this.db
      .select()
      .from(dailyChallenges)
      .where(
        and(
          eq(dailyChallenges.gameId, gameId),
          eq(dailyChallenges.dateUtc, dateUtc),
        ),
      )
      .limit(1);

    if (existing[0]) {
      return {
        gameId: existing[0].gameId,
        dateUtc: existing[0].dateUtc,
        resetsAtUtc: getNextUtcMidnightIso(existing[0].dateUtc),
        seed: existing[0].seed,
        title: existing[0].title,
        metadata: existing[0].metadataJson,
      };
    }

    const seed = buildDailySeed(gameId, dateUtc);
    const title = `Daily ${gameId} Challenge (${dateUtc})`;
    const metadata: Record<string, unknown> = {
      boardColumns: 7,
      boardRows: 6,
      connectLength: 4,
      difficulty: 'standard',
    };

    // Ensure game row exists before inserting daily challenge if possible.
    await this.db
      .insert(games)
      .values({ id: gameId, name: gameId })
      .onConflictDoNothing();

    await this.db
      .insert(dailyChallenges)
      .values({
        gameId,
        dateUtc,
        seed,
        title,
        metadataJson: metadata,
      })
      .onConflictDoNothing();

    return {
      gameId,
      dateUtc,
      resetsAtUtc: getNextUtcMidnightIso(dateUtc),
      seed,
      title,
      metadata,
    };
  }

  async getLeaderboard(
    gameId: string,
    limit: number = 20,
  ): Promise<LeaderboardEntry[]> {
    const clampedLimit = clampInt(limit, 1, 100);
    const rows = await this.db
      .select({
        userId: leaderboardRatings.userId,
        rating: leaderboardRatings.rating,
        peakRating: leaderboardRatings.peakRating,
        matchesPlayed: leaderboardRatings.matchesPlayed,
        username: users.username,
        avatar: users.avatar,
      })
      .from(leaderboardRatings)
      .innerJoin(users, eq(leaderboardRatings.userId, users.id))
      .where(eq(leaderboardRatings.gameId, gameId))
      .orderBy(desc(leaderboardRatings.rating))
      .limit(clampedLimit);

    return rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.userId,
      username: row.username,
      avatar: row.avatar,
      rating: row.rating,
      peakRating: row.peakRating,
      matchesPlayed: row.matchesPlayed,
    }));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private mapRowToProfile(
    user: typeof users.$inferSelect,
    prog: typeof userProgression.$inferSelect | null,
  ): GuestProfile {
    return {
      id: user.id,
      accountType: user.accountType === 'registered' ? 'registered' : 'guest',
      guestCode: user.guestCode,
      username: user.username,
      avatar: user.avatar,
      xp: prog?.xp ?? 0,
      level: prog?.level ?? 1,
      totalWins: prog?.totalWins ?? 0,
      totalLosses: prog?.totalLosses ?? 0,
      totalDraws: prog?.totalDraws ?? 0,
      currentStreak: prog?.currentStreak ?? 0,
      bestStreak: prog?.bestStreak ?? 0,
      dailyStreak: prog?.dailyStreak ?? 0,
      bestDailyStreak: prog?.bestDailyStreak ?? 0,
      createdAt: user.createdAt.toISOString(),
      updatedAt: (prog?.updatedAt ?? user.updatedAt).toISOString(),
    };
  }
}

export function createArcadeRepository(databaseUrl?: string): ArcadeRepository {
  if (databaseUrl) {
    return new PostgresArcadeRepository(databaseUrl);
  }
  return new InMemoryArcadeRepository();
}
