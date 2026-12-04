export const STORAGE_V2_KEY = 'dropfour_v2_store';

export const LEGACY_KEYS = Object.freeze({
  PROFILE: 'dropfour_v1_profile',
  STATS: 'dropfour_v1_stats',
  PROGRESSION: 'dropfour_v1_progression',
  MATCH_HISTORY: 'dropfour_v1_match_history',
  DAILY_HISTORY: 'dropfour_v1_daily_history',
  FRIENDS: 'dropfour_v1_friends',
  LEADERBOARD: 'dropfour_v1_leaderboard',
  SETTINGS: 'dropfour_v1_settings',
  ANALYTICS: 'dropfour_v1_analytics',
  ARCADE_STATS: 'dropfour_v1_arcade_stats',
  ARCADE_DAILY: 'dropfour_v1_arcade_daily',
  RECENT_GAMES: 'dropfour_v1_recent_games',
  WORD_HUNT_DAILY: 'wh-daily-history-v1',
  MEMORY_MATCH_BEST: 'mm_best_records_v1',
  MEMORY_MATCH_DAILY: 'mm_daily_v1',
  MEMORY_MATCH_MUTED: 'mm_muted_v1',
  REFLEX_RUSH_STATE: 'reflex_rush_v1_state',
  THEME_MODE: 'bg_theme_mode_v1',
  GAME_CHAT: 'dropfour_game_chat_v1',
} as const);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LegacyGameData {
  wordHuntDaily: unknown;
  memoryMatchBest: unknown;
  memoryMatchDaily: unknown;
  memoryMatchMuted: boolean | null;
  reflexRushState: unknown;
}

export interface V2Store {
  version: 2;
  migratedAt: string;
  updatedAt: string;
  profile: Record<string, unknown>;
  stats: Record<string, unknown>;
  progression: Record<string, unknown>;
  matchHistory: unknown[];
  dailyHistory: Record<string, unknown>;
  friends: unknown[];
  leaderboard: unknown[];
  settings: Record<string, unknown>;
  analytics: unknown[];
  arcadeStats: Record<string, unknown>;
  arcadeDaily: Record<string, unknown>;
  recentGames: string[];
  chat: Record<string, unknown[]>;
  legacyGames: LegacyGameData;
  extraLegacy: Record<string, unknown>;
}

const memoryFallback = new Map<string, string>();

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const probe = '__arcade_v2_probe__';
      globalThis.localStorage.setItem(probe, '1');
      globalThis.localStorage.removeItem(probe);
      return globalThis.localStorage;
    }
  } catch {
    // Fall back to in-memory map
  }
  return null;
}

function readRaw(key: string, storage?: StorageLike): string | null {
  const target = resolveStorage(storage);
  if (target) {
    try {
      const val = target.getItem(key);
      if (val !== null) return val;
    } catch {
      // Fall back to in-memory map
    }
  }
  return memoryFallback.has(key) ? (memoryFallback.get(key) ?? null) : null;
}

