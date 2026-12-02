/**
 * Pure, Node-compatible game logic for Reflex Rush.
 * Zero DOM dependencies so it can be unit-tested directly in Node.
 */

export const TOTAL_ROUNDS = 5;
export const MIN_VALID_MS = 60;
export const MAX_VALID_MS = 5000;
export const MIN_DELAY_MS = 1300;
export const MAX_DELAY_MS = 4200;

const EPOCH_UTC_MS = Date.UTC(2026, 0, 1);

/**
 * Returns 'YYYY-MM-DD' in UTC for the given Date.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function getUTCDateString(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * FNV-1a 32-bit string hash for deterministic PRNG seeding.
 * @param {string} str
 * @returns {number}
 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG.
 * @param {number} seed
 * @returns {() => number}
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes 1-based puzzle number since 2026-01-01 UTC.
 * @param {string} dateStr
 * @returns {number}
 */
export function getDailyPuzzleNumber(dateStr) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) return 1;
  return Math.max(1, Math.floor((ms - EPOCH_UTC_MS) / 86400000) + 1);
}

/**
 * Checks whether a measured reaction time (ms) is within realistic human bounds.
 * Rejects superhuman <60ms taps and stale >5000ms responses.
 * @param {number} ms
 * @returns {boolean}
 */
export function isValidReactionMs(ms) {
  return typeof ms === 'number' && Number.isFinite(ms) && ms >= MIN_VALID_MS && ms <= MAX_VALID_MS;
}

/**
 * Returns a rating label for an average reaction time in ms.
 * @param {number | null} avgMs
 * @returns {string}
 */
export function getRatingLabel(avgMs) {
  if (avgMs === null || !Number.isFinite(avgMs)) return 'Incomplete';
  if (avgMs < 180) return 'Lightning ⚡';
  if (avgMs < 220) return 'Pro Reflex 🔥';
  if (avgMs < 270) return 'Sharp 🎯';
  if (avgMs < 340) return 'Steady 👍';
  if (avgMs < 450) return 'Warming Up ☕';
  return 'Sleepy 🐢';
}

/**
 * Returns a deterministic UTC daily 5-round delay configuration.
 * Everyone playing on the same UTC date receives the exact same delay sequence.
 * @param {string} [dateStr]
 * @returns {{ dateStr: string, puzzleNumber: number, totalRounds: number, delays: number[] }}
 */
export function getDailyReflexConfig(dateStr = getUTCDateString()) {
  const normalizedDate = typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? dateStr
    : getUTCDateString();

  const seed = hashString(`reflex-rush-daily:${normalizedDate}`);
  const rng = mulberry32(seed);
  const delays = [];

  for (let i = 0; i < TOTAL_ROUNDS; i++) {
    const span = MAX_DELAY_MS - MIN_DELAY_MS;
    const delay = Math.round(MIN_DELAY_MS + rng() * span);
    delays.push(delay);
  }

  return {
    dateStr: normalizedDate,
    puzzleNumber: getDailyPuzzleNumber(normalizedDate),
    totalRounds: TOTAL_ROUNDS,
    delays
  };
}

/**
 * Generates a randomized wait delay in ms for Practice or Duel rounds.
 * @param {() => number} [rng=Math.random]
 * @returns {number}
 */
export function getRandomRoundDelay(rng = Math.random) {
  return Math.round(MIN_DELAY_MS + rng() * (MAX_DELAY_MS - MIN_DELAY_MS));
}

/**
 * Computes summary statistics from an array of reaction rounds.
 * Accepts numbers (valid ms), or objects like `{ ms, falseStart, falseStarts }`,
 * and an optional `extraFalseStarts` count.
 *
 * @param {Array<number | { ms?: number, reactionMs?: number, falseStart?: boolean, falseStarts?: number }>} rounds
 * @param {number} [extraFalseStarts=0]
 * @returns {{ bestMs: number | null, avgMs: number | null, score: number, ratingLabel: string, falseStarts: number }}
 */
