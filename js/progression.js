/**
 * Progression, XP, leveling, streaks, and achievement tracking for Drop Four.
 */

import {
  getStats,
  saveStats,
  getProgression,
  saveProgression,
  addMatchHistory,
  getDailyHistory,
  saveDailyCompletion,
  getArcadeStats,
  saveArcadeStats,
  getArcadeDailyHistory,
  saveArcadeDailyCompletion,
  recordRecentlyPlayed,
  logAnalytics
} from './storage.js';

export const ACHIEVEMENTS = Object.freeze([
  {
    id: 'first_win',
    title: 'First Victory',
    description: 'Win your first match',
    icon: '🏆'
  },
  {
    id: 'ten_wins',
    title: 'Rising Star',
    description: 'Win 10 matches',
    icon: '🌟'
  },
  {
    id: 'daily_first',
    title: 'Daily Solver',
    description: 'Complete your first Daily Drop',
    icon: '📅'
  },
  {
    id: 'daily_streak_3',
    title: '3-Day Habit',
    description: 'Reach a 3-day Daily Drop streak',
    icon: '🔥'
  },
  {
    id: 'daily_streak_7',
    title: 'Weekly Champion',
    description: 'Reach a 7-day Daily Drop streak',
    icon: '👑'
  },
  {
    id: 'ai_hard_win',
    title: 'Grandmaster',
    description: 'Beat Hard AI',
    icon: '🧠'
  },
  {
    id: 'social_player',
    title: 'Social Dropper',
    description: 'Play an online match',
    icon: '🌐'
  },
  {
    id: 'comeback_streak',
    title: 'Hot Streak',
    description: 'Win 3 matches in a row',
    icon: '⚡'
  },
  {
    id: 'four_player_win',
    title: 'Party Champion',
    description: 'Win a 4-player match',
    icon: '🎉'
  },
  {
    id: 'arcade_explorer',
    title: 'Arcade Explorer',
    description: 'Play 3 different games in the Arcade',
    icon: '🕹️'
  },
  {
    id: 'word_hunter',
    title: 'Word Hunter',
    description: 'Complete a Word Hunt puzzle',
    icon: '🔤'
  },
  {
    id: 'uttt_strategist',
    title: 'Meta Tactician',
    description: 'Win a match of Ultimate Tic Tac Toe',
    icon: '✖️'
  },
  {
    id: 'reflex_lightning',
    title: 'Lightning Reflex',
    description: 'Score under 240ms average in Reflex Rush',
    icon: '⚡'
  },
  {
    id: 'memory_master',
    title: 'Memory Master',
    description: 'Complete a Memory Match Duel game',
    icon: '🃏'
  },
  {
    id: 'drift_champion',
    title: 'Drift Champion',
    description: 'Win a Drift Dash race',
    icon: '🏎️'
  },
  {
    id: 'brawler_ko',
    title: 'First KO',
    description: 'Win a Pocket Brawlers match',
    icon: '🥊'
  },
  {
    id: 'brawler_daily',
    title: 'Daily Duelist',
    description: 'Complete a Pocket Brawlers Daily Duel',
    icon: '⚔️'
  }
]);

const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map(a => [a.id, a]));

const LEVEL_TITLES = [
  { minLevel: 1, title: 'Rookie' },
  { minLevel: 3, title: 'Contender' },
  { minLevel: 5, title: 'Strategist' },
  { minLevel: 8, title: 'Tactician' },
  { minLevel: 12, title: 'Master' },
  { minLevel: 18, title: 'Grandmaster' },
  { minLevel: 25, title: 'Legend' }
];

function xpForLevelStep(level) {
  return Math.round(100 * Math.pow(Math.max(1, level), 1.35));
}

function getTitleForLevel(level) {
  let title = LEVEL_TITLES[0].title;
  for (const tier of LEVEL_TITLES) {
    if (level >= tier.minLevel) title = tier.title;
  }
  return title;
}

/**
 * Computes level progression details from total XP using a smooth curve (100 * level^1.35).
 * @param {number} xp
 * @returns {{ level: number, currentLevelXp: number, nextLevelXp: number, progressPct: number, title: string }}
 */
export function getLevelInfo(xp) {
  const safeXp = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  let level = 1;
  let remaining = safeXp;
  let required = xpForLevelStep(level);

  while (remaining >= required) {
    remaining -= required;
    level += 1;
    required = xpForLevelStep(level);
  }

  const progressPct = required > 0
    ? Math.min(100, Math.max(0, Math.round((remaining / required) * 100)))
    : 0;

  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: required,
    progressPct,
    title: getTitleForLevel(level)
  };
}

