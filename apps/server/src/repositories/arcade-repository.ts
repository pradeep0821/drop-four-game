import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  createDb,
  dailyChallenges,
  games,
  leaderboardRatings,
  matchParticipants,
  matches,
  sessions,
  userGameStats,
  userProgression,
  users,
  type ArcadeDatabase,
  type DbPoolOptions,
} from '@arcade/db';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { generateRecoveryToken, hashSecret } from '../security/session.js';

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

export interface SessionRecord {
  id: string;
  userId: string;
  keyVersion: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface CreateGuestResult {
  profile: GuestProfile;
  recoveryToken: string;
}

export interface SettleMatchParticipant {
  userId: string;
  seat: number;
  result: 'win' | 'loss' | 'draw';
  xpEarned: number;
}

export interface SettleMatchInput {
  matchId: string;
  gameId: string;
  mode: string;
  playerCount: number;
  winnerSeat: number | null;
  movesJson?: unknown[];
  durationMs: number;
  participants: SettleMatchParticipant[];
}

export interface ArcadeRepository {
  createOrGetGuestSession(input: CreateGuestSessionInput): Promise<GuestProfile>;
  createGuestWithRecovery(input: CreateGuestSessionInput): Promise<CreateGuestResult>;
  getProfileById(userId: string): Promise<GuestProfile | null>;
  createSessionRecord(input: {
    sessionId: string;
    userId: string;
    tokenHash: string;
    keyVersion: string;
    userAgent?: string;
    expiresAt: Date;
  }): Promise<SessionRecord>;
  findActiveSession(sessionId: string): Promise<SessionRecord | null>;
  renewSession(sessionId: string, nextExpiresAt: Date): Promise<void>;
  revokeSession(sessionId: string): Promise<void>;
  recoverGuestAccount(input: { guestCode: string; recoveryToken: string }): Promise<CreateGuestResult | null>;
  syncProgression(input: SyncProgressionInput): Promise<GuestProfile | null>;
  settleCompletedMatch(input: SettleMatchInput): Promise<{ settled: boolean }>;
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
  private readonly recoveryHashByUserId = new Map<string, string>();
  private readonly sessionsById = new Map<string, SessionRecord>();
  private readonly settledMatchIds = new Set<string>();
  private readonly leaderboardByGame = new Map<string, LeaderboardEntry[]>();

  async createOrGetGuestSession(input: CreateGuestSessionInput): Promise<GuestProfile> {
    const created = await this.createGuestWithRecovery(input);
    return created.profile;
  }

  async createGuestWithRecovery(input: CreateGuestSessionInput): Promise<CreateGuestResult> {
    const id = randomUUID();
    // Never allow hijacking an existing guestCode without recoveryToken
    let guestCode = input.guestCode ?? generateGuestCode();
    if (this.idByGuestCode.has(guestCode)) {
      guestCode = generateGuestCode();
    }
    const recoveryToken = generateRecoveryToken();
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
    this.recoveryHashByUserId.set(id, hashSecret(recoveryToken));
    return { profile, recoveryToken };
  }

  async getProfileById(userId: string): Promise<GuestProfile | null> {
    return this.profilesById.get(userId) ?? null;
  }

