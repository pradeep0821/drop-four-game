export interface AchievementDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
}

export const ACHIEVEMENTS: readonly AchievementDefinition[] = Object.freeze([
  {
    id: 'first_win',
    title: 'First Victory',
    description: 'Win your first match',
    icon: '🏆',
  },
  {
    id: 'ten_wins',
    title: 'Rising Star',
    description: 'Win 10 matches',
    icon: '🌟',
  },
  {
    id: 'daily_first',
    title: 'Daily Solver',
    description: 'Complete your first Daily Drop',
    icon: '📅',
  },
  {
    id: 'daily_streak_3',
    title: '3-Day Habit',
    description: 'Reach a 3-day Daily Drop streak',
    icon: '🔥',
  },
  {
    id: 'daily_streak_7',
    title: 'Weekly Champion',
    description: 'Reach a 7-day Daily Drop streak',
    icon: '👑',
  },
  {
    id: 'ai_hard_win',
    title: 'Grandmaster',
    description: 'Beat Hard AI',
    icon: '🧠',
  },
  {
    id: 'social_player',
    title: 'Social Dropper',
    description: 'Play an online match',
    icon: '🌐',
  },
  {
    id: 'comeback_streak',
    title: 'Hot Streak',
    description: 'Win 3 matches in a row',
    icon: '⚡',
  },
  {
    id: 'four_player_win',
    title: 'Party Champion',
    description: 'Win a 4-player match',
    icon: '🎉',
  },
  {
    id: 'arcade_explorer',
    title: 'Arcade Explorer',
    description: 'Play 3 different games in the Arcade',
    icon: '🕹️',
  },
  {
    id: 'word_hunter',
    title: 'Word Hunter',
    description: 'Complete a Word Hunt puzzle',
    icon: '🔤',
  },
  {
    id: 'uttt_strategist',
    title: 'Meta Tactician',
    description: 'Win a match of Ultimate Tic Tac Toe',
    icon: '✖️',
  },
  {
    id: 'reflex_lightning',
    title: 'Lightning Reflex',
    description: 'Score under 240ms average in Reflex Rush',
    icon: '⚡',
  },
  {
    id: 'memory_master',
    title: 'Memory Master',
    description: 'Complete a Memory Match Duel game',
    icon: '🃏',
  },
]);

export interface LevelInfo {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
  title: string;
}

const LEVEL_TITLES: ReadonlyArray<{ minLevel: number; title: string }> = [
  { minLevel: 1, title: 'Rookie' },
  { minLevel: 3, title: 'Contender' },
  { minLevel: 5, title: 'Strategist' },
  { minLevel: 8, title: 'Tactician' },
  { minLevel: 12, title: 'Master' },
  { minLevel: 18, title: 'Grandmaster' },
  { minLevel: 25, title: 'Legend' },
];

function xpForLevelStep(level: number): number {
  return Math.round(100 * Math.pow(Math.max(1, level), 1.35));
}

function getTitleForLevel(level: number): string {
  let title = LEVEL_TITLES[0].title;
  for (const tier of LEVEL_TITLES) {
    if (level >= tier.minLevel) {
      title = tier.title;
    }
  }
  return title;
}

/**
 * Computes level progression details from total XP using `100 * level^1.35`.
 */
export function getLevelInfo(xp: number): LevelInfo {
  const safeXp = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  let level = 1;
  let remaining = safeXp;
  let required = xpForLevelStep(level);

  while (remaining >= required) {
    remaining -= required;
    level += 1;
    required = xpForLevelStep(level);
  }

  const progressPct =
    required > 0
      ? Math.min(100, Math.max(0, Math.round((remaining / required) * 100)))
      : 0;

  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: required,
    progressPct,
    title: getTitleForLevel(level),
  };
}

/**
 * Returns the UTC date string (`YYYY-MM-DD`) for the given date (defaults to now).
 */
export function getUTCDateString(date: Date | number | string = new Date()): string {
  const dt = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(dt.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return dt.toISOString().slice(0, 10);
}

export interface XpOutcomeInput {
  mode?: 'local' | 'ai' | 'online' | 'daily' | 'solo' | string;
  result?: 'win' | 'loss' | 'draw';
  difficulty?: 'easy' | 'medium' | 'hard';
  playerCount?: number;
  moves?: number;
  xpBase?: number;
  dailyStreak?: number;
}

/**
 * Computes fair, deterministic XP for a completed match or arcade challenge.
 */
export function computeXpForOutcome(outcome: XpOutcomeInput = {}): number {
  const result = outcome.result === 'win' || outcome.result === 'draw' ? outcome.result : 'loss';

  if (outcome.mode === 'daily' && typeof outcome.dailyStreak === 'number') {
    const streakBonus = Math.min(50, Math.max(0, (Math.floor(outcome.dailyStreak) - 1) * 10));
    return (result === 'win' ? 75 : 25) + streakBonus;
  }

  if (typeof outcome.xpBase === 'number' && Number.isFinite(outcome.xpBase)) {
    const base = Math.max(0, Math.floor(outcome.xpBase));
    if (result === 'win') return base;
    if (result === 'draw') return Math.max(10, Math.round(base * 0.6));
    return Math.max(5, Math.round(base * 0.35));
  }

  let xp = result === 'win' ? 50 : result === 'draw' ? 25 : 15;

  if (outcome.mode === 'ai') {
    if (outcome.difficulty === 'hard') {
      xp += result === 'win' ? 35 : result === 'draw' ? 15 : 5;
    } else if (outcome.difficulty === 'medium') {
      xp += result === 'win' ? 15 : result === 'draw' ? 5 : 0;
    }
  }

  const count =
    typeof outcome.playerCount === 'number' && Number.isInteger(outcome.playerCount)
      ? Math.max(2, Math.min(4, outcome.playerCount))
      : 2;
  if (count >= 3) {
    xp += (count - 2) * 10;
  }

  const safeMoves =
    typeof outcome.moves === 'number' && Number.isFinite(outcome.moves) && outcome.moves > 0
      ? Math.floor(outcome.moves)
      : 0;
  xp += Math.min(15, Math.floor(safeMoves / 4));

  return xp;
}