/**
 * Calculates fair, transparent XP for a completed match.
 * @param {{ mode?: string, result?: string, difficulty?: string, playerCount?: number, moves?: number }} params
 * @returns {number}
 */
export function calculateMatchXP({ mode = 'local', result = 'loss', difficulty = 'medium', playerCount = 2, moves = 0 } = {}) {
  const normalizedResult = result === 'win' || result === 'draw' ? result : 'loss';
  let xp = normalizedResult === 'win' ? 50 : normalizedResult === 'draw' ? 25 : 15;

  if (mode === 'ai') {
    if (difficulty === 'hard') {
      xp += normalizedResult === 'win' ? 35 : normalizedResult === 'draw' ? 15 : 5;
    } else if (difficulty === 'medium') {
      xp += normalizedResult === 'win' ? 15 : normalizedResult === 'draw' ? 5 : 0;
    }
  }

  const count = Number.isInteger(playerCount) ? Math.max(2, Math.min(4, playerCount)) : 2;
  if (count >= 3) {
    xp += (count - 2) * 10;
  }

  const safeMoves = Number.isFinite(moves) && moves > 0 ? Math.floor(moves) : 0;
  xp += Math.min(15, Math.floor(safeMoves / 4));

  return xp;
}

function unlockAchievement(progression, id, newlyUnlocked) {
  if (!ACHIEVEMENT_MAP.has(id)) return;
  if (progression.unlockedAchievements[id]) return;
  progression.unlockedAchievements[id] = new Date().toISOString();
  newlyUnlocked.push(ACHIEVEMENT_MAP.get(id));
}

function getTodayUTCDateStr() {
  return new Date().toISOString().slice(0, 10);
}

function getPreviousUTCDateStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Records a completed match, updates stats, history, XP, level, and achievements.
 * @param {{
 *   mode: 'local'|'ai'|'online'|'daily',
 *   result: 'win'|'loss'|'draw',
 *   difficulty?: 'easy'|'medium'|'hard',
 *   playerCount?: number,
 *   players?: Array<string|object>,
 *   moves?: number,
 *   durationSec?: number
 * }} outcome
 */
export function recordMatchOutcome(outcome) {
  if (!outcome || typeof outcome !== 'object') {
    throw new Error('recordMatchOutcome requires an outcome object');
  }

  const mode = ['local', 'ai', 'online', 'daily'].includes(outcome.mode) ? outcome.mode : 'local';
  const result = ['win', 'loss', 'draw'].includes(outcome.result) ? outcome.result : 'loss';
  const playerCount = Number.isInteger(outcome.playerCount) ? Math.max(2, Math.min(4, outcome.playerCount)) : 2;
  const moves = Number.isFinite(outcome.moves) && outcome.moves >= 0 ? Math.floor(outcome.moves) : 0;
  const durationSec = Number.isFinite(outcome.durationSec) && outcome.durationSec >= 0 ? Math.floor(outcome.durationSec) : 0;

  const stats = getStats();
  stats.totalGames += 1;
  stats.modeCounts[mode] = (stats.modeCounts[mode] || 0) + 1;

  if (result === 'win') {
    stats.wins += 1;
    stats.currentWinStreak += 1;
    stats.bestWinStreak = Math.max(stats.bestWinStreak, stats.currentWinStreak);
  } else if (result === 'loss') {
    stats.losses += 1;
    stats.currentWinStreak = 0;
  } else {
    stats.draws += 1;
  }

  const xpEarned = calculateMatchXP({
    mode,
    result,
    difficulty: outcome.difficulty,
    playerCount,
    moves
  });

  const progression = getProgression();
  const prevLevel = progression.level;
  progression.xp += xpEarned;

  const newAchievements = [];
  if (stats.wins >= 1) unlockAchievement(progression, 'first_win', newAchievements);
  if (stats.wins >= 10) unlockAchievement(progression, 'ten_wins', newAchievements);
  if (stats.currentWinStreak >= 3) unlockAchievement(progression, 'comeback_streak', newAchievements);
  if (mode === 'ai' && outcome.difficulty === 'hard' && result === 'win') {
    unlockAchievement(progression, 'ai_hard_win', newAchievements);
  }
  if (mode === 'online') {
    unlockAchievement(progression, 'social_player', newAchievements);
  }
  if (playerCount === 4 && result === 'win') {
    unlockAchievement(progression, 'four_player_win', newAchievements);
  }

  const levelInfo = getLevelInfo(progression.xp);
  progression.level = levelInfo.level;
  const leveledUp = levelInfo.level > prevLevel;

  const savedStats = saveStats(stats);
  const savedProgression = saveProgression(progression);

  addMatchHistory({
    mode,
    result,
    players: Array.isArray(outcome.players) ? outcome.players : [],
    moves,
    durationSec,
    xpEarned,
    date: new Date().toISOString()
  });

  logAnalytics('match_completed', {
    mode,
    result,
    playerCount,
    moves,
    xpEarned,
    leveledUp
  });

  return {
    xpEarned,
    leveledUp,
    newLevel: savedProgression.level,
    newAchievements,
    stats: savedStats,
    progression: savedProgression
  };
}