function writeRaw(key: string, value: string, storage?: StorageLike): boolean {
  memoryFallback.set(key, value);
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

function removeRaw(key: string, storage?: StorageLike): void {
  memoryFallback.delete(key);
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

function parseJSONSafe<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function parseBoolFlag(raw: string | null): boolean | null {
  if (raw === null) return null;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'boolean' ? parsed : null;
  } catch {
    return null;
  }
}

export function createEmptyV2Store(now = new Date().toISOString()): V2Store {
  return {
    version: 2,
    migratedAt: now,
    updatedAt: now,
    profile: { name: 'Player', avatar: '🔴' },
    stats: {},
    progression: { xp: 0, level: 1, unlockedAchievements: {} },
    matchHistory: [],
    dailyHistory: {},
    friends: [],
    leaderboard: [],
    settings: {
      soundEnabled: true,
      hapticsEnabled: true,
      reducedMotion: false,
      theme: 'dark',
      defaultDifficulty: 'medium',
    },
    analytics: [],
    arcadeStats: {},
    arcadeDaily: {},
    recentGames: [],
    chat: {},
    legacyGames: {
      wordHuntDaily: null,
      memoryMatchBest: null,
      memoryMatchDaily: null,
      memoryMatchMuted: null,
      reflexRushState: null,
    },
    extraLegacy: {},
  };
}

function isValidV2Store(value: unknown): value is V2Store {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<V2Store>;
  return candidate.version === 2 && typeof candidate.migratedAt === 'string';
}

/**
 * Migrates all legacy v1 localStorage keys into the unified v2 store without losing data.
 * If v2 store already exists, returns it as-is.
 */
export function migrateLegacyStorageToV2(storage?: StorageLike): V2Store {
  const existingRaw = readRaw(STORAGE_V2_KEY, storage);
  const existing = parseJSONSafe<unknown>(existingRaw, null);
  if (isValidV2Store(existing)) {
    return existing;
  }

  const now = new Date().toISOString();
  const store = createEmptyV2Store(now);

  const profile = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.PROFILE, storage),
    null
  );
  if (profile && typeof profile === 'object') {
    store.profile = { ...store.profile, ...profile };
  }

  const stats = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.STATS, storage),
    null
  );
  if (stats && typeof stats === 'object') {
    store.stats = stats;
  }

  const progression = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.PROGRESSION, storage),
    null
  );
  if (progression && typeof progression === 'object') {
    store.progression = { ...store.progression, ...progression };
  }

  const matchHistory = parseJSONSafe<unknown[] | null>(
    readRaw(LEGACY_KEYS.MATCH_HISTORY, storage),
    null
  );
  if (Array.isArray(matchHistory)) {
    store.matchHistory = matchHistory;
  }

  const dailyHistory = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.DAILY_HISTORY, storage),
    null
  );
  if (dailyHistory && typeof dailyHistory === 'object') {
    store.dailyHistory = dailyHistory;
  }

  const friends = parseJSONSafe<unknown[] | null>(
    readRaw(LEGACY_KEYS.FRIENDS, storage),
    null
  );
  if (Array.isArray(friends)) {
    store.friends = friends;
  }

  const leaderboard = parseJSONSafe<unknown[] | null>(
    readRaw(LEGACY_KEYS.LEADERBOARD, storage),
    null
  );
  if (Array.isArray(leaderboard)) {
    store.leaderboard = leaderboard;
  }

  const settings = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.SETTINGS, storage),
    null
  );
  if (settings && typeof settings === 'object') {
    store.settings = { ...store.settings, ...settings };
  }

  const themeModeRaw = readRaw(LEGACY_KEYS.THEME_MODE, storage);
  if (themeModeRaw === 'light' || themeModeRaw === 'dark') {
    store.settings.theme = themeModeRaw;
  } else if (themeModeRaw !== null) {
    const parsedTheme = parseJSONSafe<unknown>(themeModeRaw, null);
    if (parsedTheme === 'light' || parsedTheme === 'dark') {
      store.settings.theme = parsedTheme;
    } else {
      store.extraLegacy[LEGACY_KEYS.THEME_MODE] = themeModeRaw;
    }
  }

  const memoryMuted = parseBoolFlag(readRaw(LEGACY_KEYS.MEMORY_MATCH_MUTED, storage));
  if (memoryMuted !== null) {
    store.legacyGames.memoryMatchMuted = memoryMuted;
    if (settings === null) {
      store.settings.soundEnabled = !memoryMuted;
    }
  }

  const analytics = parseJSONSafe<unknown[] | null>(
    readRaw(LEGACY_KEYS.ANALYTICS, storage),
    null
  );
  if (Array.isArray(analytics)) {
    store.analytics = analytics;
  }

  const arcadeStats = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.ARCADE_STATS, storage),
    null
  );
  if (arcadeStats && typeof arcadeStats === 'object') {
    store.arcadeStats = arcadeStats;
  }

  const arcadeDaily = parseJSONSafe<Record<string, unknown> | null>(
    readRaw(LEGACY_KEYS.ARCADE_DAILY, storage),
    null
  );
  if (arcadeDaily && typeof arcadeDaily === 'object') {
    store.arcadeDaily = arcadeDaily;
  }

  const recentGames = parseJSONSafe<string[] | null>(
    readRaw(LEGACY_KEYS.RECENT_GAMES, storage),
    null
  );
  if (Array.isArray(recentGames)) {
    store.recentGames = recentGames;
  }

  const chat = parseJSONSafe<Record<string, unknown[]> | null>(
    readRaw(LEGACY_KEYS.GAME_CHAT, storage),
    null
  );
  if (chat && typeof chat === 'object') {
    store.chat = chat;
  }

  store.legacyGames.wordHuntDaily = parseJSONSafe<unknown>(
    readRaw(LEGACY_KEYS.WORD_HUNT_DAILY, storage),
    null
  );
  store.legacyGames.memoryMatchBest = parseJSONSafe<unknown>(
    readRaw(LEGACY_KEYS.MEMORY_MATCH_BEST, storage),
    null
  );
  store.legacyGames.memoryMatchDaily = parseJSONSafe<unknown>(
    readRaw(LEGACY_KEYS.MEMORY_MATCH_DAILY, storage),
    null
  );
  store.legacyGames.reflexRushState = parseJSONSafe<unknown>(
    readRaw(LEGACY_KEYS.REFLEX_RUSH_STATE, storage),
    null
  );

  writeV2Store(store, storage);
  return store;
}

/**
 * Reads the unified v2 store, running legacy migration automatically if needed.
 */
export function readV2Store(storage?: StorageLike): V2Store {
  return migrateLegacyStorageToV2(storage);
}

/**
 * Writes the unified v2 store.
 */
export function writeV2Store(store: V2Store, storage?: StorageLike): boolean {
  const payload: V2Store = {
    ...store,
    version: 2,
    updatedAt: new Date().toISOString(),
  };
  try {
    return writeRaw(STORAGE_V2_KEY, JSON.stringify(payload), storage);
  } catch {
    return false;
  }
}

/**
 * Exports all v2 store data as a formatted JSON string.
 */
export function exportAllData(storage?: StorageLike): string {
  const store = readV2Store(storage);
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      store,
    },
    null,
    2
  );
}

/**
 * Deletes the v2 store and all legacy keys from storage.
 */
export function deleteAllData(storage?: StorageLike): void {
  removeRaw(STORAGE_V2_KEY, storage);
  for (const key of Object.values(LEGACY_KEYS)) {
    removeRaw(key, storage);
  }
}