  async createSessionRecord(input: {
    sessionId: string;
    userId: string;
    tokenHash: string;
    keyVersion: string;
    userAgent?: string;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    const rec: SessionRecord = {
      id: input.sessionId,
      userId: input.userId,
      keyVersion: input.keyVersion,
      expiresAt: input.expiresAt,
      revokedAt: null,
    };
    this.sessionsById.set(rec.id, rec);
    return rec;
  }

  async findActiveSession(sessionId: string): Promise<SessionRecord | null> {
    const rec = this.sessionsById.get(sessionId);
    if (!rec || rec.revokedAt !== null || rec.expiresAt.getTime() <= Date.now()) {
      return null;
    }
    return rec;
  }

  async renewSession(sessionId: string, nextExpiresAt: Date): Promise<void> {
    const rec = this.sessionsById.get(sessionId);
    if (rec && rec.revokedAt === null) {
      rec.expiresAt = nextExpiresAt;
    }
  }

  async revokeSession(sessionId: string): Promise<void> {
    const rec = this.sessionsById.get(sessionId);
    if (rec) {
      rec.revokedAt = new Date();
    }
  }

  async recoverGuestAccount(input: {
    guestCode: string;
    recoveryToken: string;
  }): Promise<CreateGuestResult | null> {
    const userId = this.idByGuestCode.get(input.guestCode);
    if (!userId) return null;
    const expectedHash = this.recoveryHashByUserId.get(userId);
    const profile = this.profilesById.get(userId);
    if (!expectedHash || !profile) return null;

    const providedHash = hashSecret(input.recoveryToken);
    const a = Buffer.from(providedHash);
    const b = Buffer.from(expectedHash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }

    // Rotate recovery token on successful recovery
    const nextRecoveryToken = generateRecoveryToken();
    this.recoveryHashByUserId.set(userId, hashSecret(nextRecoveryToken));
    return { profile, recoveryToken: nextRecoveryToken };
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

  async settleCompletedMatch(input: SettleMatchInput): Promise<{ settled: boolean }> {
    if (this.settledMatchIds.has(input.matchId)) {
      return { settled: false };
    }
    this.settledMatchIds.add(input.matchId);

    for (const p of input.participants) {
      const existing = this.profilesById.get(p.userId);
      if (!existing) continue;
      const nextXp = existing.xp + Math.max(0, Math.trunc(p.xpEarned));
      const nextStreak = p.result === 'win' ? existing.currentStreak + 1 : 0;
      this.profilesById.set(p.userId, {
        ...existing,
        xp: nextXp,
        level: computeLevelFromXp(nextXp),
        totalWins: existing.totalWins + (p.result === 'win' ? 1 : 0),
        totalLosses: existing.totalLosses + (p.result === 'loss' ? 1 : 0),
        totalDraws: existing.totalDraws + (p.result === 'draw' ? 1 : 0),
        currentStreak: nextStreak,
        bestStreak: Math.max(existing.bestStreak, nextStreak),
        updatedAt: new Date().toISOString(),
      });
    }
    return { settled: true };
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

  constructor(databaseUrl: string, poolOptions: DbPoolOptions = {}) {
    const { db, pool } = createDb(databaseUrl, poolOptions);
    this.db = db;
    this.pool = pool;
  }

  async createOrGetGuestSession(input: CreateGuestSessionInput): Promise<GuestProfile> {
    const created = await this.createGuestWithRecovery(input);
    return created.profile;
  }

  async createGuestWithRecovery(input: CreateGuestSessionInput): Promise<CreateGuestResult> {
    let guestCode = input.guestCode ?? generateGuestCode();
    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.guestCode, guestCode))
      .limit(1);
    if (existing[0]) {
      guestCode = generateGuestCode();
    }

    const recoveryToken = generateRecoveryToken();
    const recoveryTokenHash = hashSecret(recoveryToken);
    const username = input.username?.trim() || `Player-${guestCode.slice(-4)}`;
    const avatar = input.avatar?.trim() || 'classic-red';

    const [createdUser] = await this.db
      .insert(users)
      .values({
        accountType: 'guest',
        guestCode,
        username,
        avatar,
        recoveryTokenHash,
      })
      .returning();

    const [createdProg] = await this.db
      .insert(userProgression)
      .values({
        userId: createdUser.id,
      })
      .returning();

    return {
      profile: this.mapRowToProfile(createdUser, createdProg),
      recoveryToken,
    };
  }

  async getProfileById(userId: string): Promise<GuestProfile | null> {
    const rows = await this.db
      .select({ user: users, progression: userProgression })
      .from(users)
      .leftJoin(userProgression, eq(users.id, userProgression.userId))
      .where(eq(users.id, userId))
      .limit(1);
    if (!rows[0]) return null;
    return this.mapRowToProfile(rows[0].user, rows[0].progression);
  }

  async createSessionRecord(input: {
    sessionId: string;
    userId: string;
    tokenHash: string;
    keyVersion: string;
    userAgent?: string;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    const [row] = await this.db
      .insert(sessions)
      .values({
        id: input.sessionId,
        userId: input.userId,
        tokenHash: input.tokenHash,
        keyVersion: input.keyVersion,
        userAgent: input.userAgent,
        expiresAt: input.expiresAt,
      })
      .returning();
    return {
      id: row.id,
      userId: row.userId,
      keyVersion: row.keyVersion,
      expiresAt: row.expiresAt,
      revokedAt: row.revokedAt,
    };
  }

  async findActiveSession(sessionId: string): Promise<SessionRecord | null> {
    const rows = await this.db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.id, sessionId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!rows[0]) return null;
    return {
      id: rows[0].id,
      userId: rows[0].userId,
      keyVersion: rows[0].keyVersion,
      expiresAt: rows[0].expiresAt,
      revokedAt: rows[0].revokedAt,
    };
  }

  async renewSession(sessionId: string, nextExpiresAt: Date): Promise<void> {
    await this.db
      .update(sessions)
      .set({ expiresAt: nextExpiresAt, lastSeenAt: new Date() })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.id, sessionId));
  }

