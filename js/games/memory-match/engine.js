/**
 * Pure, zero-dependency Memory Match Duel game engine.
 * Node-compatible ES module for unit testing and browser use.
 */

export const THEMES = {
  emoji: {
    id: 'emoji',
    label: 'Classic Emoji',
    icon: '😎',
    symbols: ['😎', '🥳', '🤩', '🦊', '🚀', '🌈', '💎', '🎮', '⚡', '🔥', '🎵', '🏆', '🦄', '🍀', '🎯', '🎨']
  },
  animals: {
    id: 'animals',
    label: 'Animals',
    icon: '🦊',
    symbols: ['🦊', '🐼', '🦁', '🐸', '🐙', '🦋', '🐢', '🦉', '🐬', '🐧', '🐝', '🐨', '🦒', '🐳', '🦜', '🦔']
  },
  food: {
    id: 'food',
    label: 'Tasty Food',
    icon: '🍕',
    symbols: ['🍕', '🍔', '🌮', '🍣', '🍩', '🍓', '🥑', '🥐', '🍉', '🧁', '🍿', '🥨', '🍍', '🥞', '🍪', '🍒']
  },
  space: {
    id: 'space',
    label: 'Cosmic Space',
    icon: '🚀',
    symbols: ['🚀', '🪐', '🌙', '⭐', '☄️', '🛸', '👩‍🚀', '🌌', '☀️', '🛰️', '🌠', '🔭', '🌍', '👾', '🌑', '✨']
  },
  nature: {
    id: 'nature',
    label: 'Wild Nature',
    icon: '🌿',
    symbols: ['🌿', '🌸', '🌻', '🍄', '🌊', '🏔️', '🌈', '🍁', '🌵', '🌴', '🌺', '❄️', '⚡', '🌾', '🪴', '🌷']
  }
};

export const THEME_IDS = Object.keys(THEMES);

export const DIFFICULTIES = {
  easy: { id: 'easy', label: 'Easy (4×3)', cols: 4, rows: 3, pairs: 6 },
  medium: { id: 'medium', label: 'Medium (4×4)', cols: 4, rows: 4, pairs: 8 },
  hard: { id: 'hard', label: 'Hard (6×4)', cols: 6, rows: 4, pairs: 12 }
};

export const DIFFICULTY_IDS = Object.keys(DIFFICULTIES);

const EPOCH_UTC_MS = Date.UTC(2026, 0, 1);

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
 * In-place Fisher-Yates shuffle using provided RNG.
 * @template T
 * @param {T[]} arr
 * @param {() => number} rng
 * @returns {T[]}
 */
