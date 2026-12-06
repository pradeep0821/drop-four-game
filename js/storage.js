/**
 * Safe localStorage wrapper and persistent data store for Drop Four.
 * Falls back to an in-memory Map when localStorage is unavailable or throws.
 */

const PREFIX = 'dropfour_v1_';

const KEYS = Object.freeze({
  PROFILE: `${PREFIX}profile`,
  STATS: `${PREFIX}stats`,
  PROGRESSION: `${PREFIX}progression`,
  MATCH_HISTORY: `${PREFIX}match_history`,
  DAILY_HISTORY: `${PREFIX}daily_history`,
  FRIENDS: `${PREFIX}friends`,
  LEADERBOARD: `${PREFIX}leaderboard`,
  SETTINGS: `${PREFIX}settings`,
  ANALYTICS: `${PREFIX}analytics`,
  ARCADE_STATS: `${PREFIX}arcade_stats`,
  ARCADE_DAILY: `${PREFIX}arcade_daily`,
  RECENT_GAMES: `${PREFIX}recent_games`
});

export const AVATARS = Object.freeze([
  '🔴', '🔵', '🟢', '🟡', '🦊', '🐼', '🦁', '🐙', '🚀', '⚡', '👑', '🎯'
]);

const MAX_MATCH_HISTORY = 50;
const MAX_ANALYTICS_EVENTS = 200;
const PII_KEYS = new Set(['email', 'phone', 'ip', 'address', 'password', 'token', 'userAgent']);

const memoryStore = new Map();

