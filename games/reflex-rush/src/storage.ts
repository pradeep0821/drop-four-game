import { LEGACY_KEYS, readV2Store, writeV2Store, type StorageLike } from '@arcade/storage';

export interface ReflexRushState {
  bestSingleMs: number | null;
  bestAvgMs: number | null;
  bestScore: number;
  totalRuns: number;
  dailyStreak: number;
  bestDailyStreak: number;
  lastDailyDate: string | null;
  dailyHistory: Record<string, unknown>;
  history: unknown[];
}

export function createDefaultReflexState(): ReflexRushState {
  return {
    bestSingleMs: null,
    bestAvgMs: null,
    bestScore: 0,
    totalRuns: 0,
    dailyStreak: 0,
    bestDailyStreak: 0,
    lastDailyDate: null,
    dailyHistory: {},
    history: [],
  };
}

function normalizeReflexState(raw: unknown): ReflexRushState {
  const defaults = createDefaultReflexState();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  return {
    bestSingleMs: typeof obj.bestSingleMs === 'number' ? obj.bestSingleMs : null,
    bestAvgMs: typeof obj.bestAvgMs === 'number' ? obj.bestAvgMs : null,
    bestScore: typeof obj.bestScore === 'number' ? obj.bestScore : 0,
    totalRuns: typeof obj.totalRuns === 'number' ? obj.totalRuns : 0,
    dailyStreak: typeof obj.dailyStreak === 'number' ? obj.dailyStreak : 0,
    bestDailyStreak: typeof obj.bestDailyStreak === 'number' ? obj.bestDailyStreak : 0,
    lastDailyDate: typeof obj.lastDailyDate === 'string' ? obj.lastDailyDate : null,
    dailyHistory:
      obj.dailyHistory && typeof obj.dailyHistory === 'object' && !Array.isArray(obj.dailyHistory)
        ? (obj.dailyHistory as Record<string, unknown>)
        : {},
    history: Array.isArray(obj.history) ? obj.history : [],
  };
}

export function readReflexState(storage?: StorageLike): ReflexRushState {
  const v2 = readV2Store(storage);
  if (v2.legacyGames.reflexRushState && typeof v2.legacyGames.reflexRushState === 'object') {
    return normalizeReflexState(v2.legacyGames.reflexRushState);
  }
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      const raw = target.getItem(LEGACY_KEYS.REFLEX_RUSH_STATE);
      if (raw) {
        return normalizeReflexState(JSON.parse(raw));
      }
    } catch {
      // Return safe defaults on malformed legacy JSON
    }
  }
  return createDefaultReflexState();
}

export function writeReflexState(next: ReflexRushState, storage?: StorageLike): void {
  const normalized = normalizeReflexState(next);
  const v2 = readV2Store(storage);
  v2.legacyGames.reflexRushState = normalized;
  writeV2Store(v2, storage);

  // Maintain backward-compatible legacy key without deleting existing records
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      target.setItem(LEGACY_KEYS.REFLEX_RUSH_STATE, JSON.stringify(normalized));
    } catch {
      // Ignore quota errors
    }
  }
}