export function calculateStats(rounds = [], extraFalseStarts = 0) {
  const validTimes = [];
  let falseStarts = Number.isFinite(extraFalseStarts) && extraFalseStarts > 0
    ? Math.floor(extraFalseStarts)
    : 0;

  if (Array.isArray(rounds)) {
    for (const entry of rounds) {
      if (typeof entry === 'number') {
        if (isValidReactionMs(entry)) {
          validTimes.push(Math.round(entry));
        }
      } else if (entry && typeof entry === 'object') {
        if (entry.falseStart === true) {
          falseStarts += 1;
        }
        if (Number.isFinite(entry.falseStarts) && entry.falseStarts > 0) {
          falseStarts += Math.floor(entry.falseStarts);
        }
        const candidate = typeof entry.ms === 'number' ? entry.ms : entry.reactionMs;
        if (isValidReactionMs(candidate)) {
          validTimes.push(Math.round(candidate));
        }
      }
    }
  }

  if (validTimes.length === 0) {
    return {
      bestMs: null,
      avgMs: null,
      score: 0,
      ratingLabel: getRatingLabel(null),
      falseStarts
    };
  }

  let bestMs = validTimes[0];
  let sum = 0;
  for (const t of validTimes) {
    if (t < bestMs) bestMs = t;
    sum += t;
  }

  const avgMs = Math.round(sum / validTimes.length);
  const speedPoints = Math.max(0, 1000 - avgMs) * 1.25;
  const peakBonus = Math.max(0, 350 - bestMs) * 0.5;
  const penalty = falseStarts * 75;
  const score = Math.max(0, Math.round(speedPoints + peakBonus - penalty));

  return {
    bestMs,
    avgMs,
    score,
    ratingLabel: getRatingLabel(avgMs),
    falseStarts
  };
}

/**
 * Compares two players' 5-round stats for 2-Player Pass-and-Play Duel.
 * Lower average reaction time wins; ties break by bestMs, then fewer falseStarts.
 * @param {{ avgMs: number | null, bestMs: number | null, falseStarts: number }} p1
 * @param {{ avgMs: number | null, bestMs: number | null, falseStarts: number }} p2
 * @returns {{ winner: 0 | 1 | 2, reason: string }}
 */
export function compareDuelPlayers(p1, p2) {
  if (!p1 || !p2) return { winner: 0, reason: 'Incomplete match' };
  if (p1.avgMs === null && p2.avgMs === null) return { winner: 0, reason: 'No valid rounds' };
  if (p1.avgMs === null) return { winner: 2, reason: 'Player 2 completed all rounds' };
  if (p2.avgMs === null) return { winner: 1, reason: 'Player 1 completed all rounds' };

  if (p1.avgMs !== p2.avgMs) {
    const winner = p1.avgMs < p2.avgMs ? 1 : 2;
    const diff = Math.abs(p1.avgMs - p2.avgMs);
    return { winner, reason: `Faster average by ${diff} ms` };
  }

  if (p1.bestMs !== null && p2.bestMs !== null && p1.bestMs !== p2.bestMs) {
    const winner = p1.bestMs < p2.bestMs ? 1 : 2;
    return { winner, reason: 'Faster single-round best' };
  }

  if (p1.falseStarts !== p2.falseStarts) {
    const winner = p1.falseStarts < p2.falseStarts ? 1 : 2;
    return { winner, reason: 'Fewer false starts' };
  }

  return { winner: 0, reason: 'Exact tie!' };
}

/**
 * Formats a clean shareable text summary for Reflex Rush.
 * @param {object} params
 * @param {number | null} params.bestMs
 * @param {number | null} params.avgMs
 * @param {number} params.score
 * @param {boolean} [params.isDaily=false]
 * @param {string} [params.dateStr]
 * @param {number} [params.streak=0]
 * @param {string} [params.ratingLabel]
 * @param {number} [params.falseStarts=0]
 * @returns {string}
 */
export function formatShareText({
  bestMs,
  avgMs,
  score,
  isDaily = false,
  dateStr = getUTCDateString(),
  streak = 0,
  ratingLabel,
  falseStarts = 0
} = {}) {
  const lines = [];
  if (isDaily) {
    const num = getDailyPuzzleNumber(dateStr);
    lines.push(`⚡ Reflex Rush — Daily #${num} (${dateStr})`);
  } else {
    lines.push('⚡ Reflex Rush — 5-Round Sprint');
  }

  const avgText = avgMs !== null && avgMs !== undefined ? `${avgMs} ms` : '--';
  const bestText = bestMs !== null && bestMs !== undefined ? `${bestMs} ms` : '--';
  const label = ratingLabel || getRatingLabel(avgMs ?? null);

  lines.push(`🎯 Avg: ${avgText} | ⚡ Best: ${bestText}`);
  lines.push(`🏆 Score: ${score ?? 0} pts (${label})`);

  if (isDaily && streak > 0) {
    lines.push(`🔥 Daily Streak: ${streak} day${streak === 1 ? '' : 's'}`);
  }
  if (falseStarts > 0) {
    lines.push(`⚠️ False Starts: ${falseStarts}`);
  }

  return lines.join('\n');
}