/**
 * Records a Daily Drop completion, updates UTC daily streak, XP, and daily achievements.
 * @param {{ dateStr?: string, movesUsed?: number, attempts?: number, timeSec?: number }} params
 */
export function recordDailyOutcome({ dateStr, movesUsed = 0, attempts = 1, timeSec = 0 } = {}) {
  const resolvedDate = typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? dateStr
    : getTodayUTCDateStr();

  const history = getDailyHistory();
  const alreadySolved = Boolean(history[resolvedDate]?.solved);

  const stats = getStats();
  const progression = getProgression();
  const prevLevel = progression.level;

  if (alreadySolved) {
    return {
      xpEarned: 0,
      leveledUp: false,
      newLevel: progression.level,
      newAchievements: [],
      streak: stats.dailyStreak
    };
  }

  const yesterday = getPreviousUTCDateStr(resolvedDate);
  if (stats.lastDailyDate === yesterday) {
    stats.dailyStreak += 1;
  } else if (stats.lastDailyDate !== resolvedDate) {
    stats.dailyStreak = 1;
  }

  stats.dailyCompleted += 1;
  stats.bestDailyStreak = Math.max(stats.bestDailyStreak, stats.dailyStreak);
  stats.lastDailyDate = resolvedDate;

  saveDailyCompletion(resolvedDate, {
    solved: true,
    movesUsed,
    attempts,
    timeSec,
    dateStr: resolvedDate
  });

  const streakBonus = Math.min(50, Math.max(0, (stats.dailyStreak - 1) * 10));
  const xpEarned = 75 + streakBonus;
  progression.xp += xpEarned;

  const newAchievements = [];
  if (stats.dailyCompleted >= 1) unlockAchievement(progression, 'daily_first', newAchievements);
  if (stats.dailyStreak >= 3) unlockAchievement(progression, 'daily_streak_3', newAchievements);
  if (stats.dailyStreak >= 7) unlockAchievement(progression, 'daily_streak_7', newAchievements);

  const levelInfo = getLevelInfo(progression.xp);
  progression.level = levelInfo.level;
  const leveledUp = levelInfo.level > prevLevel;

  saveStats(stats);
  saveProgression(progression);

  logAnalytics('daily_completed', {
    dateStr: resolvedDate,
    movesUsed,
    attempts,
    streak: stats.dailyStreak,
    xpEarned
  });

  return {
    xpEarned,
    leveledUp,
    newLevel: progression.level,
    newAchievements,
    streak: stats.dailyStreak
  };
}

/**
 * Records a completed game or daily challenge from any Arcade game.
 * Updates per-game stats, shared XP/level, match history, and achievements.
 */