  async recoverGuestAccount(input: {
    guestCode: string;
    recoveryToken: string;
  }): Promise<CreateGuestResult | null> {
    const rows = await this.db
      .select({ user: users, progression: userProgression })
      .from(users)
      .leftJoin(userProgression, eq(users.id, userProgression.userId))
      .where(eq(users.guestCode, input.guestCode))
      .limit(1);
    const match = rows[0];
    if (!match?.user.recoveryTokenHash) return null;

    const providedHash = hashSecret(input.recoveryToken);
    const a = Buffer.from(providedHash);
    const b = Buffer.from(match.user.recoveryTokenHash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }

    const nextRecoveryToken = generateRecoveryToken();
    await this.db
      .update(users)
      .set({ recoveryTokenHash: hashSecret(nextRecoveryToken), updatedAt: new Date() })
      .where(eq(users.id, match.user.id));

    return {
      profile: this.mapRowToProfile(match.user, match.progression),
      recoveryToken: nextRecoveryToken,
    };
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

  async settleCompletedMatch(input: SettleMatchInput): Promise<{ settled: boolean }> {
    return this.db.transaction(async (tx) => {
      await tx
        .insert(games)
        .values({ id: input.gameId, name: input.gameId })
        .onConflictDoNothing();

      const inserted = await tx
        .insert(matches)
        .values({
          id: input.matchId,
          gameId: input.gameId,
          mode: input.mode,
          status: 'completed',
          playerCount: input.playerCount,
          winnerSeat: input.winnerSeat,
          movesJson: input.movesJson ?? [],
          durationMs: Math.max(0, Math.trunc(input.durationMs)),
        })
        .onConflictDoNothing({ target: matches.id })
        .returning({ id: matches.id });

      if (inserted.length === 0) {
        return { settled: false };
      }

      if (input.participants.length > 0) {
        await tx.insert(matchParticipants).values(
          input.participants.map((p) => ({
            matchId: input.matchId,
            userId: p.userId,
            seat: p.seat,
            result: p.result,
            xpEarned: Math.max(0, Math.trunc(p.xpEarned)),
          })),
        );
      }

      const now = new Date();
      for (const p of input.participants) {
        const xpAdd = Math.max(0, Math.trunc(p.xpEarned));
        const winAdd = p.result === 'win' ? 1 : 0;
        const lossAdd = p.result === 'loss' ? 1 : 0;
        const drawAdd = p.result === 'draw' ? 1 : 0;

        await tx
          .insert(userProgression)
          .values({
            userId: p.userId,
            xp: xpAdd,
            level: computeLevelFromXp(xpAdd),
            totalWins: winAdd,
            totalLosses: lossAdd,
            totalDraws: drawAdd,
            currentStreak: winAdd,
            bestStreak: winAdd,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: userProgression.userId,
            set: {
              xp: sql`${userProgression.xp} + ${xpAdd}`,
              level: sql`GREATEST(1, FLOOR((${userProgression.xp} + ${xpAdd}) / 100) + 1)`,
              totalWins: sql`${userProgression.totalWins} + ${winAdd}`,
              totalLosses: sql`${userProgression.totalLosses} + ${lossAdd}`,
              totalDraws: sql`${userProgression.totalDraws} + ${drawAdd}`,
              currentStreak:
                winAdd > 0 ? sql`${userProgression.currentStreak} + 1` : 0,
              bestStreak:
                winAdd > 0
                  ? sql`GREATEST(${userProgression.bestStreak}, ${userProgression.currentStreak} + 1)`
                  : userProgression.bestStreak,
              updatedAt: now,
            },
          });

        await tx
          .insert(userGameStats)
          .values({
            userId: p.userId,
            gameId: input.gameId,
            gamesPlayed: 1,
            wins: winAdd,
            losses: lossAdd,
            draws: drawAdd,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [userGameStats.userId, userGameStats.gameId],
            set: {
              gamesPlayed: sql`${userGameStats.gamesPlayed} + 1`,
              wins: sql`${userGameStats.wins} + ${winAdd}`,
              losses: sql`${userGameStats.losses} + ${lossAdd}`,
              draws: sql`${userGameStats.draws} + ${drawAdd}`,
              updatedAt: now,
            },
          });
      }

      return { settled: true };
    });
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

export function createArcadeRepository(
  databaseUrl?: string,
  poolOptions: DbPoolOptions = {},
): ArcadeRepository {
  if (databaseUrl) {
    return new PostgresArcadeRepository(databaseUrl, poolOptions);
  }
  return new InMemoryArcadeRepository();
}