function hasLocalStorage() {
  try {
    if (typeof globalThis.localStorage === 'undefined') return false;
    const probe = `${PREFIX}__probe__`;
    globalThis.localStorage.setItem(probe, '1');
    globalThis.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function readRaw(key) {
  if (hasLocalStorage()) {
    try {
      const val = globalThis.localStorage.getItem(key);
      if (val !== null) return val;
    } catch {
      // Fallback to memoryStore
    }
  }
  return memoryStore.has(key) ? memoryStore.get(key) : null;
}

function writeRaw(key, value) {
  memoryStore.set(key, value);
  if (hasLocalStorage()) {
    try {
      globalThis.localStorage.setItem(key, value);
    } catch {
      // QuotaExceededError or SecurityError: keep in memoryStore
    }
  }
}

function removeRaw(key) {
  memoryStore.delete(key);
  if (hasLocalStorage()) {
    try {
      globalThis.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

function readJSON(key, fallback) {
  const raw = readRaw(key);
  if (raw === null) return typeof fallback === 'function' ? fallback() : structuredCloneSafe(fallback);
  try {
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined
      ? (typeof fallback === 'function' ? fallback() : structuredCloneSafe(fallback))
      : parsed;
  } catch {
    return typeof fallback === 'function' ? fallback() : structuredCloneSafe(fallback);
  }
}

function writeJSON(key, data) {
  try {
    writeRaw(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function structuredCloneSafe(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(structuredCloneSafe);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = structuredCloneSafe(v);
  }
  return out;
}

function generateGuestCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function toNonNegInt(value, fallback = 0) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function defaultStats() {
  return {
    totalGames: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    modeCounts: { local: 0, ai: 0, online: 0, daily: 0 },
    dailyCompleted: 0,
    dailyStreak: 0,
    bestDailyStreak: 0,
    lastDailyDate: null
  };
}

function defaultProgression() {
  return {
    xp: 0,
    level: 1,
    unlockedAchievements: {}
  };
}

function defaultSettings() {
  return {
    themeHue: 265,
    turnTimerSec: 30,
    reducedMotion: false,
    analyticsConsent: false
  };
}

/**
 * Returns the player's local profile, creating a guest profile on first visit.
 * @returns {{ id: string, name: string, avatar: string, createdAt: string }}
 */
export function getProfile() {
  const existing = readJSON(KEYS.PROFILE, null);
  if (existing && typeof existing === 'object' && typeof existing.id === 'string' && existing.id.trim()) {
    return {
      id: existing.id.trim(),
      name: typeof existing.name === 'string' && existing.name.trim() ? existing.name.trim().slice(0, 24) : 'Player',
      avatar: AVATARS.includes(existing.avatar) ? existing.avatar : AVATARS[0],
      createdAt: typeof existing.createdAt === 'string' ? existing.createdAt : new Date().toISOString()
    };
  }

  const code = generateGuestCode();
  const created = {
    id: `DF-${code}`,
    name: `Player ${code}`,
    avatar: AVATARS[0],
    createdAt: new Date().toISOString()
  };
  writeJSON(KEYS.PROFILE, created);
  return created;
}

/**
 * Saves and normalizes the player's profile.
 * @param {Partial<{ id: string, name: string, avatar: string, createdAt: string }>} profile
 */
export function saveProfile(profile) {
  const current = getProfile();
  const nextName = typeof profile?.name === 'string' ? profile.name.trim().slice(0, 24) : '';
  const nextAvatar = AVATARS.includes(profile?.avatar) ? profile.avatar : current.avatar;
  const updated = {
    id: typeof profile?.id === 'string' && profile.id.trim() ? profile.id.trim().slice(0, 32) : current.id,
    name: nextName || current.name,
    avatar: nextAvatar,
    createdAt: typeof profile?.createdAt === 'string' ? profile.createdAt : current.createdAt
  };
  writeJSON(KEYS.PROFILE, updated);
  return updated;
}

/**
 * Returns normalized player statistics.
 */
export function getStats() {
  const raw = readJSON(KEYS.STATS, defaultStats);
  const base = defaultStats();
  const mc = raw?.modeCounts && typeof raw.modeCounts === 'object' ? raw.modeCounts : {};
  return {
    totalGames: toNonNegInt(raw?.totalGames, base.totalGames),
    wins: toNonNegInt(raw?.wins, base.wins),
    losses: toNonNegInt(raw?.losses, base.losses),
    draws: toNonNegInt(raw?.draws, base.draws),
    currentWinStreak: toNonNegInt(raw?.currentWinStreak, base.currentWinStreak),
    bestWinStreak: toNonNegInt(raw?.bestWinStreak, base.bestWinStreak),
    modeCounts: {
      local: toNonNegInt(mc.local, 0),
      ai: toNonNegInt(mc.ai, 0),
      online: toNonNegInt(mc.online, 0),
      daily: toNonNegInt(mc.daily, 0)
    },
    dailyCompleted: toNonNegInt(raw?.dailyCompleted, base.dailyCompleted),
    dailyStreak: toNonNegInt(raw?.dailyStreak, base.dailyStreak),
    bestDailyStreak: toNonNegInt(raw?.bestDailyStreak, base.bestDailyStreak),
    lastDailyDate: typeof raw?.lastDailyDate === 'string' ? raw.lastDailyDate : null
  };
}

/**
 * Persists player statistics.
 * @param {ReturnType<typeof defaultStats>} stats
 */
export function saveStats(stats) {
  const base = getStats();
  const mc = stats?.modeCounts && typeof stats.modeCounts === 'object' ? stats.modeCounts : {};
  const normalized = {
    totalGames: toNonNegInt(stats?.totalGames, base.totalGames),
    wins: toNonNegInt(stats?.wins, base.wins),
    losses: toNonNegInt(stats?.losses, base.losses),
    draws: toNonNegInt(stats?.draws, base.draws),
    currentWinStreak: toNonNegInt(stats?.currentWinStreak, base.currentWinStreak),
    bestWinStreak: toNonNegInt(stats?.bestWinStreak, base.bestWinStreak),
    modeCounts: {
      local: toNonNegInt(mc.local, base.modeCounts.local),
      ai: toNonNegInt(mc.ai, base.modeCounts.ai),
      online: toNonNegInt(mc.online, base.modeCounts.online),
      daily: toNonNegInt(mc.daily, base.modeCounts.daily)
    },
    dailyCompleted: toNonNegInt(stats?.dailyCompleted, base.dailyCompleted),
    dailyStreak: toNonNegInt(stats?.dailyStreak, base.dailyStreak),
    bestDailyStreak: toNonNegInt(stats?.bestDailyStreak, base.bestDailyStreak),
    lastDailyDate: stats?.lastDailyDate === null || typeof stats?.lastDailyDate === 'string'
      ? stats.lastDailyDate
      : base.lastDailyDate
  };
  writeJSON(KEYS.STATS, normalized);
  return normalized;
}

/**
 * Returns XP, level, and unlocked achievements map.
 */
export function getProgression() {
  const raw = readJSON(KEYS.PROGRESSION, defaultProgression);
  const unlocked = raw?.unlockedAchievements && typeof raw.unlockedAchievements === 'object' && !Array.isArray(raw.unlockedAchievements)
    ? raw.unlockedAchievements
    : {};
  return {
    xp: toNonNegInt(raw?.xp, 0),
    level: Math.max(1, toNonNegInt(raw?.level, 1)),
    unlockedAchievements: { ...unlocked }
  };
}

/**
 * Persists progression state.
 * @param {{ xp: number, level: number, unlockedAchievements: Record<string, string> }} prog
 */
export function saveProgression(prog) {
  const current = getProgression();
  const unlocked = prog?.unlockedAchievements && typeof prog.unlockedAchievements === 'object' && !Array.isArray(prog.unlockedAchievements)
    ? { ...prog.unlockedAchievements }
    : current.unlockedAchievements;
  const normalized = {
    xp: toNonNegInt(prog?.xp, current.xp),
    level: Math.max(1, toNonNegInt(prog?.level, current.level)),
    unlockedAchievements: unlocked
  };
  writeJSON(KEYS.PROGRESSION, normalized);
  return normalized;
}

/**
 * Returns up to the last 50 recorded matches (newest first).
 */
export function getMatchHistory() {
  const list = readJSON(KEYS.MATCH_HISTORY, []);
  return Array.isArray(list) ? list.slice(0, MAX_MATCH_HISTORY) : [];
}

/**
 * Prepends a match entry and caps history at 50 entries.
 * @param {object} entry
 */
export function addMatchHistory(entry) {
  if (!entry || typeof entry !== 'object') return getMatchHistory();
  const list = getMatchHistory();
  const normalized = {
    id: typeof entry.id === 'string' && entry.id ? entry.id : `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    mode: typeof entry.mode === 'string' ? entry.mode : 'local',
    result: typeof entry.result === 'string' ? entry.result : 'draw',
    players: Array.isArray(entry.players) ? entry.players.slice(0, 4) : [],
    moves: toNonNegInt(entry.moves, 0),
    durationSec: toNonNegInt(entry.durationSec, 0),
    xpEarned: toNonNegInt(entry.xpEarned, 0),
    date: typeof entry.date === 'string' ? entry.date : new Date().toISOString()
  };
  const next = [normalized, ...list].slice(0, MAX_MATCH_HISTORY);
  writeJSON(KEYS.MATCH_HISTORY, next);
  return next;
}

/**
 * Returns map of Daily Drop completions keyed by UTC date string (YYYY-MM-DD).
 */
export function getDailyHistory() {
  const raw = readJSON(KEYS.DAILY_HISTORY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

/**
 * Saves a Daily Drop completion entry for a given UTC date string.
 * @param {string} dateStr
 * @param {object} data
 */
export function saveDailyCompletion(dateStr, data) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Invalid dateStr format; expected YYYY-MM-DD');
  }
  const history = getDailyHistory();
  history[dateStr] = {
    solved: Boolean(data?.solved ?? true),
    movesUsed: toNonNegInt(data?.movesUsed, 0),
    attempts: Math.max(1, toNonNegInt(data?.attempts, 1)),
    timeSec: toNonNegInt(data?.timeSec, 0),
    dateStr
  };
  writeJSON(KEYS.DAILY_HISTORY, history);
  return history;
}

/**
 * Returns saved local friends list.
 */
export function getFriends() {
  const raw = readJSON(KEYS.FRIENDS, []);
  return Array.isArray(raw) ? raw : [];
}

/**
 * Adds or updates a friend entry by id.
 * @param {{ id: string, name: string, avatar?: string, xp?: number, wins?: number }} friend
 */
export function addFriend(friend) {
  if (!friend || typeof friend !== 'object') {
    throw new Error('Friend must be an object');
  }
  const rawName = typeof friend.name === 'string' ? friend.name.trim().slice(0, 24) : '';
  const rawId = typeof friend.id === 'string' ? friend.id.trim().slice(0, 32) : '';
  if (!rawId && !rawName) {
    throw new Error('Friend must have a non-empty id or name');
  }
  const derivedSlug = rawName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  const id = rawId || `friend_${derivedSlug || 'player'}`;
  const name = rawName || id;
  const avatar = AVATARS.includes(friend.avatar) ? friend.avatar : AVATARS[1];

  const friends = getFriends();
  const idx = friends.findIndex(f => f && f.id === id);
  const entry = {
    id,
    name,
    avatar,
    xp: toNonNegInt(friend.xp, 0),
    wins: toNonNegInt(friend.wins, 0),
    addedAt: idx >= 0 && friends[idx].addedAt ? friends[idx].addedAt : new Date().toISOString()
  };

  if (idx >= 0) friends[idx] = entry;
  else friends.push(entry);

  writeJSON(KEYS.FRIENDS, friends);
  return friends;
}

/**
 * Removes a friend by id.
 * @param {string} id
 */
export function removeFriend(id) {
  if (typeof id !== 'string') return getFriends();
  const next = getFriends().filter(f => f && f.id !== id.trim());
  writeJSON(KEYS.FRIENDS, next);
  return next;
}

/**
 * Computes, stores, and returns the local + friends leaderboard sorted by XP then wins.
 */
export function getLocalLeaderboard() {
  const profile = getProfile();
  const stats = getStats();
  const prog = getProgression();
  const friends = getFriends();

  const entries = [
    {
      id: profile.id,
      name: profile.name,
      avatar: profile.avatar,
      xp: prog.xp,
      level: prog.level,
      wins: stats.wins,
      isSelf: true,
      isMe: true
    },
    ...friends.map(f => ({
      id: f.id,
      name: f.name || f.id,
      avatar: AVATARS.includes(f.avatar) ? f.avatar : AVATARS[1],
      xp: toNonNegInt(f.xp, 0),
      level: Math.max(1, toNonNegInt(f.level, 1)),
      wins: toNonNegInt(f.wins, 0),
      isSelf: false,
      isMe: false
    }))
  ];

  entries.sort((a, b) => (b.xp - a.xp) || (b.wins - a.wins) || a.name.localeCompare(b.name));
  writeJSON(KEYS.LEADERBOARD, entries);
  return entries;
}

/**
 * Returns user settings with safe defaults.
 */
export function getSettings() {
  const raw = readJSON(KEYS.SETTINGS, defaultSettings);
  const base = defaultSettings();
  return {
    themeHue: Number.isFinite(raw?.themeHue) ? Math.max(0, Math.min(360, Math.round(raw.themeHue))) : base.themeHue,
    turnTimerSec: toNonNegInt(raw?.turnTimerSec, base.turnTimerSec),
    reducedMotion: typeof raw?.reducedMotion === 'boolean' ? raw.reducedMotion : base.reducedMotion,
    analyticsConsent: typeof raw?.analyticsConsent === 'boolean' ? raw.analyticsConsent : base.analyticsConsent
  };
}

/**
 * Persists user settings.
 * @param {Partial<ReturnType<typeof defaultSettings>>} settings
 */
export function saveSettings(settings) {
  const current = getSettings();
  const merged = {
    themeHue: Number.isFinite(settings?.themeHue)
      ? Math.max(0, Math.min(360, Math.round(settings.themeHue)))
      : current.themeHue,
    turnTimerSec: settings?.turnTimerSec !== undefined
      ? toNonNegInt(settings.turnTimerSec, current.turnTimerSec)
      : current.turnTimerSec,
    reducedMotion: typeof settings?.reducedMotion === 'boolean'
      ? settings.reducedMotion
      : current.reducedMotion,
    analyticsConsent: typeof settings?.analyticsConsent === 'boolean'
      ? settings.analyticsConsent
      : current.analyticsConsent
  };
  writeJSON(KEYS.SETTINGS, merged);
  return merged;
}

function sanitizeAnalyticsPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(payload)) {
    if (PII_KEYS.has(key)) continue;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      clean[key] = typeof val === 'string' ? val.slice(0, 64) : val;
    }
  }
  return clean;
}

/**
 * Logs a privacy-conscious local analytics event if analyticsConsent === true.
 * Capped at 200 events with no PII.
 * @param {string} eventName
 * @param {Record<string, unknown>} [payload]
 */
export function logAnalytics(eventName, payload = {}) {
  if (typeof eventName !== 'string' || !eventName.trim()) return false;
  const settings = getSettings();
  if (settings.analyticsConsent !== true) return false;

  const events = readJSON(KEYS.ANALYTICS, []);
  const list = Array.isArray(events) ? events : [];
  list.push({
    event: eventName.trim().slice(0, 48),
    payload: sanitizeAnalyticsPayload(payload),
    ts: new Date().toISOString()
  });

  const capped = list.length > MAX_ANALYTICS_EVENTS
    ? list.slice(list.length - MAX_ANALYTICS_EVENTS)
    : list;

  writeJSON(KEYS.ANALYTICS, capped);
  return true;
}

/**
 * Returns game-specific arcade stats for a given gameId, handling missing fields gracefully.
 * @param {string} gameId
 */
export function getArcadeStats(gameId) {
  const all = readJSON(KEYS.ARCADE_STATS, () => ({}));
  const entry = all && typeof all === 'object' && all[gameId] && typeof all[gameId] === 'object' ? all[gameId] : {};
  return {
    gamesPlayed: toNonNegInt(entry.gamesPlayed, 0),
    wins: toNonNegInt(entry.wins, 0),
    losses: toNonNegInt(entry.losses, 0),
    draws: toNonNegInt(entry.draws, 0),
    bestScore: toNonNegInt(entry.bestScore, 0),
    bestTimeSec: Number.isFinite(entry.bestTimeSec) && entry.bestTimeSec > 0 ? entry.bestTimeSec : null,
    bestMs: Number.isFinite(entry.bestMs) && entry.bestMs > 0 ? entry.bestMs : null,
    avgMs: Number.isFinite(entry.avgMs) && entry.avgMs > 0 ? entry.avgMs : null,
    wordsFound: toNonNegInt(entry.wordsFound, 0),
    matchesFound: toNonNegInt(entry.matchesFound, 0),
    dailyCompleted: toNonNegInt(entry.dailyCompleted, 0),
    dailyStreak: toNonNegInt(entry.dailyStreak, 0),
    bestDailyStreak: toNonNegInt(entry.bestDailyStreak, 0),
    lastDailyDate: typeof entry.lastDailyDate === 'string' ? entry.lastDailyDate : null,
    aiBestDifficulty: typeof entry.aiBestDifficulty === 'string' ? entry.aiBestDifficulty : null,
  };
}

/**
 * Merges and persists game-specific arcade stats.
 * @param {string} gameId
 * @param {object} patch
 */
export function saveArcadeStats(gameId, patch) {
  const all = readJSON(KEYS.ARCADE_STATS, () => ({}));
  const current = getArcadeStats(gameId);
  const next = { ...current, ...patch };
  all[gameId] = next;
  writeJSON(KEYS.ARCADE_STATS, all);
  return next;
}

/**
 * Returns UTC daily completion map for an arcade game.
 * @param {string} gameId
 */
export function getArcadeDailyHistory(gameId) {
  const all = readJSON(KEYS.ARCADE_DAILY, () => ({}));
  const map = all && typeof all === 'object' && all[gameId] && typeof all[gameId] === 'object' ? all[gameId] : {};
  return { ...map };
}

/**
 * Saves a UTC daily completion entry for an arcade game.
 */
export function saveArcadeDailyCompletion(gameId, dateStr, payload) {
  const all = readJSON(KEYS.ARCADE_DAILY, () => ({}));
  if (!all[gameId] || typeof all[gameId] !== 'object') all[gameId] = {};
  all[gameId][dateStr] = { ...payload, dateStr, completedAt: new Date().toISOString() };
  writeJSON(KEYS.ARCADE_DAILY, all);
  return all[gameId][dateStr];
}

/**
 * Returns recently played game IDs (most recent first).
 */
export function getRecentlyPlayed() {
  const list = readJSON(KEYS.RECENT_GAMES, () => []);
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
}

/**
 * Records a game ID as recently played.
 */
export function recordRecentlyPlayed(gameId) {
  if (!gameId || typeof gameId !== 'string') return [];
  const next = [gameId, ...getRecentlyPlayed().filter((id) => id !== gameId)].slice(0, 5);
  writeJSON(KEYS.RECENT_GAMES, next);
  return next;
}

/**
 * Exports all Drop Four & Arcade local data for backup/portability.
 */
export function exportAllData() {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: getProfile(),
    stats: getStats(),
    progression: getProgression(),
    matchHistory: getMatchHistory(),
    dailyHistory: getDailyHistory(),
    arcadeStats: readJSON(KEYS.ARCADE_STATS, () => ({})),
    arcadeDaily: readJSON(KEYS.ARCADE_DAILY, () => ({})),
    recentlyPlayed: getRecentlyPlayed(),
    friends: getFriends(),
    leaderboard: getLocalLeaderboard(),
    settings: getSettings(),
    analytics: readJSON(KEYS.ANALYTICS, [])
  };
}

/**
 * Permanently deletes all Drop Four data from localStorage and in-memory fallback.
 */
export function deleteAllData() {
  for (const key of Object.values(KEYS)) {
    removeRaw(key);
  }
}