export function recordArcadeResult({
  gameId,
  mode = 'solo',
  result = 'win',
  xpBase = 30,
  statsPatch = {},
  dailyDateStr = null,
  dailyPayload = null,
  achievementHints = []
} = {}) {
  if (!gameId) {
    return { xpEarned: 0, leveledUp: false, newLevel: getProgression().level, newAchievements: [], dailyStreak: 0, stats: null };
  }

  recordRecentlyPlayed(gameId);
  const currentStats = getArcadeStats(gameId);
  const nextStats = {
    ...currentStats,
    gamesPlayed: currentStats.gamesPlayed + 1,
    wins: currentStats.wins + (result === 'win' ? 1 : 0),
    losses: currentStats.losses + (result === 'loss' ? 1 : 0),
    draws: currentStats.draws + (result === 'draw' ? 1 : 0),
  };

  if (typeof statsPatch.bestScore === 'number') {
    nextStats.bestScore = Math.max(currentStats.bestScore, statsPatch.bestScore);
  }
  if (typeof statsPatch.bestTimeSec === 'number' && statsPatch.bestTimeSec > 0) {
    nextStats.bestTimeSec = currentStats.bestTimeSec === null
      ? statsPatch.bestTimeSec
      : Math.min(currentStats.bestTimeSec, statsPatch.bestTimeSec);
  }
  if (typeof statsPatch.bestMs === 'number' && statsPatch.bestMs > 0) {
    nextStats.bestMs = currentStats.bestMs === null
      ? statsPatch.bestMs
      : Math.min(currentStats.bestMs, statsPatch.bestMs);
  }
  if (typeof statsPatch.avgMs === 'number' && statsPatch.avgMs > 0) {
    nextStats.avgMs = currentStats.avgMs === null
      ? statsPatch.avgMs
      : Math.min(currentStats.avgMs, statsPatch.avgMs);
  }
  if (typeof statsPatch.wordsFound === 'number' && statsPatch.wordsFound > 0) {
    nextStats.wordsFound = currentStats.wordsFound + statsPatch.wordsFound;
  }
  if (typeof statsPatch.matchesFound === 'number' && statsPatch.matchesFound > 0) {
    nextStats.matchesFound = currentStats.matchesFound + statsPatch.matchesFound;
  }
  if (typeof statsPatch.aiBestDifficulty === 'string') {
    const rank = { easy: 1, medium: 2, hard: 3 };
    const prevRank = rank[currentStats.aiBestDifficulty] || 0;
    const newRank = rank[statsPatch.aiBestDifficulty] || 0;
    if (newRank > prevRank) nextStats.aiBestDifficulty = statsPatch.aiBestDifficulty;
  }

  let dailyBonus = 0;
  if (dailyDateStr) {
    const dHist = getArcadeDailyHistory(gameId);
    const alreadySolved = Boolean(dHist[dailyDateStr]?.solved);
    if (!alreadySolved) {
      const yesterday = getPreviousUTCDateStr(dailyDateStr);
      nextStats.dailyStreak = currentStats.lastDailyDate === yesterday ? currentStats.dailyStreak + 1 : 1;
      nextStats.dailyCompleted = currentStats.dailyCompleted + 1;
      nextStats.bestDailyStreak = Math.max(currentStats.bestDailyStreak, nextStats.dailyStreak);
      nextStats.lastDailyDate = dailyDateStr;
      dailyBonus = 35 + Math.min(40, Math.max(0, (nextStats.dailyStreak - 1) * 10));
      saveArcadeDailyCompletion(gameId, dailyDateStr, { solved: true, ...(dailyPayload || {}) });
    }
  }

  const savedStats = saveArcadeStats(gameId, nextStats);
  const xpEarned = Math.max(5, Math.round(xpBase) + dailyBonus);

  const progression = getProgression();
  const prevLevel = progression.level;
  progression.xp += xpEarned;

  const newAchievements = [];
  if (gameId === 'word-hunt' && result === 'win') unlockAchievement(progression, 'word_hunter', newAchievements);
  if (gameId === 'ultimate-tic-tac-toe' && result === 'win') unlockAchievement(progression, 'uttt_strategist', newAchievements);
  if (gameId === 'reflex-rush' && typeof statsPatch.avgMs === 'number' && statsPatch.avgMs > 0 && statsPatch.avgMs < 240) {
    unlockAchievement(progression, 'reflex_lightning', newAchievements);
  }
  if (gameId === 'memory-match' && result === 'win') unlockAchievement(progression, 'memory_master', newAchievements);
  if (gameId === 'drift-dash' && result === 'win') unlockAchievement(progression, 'drift_champion', newAchievements);
  if (gameId === 'pocket-brawlers' && result === 'win') unlockAchievement(progression, 'brawler_ko', newAchievements);
  if (gameId === 'pocket-brawlers' && dailyDateStr) unlockAchievement(progression, 'brawler_daily', newAchievements);

  // Check Arcade Explorer (played >= 3 distinct games)
  const distinctGames = ['word-hunt', 'ultimate-tic-tac-toe', 'reflex-rush', 'memory-match', 'drift-dash', 'pocket-brawlers']
    .filter((id) => getArcadeStats(id).gamesPlayed > 0).length + (getStats().totalGames > 0 ? 1 : 0);
  if (distinctGames >= 3) unlockAchievement(progression, 'arcade_explorer', newAchievements);

  for (const hint of achievementHints) {
    if (ACHIEVEMENT_MAP.has(hint)) unlockAchievement(progression, hint, newAchievements);
  }

  const levelInfo = getLevelInfo(progression.xp);
  progression.level = levelInfo.level;
  const leveledUp = levelInfo.level > prevLevel;
  saveProgression(progression);

  addMatchHistory({
    mode: `${gameId}:${mode}`,
    result,
    playerCount: 1,
    moves: statsPatch.moves || 0,
    durationSec: statsPatch.durationSec || 0,
    xpEarned
  });

  logAnalytics('arcade_completed', { gameId, mode, result, xpEarned });

  return {
    xpEarned,
    leveledUp,
    newLevel: progression.level,
    newAchievements,
    dailyStreak: savedStats.dailyStreak,
    stats: savedStats
  };
}