function shuffleArray(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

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
 * Creates a shuffled deck of card objects `{ id, symbol, matched }`.
 * Deterministic when `seed` is provided.
 * @param {{ theme?: string, difficulty?: string, seed?: string|number|null }} [options]
 * @returns {Array<{ id: number, symbol: string, matched: boolean }>}
 */
export function createDeck({ theme = 'emoji', difficulty = 'medium', seed = null } = {}) {
  const themeObj = THEMES[theme] || THEMES.emoji;
  const diffObj = DIFFICULTIES[difficulty] || DIFFICULTIES.medium;
  const rng = seed !== null && seed !== undefined
    ? mulberry32(hashString(String(seed)))
    : Math.random;

  const pool = shuffleArray([...themeObj.symbols], rng);
  const chosen = pool.slice(0, diffObj.pairs);

  const rawCards = [];
  for (const symbol of chosen) {
    rawCards.push({ symbol, matched: false });
    rawCards.push({ symbol, matched: false });
  }

  shuffleArray(rawCards, rng);

  return rawCards.map((card, idx) => ({
    id: idx,
    symbol: card.symbol,
    matched: false
  }));
}

/**
 * Initializes a new Memory Match Duel game state.
 * @param {{ mode?: string, theme?: string, difficulty?: string, seed?: string|number|null }} [options]
 */
export function createGame({ mode = 'solo', theme = 'emoji', difficulty = 'medium', seed = null } = {}) {
  const safeTheme = THEMES[theme] ? theme : 'emoji';
  const safeDiff = DIFFICULTIES[difficulty] ? difficulty : 'medium';
  const diffObj = DIFFICULTIES[safeDiff];
  const cards = createDeck({ theme: safeTheme, difficulty: safeDiff, seed });

  return {
    mode,
    theme: safeTheme,
    difficulty: safeDiff,
    cols: diffObj.cols,
    rows: diffObj.rows,
    totalPairs: diffObj.pairs,
    cards,
    flipped: [],
    matchedIds: [],
    turn: 0,
    scores: [0, 0],
    streaks: [0, 0],
    moves: 0,
    lastMatch: null,
    over: false,
    winner: null
  };
}

/**
 * Attempts to flip a card at `index`.
 * Validates that the game is active, card is face-down, unmatched, and `< 2` cards are currently flipped.
 * @param {ReturnType<typeof createGame>} state
 * @param {number} index
 * @returns {{ flipped: boolean, pairResolved: boolean, matched: boolean, over: boolean }}
 */
export function flipCard(state, index) {
  if (!state || state.over) {
    return { flipped: false, pairResolved: false, matched: false, over: Boolean(state?.over) };
  }
  if (!Number.isInteger(index) || index < 0 || index >= state.cards.length) {
    return { flipped: false, pairResolved: false, matched: false, over: false };
  }
  if (state.flipped.length >= 2) {
    return { flipped: false, pairResolved: false, matched: false, over: false };
  }

  const card = state.cards[index];
  if (!card || card.matched || state.flipped.includes(index)) {
    return { flipped: false, pairResolved: false, matched: false, over: false };
  }

  state.flipped.push(index);

  if (state.flipped.length < 2) {
    return { flipped: true, pairResolved: false, matched: false, over: false };
  }

  state.moves += 1;
  const [firstIdx, secondIdx] = state.flipped;
  const firstCard = state.cards[firstIdx];
  const secondCard = state.cards[secondIdx];

  if (firstCard.symbol === secondCard.symbol) {
    firstCard.matched = true;
    secondCard.matched = true;
    state.matchedIds.push(firstIdx, secondIdx);
    state.flipped = [];

    const player = state.turn;
    state.scores[player] += 1;
    state.streaks[player] += 1;
    state.lastMatch = {
      indices: [firstIdx, secondIdx],
      symbol: firstCard.symbol,
      player
    };

    if (state.matchedIds.length === state.cards.length) {
      state.over = true;
      if (state.mode === 'local' || state.mode === 'online') {
        if (state.scores[0] > state.scores[1]) {
          state.winner = 0;
        } else if (state.scores[1] > state.scores[0]) {
          state.winner = 1;
        } else {
          state.winner = 'draw';
        }
      } else {
        state.winner = 0;
      }
    }

    return { flipped: true, pairResolved: true, matched: true, over: state.over };
  }

  // Mismatch: keep both indices in `state.flipped` until `resolveMismatch(state)` is called
  state.streaks[state.turn] = 0;
  state.lastMatch = null;
  return { flipped: true, pairResolved: true, matched: false, over: false };
}

/**
 * Flips a non-matching pair back face-down and advances the turn in 2-player modes.
 * @param {ReturnType<typeof createGame>} state
 * @returns {{ resolved: boolean, turn: number }}
 */
export function resolveMismatch(state) {
  if (!state || state.flipped.length !== 2) {
    return { resolved: false, turn: state ? state.turn : 0 };
  }

  state.flipped = [];
  if (state.mode === 'local' || state.mode === 'online') {
    state.turn = state.turn === 0 ? 1 : 0;
  }

  return { resolved: true, turn: state.turn };
}

/**
 * CRITICAL SECURITY RULE:
 * Strips `symbol` (replacing with `null`) from all unflipped & unmatched cards
 * so the host NEVER sends hidden card symbols to the guest client over PeerJS.
 * @param {ReturnType<typeof createGame>} state
 */
export function getPublicState(state) {
  const flippedSet = new Set(state.flipped);

  return {
    mode: state.mode,
    theme: state.theme,
    difficulty: state.difficulty,
    cols: state.cols,
    rows: state.rows,
    totalPairs: state.totalPairs,
    cards: state.cards.map((card, idx) => ({
      id: card.id,
      symbol: card.matched || flippedSet.has(idx) ? card.symbol : null,
      matched: card.matched
    })),
    flipped: [...state.flipped],
    matchedIds: [...state.matchedIds],
    turn: state.turn,
    scores: [...state.scores],
    streaks: [...state.streaks],
    moves: state.moves,
    lastMatch: state.lastMatch
      ? {
          indices: [...state.lastMatch.indices],
          symbol: state.lastMatch.symbol,
          player: state.lastMatch.player
        }
      : null,
    over: state.over,
    winner: state.winner
  };
}

/**
 * Returns the deterministic UTC Daily Memory Puzzle configuration for `dateStr` ('YYYY-MM-DD').
 * @param {string} [dateStr]
 */
export function getDailyMemoryPuzzle(dateStr = getUTCDateString()) {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))
    ? String(dateStr)
    : getUTCDateString();

  const ms = Date.parse(`${safeDate}T00:00:00Z`);
  const puzzleNumber = Number.isNaN(ms)
    ? 1
    : Math.max(1, Math.floor((ms - EPOCH_UTC_MS) / 86400000) + 1);

  const seed = `daily-memory-${safeDate}`;
  const rng = mulberry32(hashString(seed));
  const theme = THEME_IDS[Math.floor(rng() * THEME_IDS.length)];

  // Weekends (Sat=6, Sun=0) feature Hard (6x4), weekdays alternate Easy/Medium or Medium
  const dayOfWeek = Number.isNaN(ms) ? 1 : new Date(ms).getUTCDay();
  let difficulty = 'medium';
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    difficulty = 'hard';
  } else if (dayOfWeek === 1 || dayOfWeek === 4) {
    difficulty = 'easy';
  }

  return {
    dateStr: safeDate,
    puzzleNumber,
    theme,
    difficulty,
    seed
  };
}
