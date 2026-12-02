/**
 * Word Hunt — Pure Game Engine (Node-compatible ES module).
 * Deterministic seeded puzzle generation, UTC daily puzzles,
 * straight-line selection validation, and spoiler-free sharing.
 */

export const WORD_THEMES = {
  Animals: [
    'ALPACA', 'BADGER', 'BEAVER', 'BOBCAT', 'CHEETAH', 'COUGAR',
    'DOLPHIN', 'EAGLE', 'FALCON', 'FERRET', 'GIRAFFE', 'HAMSTER',
    'IGUANA', 'JAGUAR', 'KOALA', 'LEMUR', 'MEERKAT', 'NARWHAL',
    'OTTER', 'PANTHER', 'PENGUIN', 'RACCOON', 'WALRUS', 'ZEBRA',
  ],
  Space: [
    'ASTEROID', 'AURORA', 'COMET', 'COSMOS', 'CRATER', 'ECLIPSE',
    'GALAXY', 'GRAVITY', 'JUPITER', 'LUNAR', 'METEOR', 'NEBULA',
    'NEPTUNE', 'ORBIT', 'PLANET', 'PULSAR', 'QUASAR', 'ROCKET',
    'SATURN', 'SOLAR', 'STAR', 'URANUS', 'VENUS', 'ZENITH',
  ],
  Food: [
    'ALMOND', 'APRICOT', 'AVOCADO', 'BAGEL', 'BANANA', 'BISCUIT',
    'BURRITO', 'CARROT', 'CHEESE', 'CHERRY', 'COOKIE', 'DONUT',
    'FALAFEL', 'GARLIC', 'GINGER', 'MANGO', 'MUFFIN', 'NOODLE',
    'OLIVE', 'PANCAKE', 'PEACH', 'PICKLE', 'PRETZEL', 'WAFFLE',
  ],
  Nature: [
    'ACORN', 'ALPINE', 'BAMBOO', 'BLOSSOM', 'CANYON', 'CEDAR',
    'CLOVER', 'DESERT', 'FERN', 'FOREST', 'GLACIER', 'HORIZON',
    'ISLAND', 'JUNGLE', 'LAGOON', 'MEADOW', 'MOSS', 'ORCHARD',
    'PEBBLE', 'PRAIRIE', 'RIVER', 'SUMMIT', 'VALLEY', 'WILLOW',
  ],
  Tech: [
    'BINARY', 'BROWSER', 'BUFFER', 'CACHE', 'CHIP', 'CIPHER',
    'CLOUD', 'CODING', 'CURSOR', 'DEBUG', 'DOCKER', 'KERNEL',
    'LAPTOP', 'MEMORY', 'MODULE', 'NETWORK', 'PIXEL', 'ROUTER',
    'SCRIPT', 'SERVER', 'SIGNAL', 'SOCKET', 'SYNTAX', 'WIDGET',
  ],
  Ocean: [
    'ANCHOR', 'ATOLL', 'BARNACLE', 'CORAL', 'CRAB', 'CURRENT',
    'DEEP', 'DOLPHIN', 'HARBOR', 'KELP', 'KRAKEN', 'LAGOON',
    'LOBSTER', 'MARLIN', 'MINNOW', 'OCTOPUS', 'OYSTER', 'PEARL',
    'PELICAN', 'REEF', 'SHARK', 'SHELL', 'SQUID', 'TIDE',
  ],
  Music: [
    'ACCORD', 'BANJO', 'BASS', 'BEAT', 'CELLO', 'CHORD',
    'CHORUS', 'CYMBAL', 'DRUM', 'FLUTE', 'GUITAR', 'HARP',
    'JAZZ', 'LYRIC', 'MELODY', 'OCTAVE', 'PIANO', 'RHYTHM',
    'SAX', 'SNARE', 'SONATA', 'TEMPO', 'TREBLE', 'VIOLIN',
  ],
  Sports: [
    'ARCHERY', 'BADGES', 'BOXING', 'COACH', 'CRICKET', 'CYCLING',
    'DIVING', 'FENCING', 'GOALIE', 'HOCKEY', 'HURDLE', 'KARATE',
    'KAYAK', 'MEDAL', 'PADDLE', 'RACKET', 'RELAY', 'ROWING',
    'RUGBY', 'SOCCER', 'SPRINT', 'TENNIS', 'TROPHY', 'VOLLEY',
  ],
};

export const THEME_NAMES = Object.keys(WORD_THEMES);

export const DIFFICULTIES = {
  easy: { size: 8, wordCount: 6, label: 'Easy' },
  medium: { size: 10, wordCount: 8, label: 'Medium' },
  hard: { size: 12, wordCount: 10, label: 'Hard' },
};

const DIRECTIONS = [
  [0, 1],   // right
  [0, -1],  // left
  [1, 0],   // down
  [-1, 0],  // up
  [1, 1],   // down-right
  [-1, -1], // up-left
  [1, -1],  // down-left
  [-1, 1],  // up-right
];

const FILL_ALPHABET = 'AAAAAAAAABBCCDDDDEEEEEEEEEEEEFFGGGHHIIIIIIIIIJKLLLLMMNNNNNNOOOOOOOOPPQRRRRRRSSSSSSTTTTTTUUUUVVWWXYYZ';

/**
 * Hash any string into an unsigned 32-bit integer (FNV-1a).
 * @param {string} str
 * @returns {number}
 */
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Create a deterministic PRNG function returning floats in [0, 1).
 * @param {string|number} seed
 * @returns {() => number}
 */
export function createRng(seed) {
  let a = typeof seed === 'number' ? (seed >>> 0) : hashSeed(seed);
  if (a === 0) a = 0x6d2b79f5;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function resolveDifficulty(difficulty) {
  const key = typeof difficulty === 'string' ? difficulty.toLowerCase() : 'medium';
  return DIFFICULTIES[key] ? key : 'medium';
}

function resolveTheme(theme, rng) {
  if (typeof theme === 'string') {
    const found = THEME_NAMES.find((t) => t.toLowerCase() === theme.toLowerCase());
    if (found) return found;
  }
  return THEME_NAMES[Math.floor(rng() * THEME_NAMES.length)];
}

/**
 * Attempt to place a list of words onto a size x size grid.
 * Returns placed word entries or null if any word could not be placed.
 */
function tryPlaceWords(words, size, rng) {
  const grid = new Array(size * size).fill(null);
  const placed = [];

  // Sort longer words first for higher placement success rate
  const ordered = [...words].sort((a, b) => b.length - a.length);

  for (const word of ordered) {
    const candidates = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        for (const [dr, dc] of DIRECTIONS) {
          const endR = r + dr * (word.length - 1);
          const endC = c + dc * (word.length - 1);
          if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;

          let fits = true;
          const cells = [];
          for (let i = 0; i < word.length; i++) {
            const idx = (r + dr * i) * size + (c + dc * i);
            const ch = grid[idx];
            if (ch !== null && ch !== word[i]) {
              fits = false;
              break;
            }
            cells.push(idx);
          }
          if (fits) {
            candidates.push(cells);
          }
        }
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    const chosen = candidates[Math.floor(rng() * candidates.length)];
    for (let i = 0; i < word.length; i++) {
      grid[chosen[i]] = word[i];
    }
    placed.push({ word, cells: chosen });
  }

  return { grid, placed };
}

/**
 * Generate a deterministic Word Hunt puzzle.
 * @param {object} [options]
 * @param {string|number} [options.seed]
 * @param {'easy'|'medium'|'hard'} [options.difficulty='medium']
 * @param {string} [options.theme]
 * @returns {{ grid: string[], size: number, words: { word: string, cells: number[] }[], theme: string, difficulty: string, seed: string }}
 */
export function generatePuzzle({ seed, difficulty = 'medium', theme } = {}) {
  const resolvedSeed = seed !== undefined && seed !== null && seed !== ''
    ? String(seed)
    : `wh-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;

  const rng = createRng(resolvedSeed);
  const resolvedDiff = resolveDifficulty(difficulty);
  const { size, wordCount } = DIFFICULTIES[resolvedDiff];
  const resolvedTheme = resolveTheme(theme, rng);

  const pool = WORD_THEMES[resolvedTheme].filter(
    (w) => w.length >= 3 && w.length <= Math.min(8, size)
  );

  let result = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const shuffledPool = shuffleInPlace([...pool], rng);
    const selectedWords = shuffledPool.slice(0, wordCount);
    const attemptResult = tryPlaceWords(selectedWords, size, rng);
    if (attemptResult) {
      result = attemptResult;
      break;
    }
  }

  if (!result) {
    throw new Error(`Failed to generate Word Hunt puzzle for theme "${resolvedTheme}"`);
  }

  const { grid, placed } = result;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === null) {
      grid[i] = FILL_ALPHABET[Math.floor(rng() * FILL_ALPHABET.length)];
    }
  }

  // Sort word list alphabetically for clean UI presentation
  placed.sort((a, b) => a.word.localeCompare(b.word));

  return {
    grid,
    size,
    words: placed,
    theme: resolvedTheme,
    difficulty: resolvedDiff,
    seed: resolvedSeed,
  };
}

/**
 * Get today's UTC date string (YYYY-MM-DD).
 * @param {Date} [date]
 * @returns {string}
 */
export function getUtcDateStr(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Generate the deterministic UTC Daily Word Hunt puzzle for a given YYYY-MM-DD date.
 * @param {string} [dateStr]
 * @returns {{ grid: string[], size: number, words: { word: string, cells: number[] }[], theme: string, difficulty: string, seed: string, dateStr: string }}
 */
export function getDailyWordHunt(dateStr = getUtcDateStr()) {
  const normalized = String(dateStr || getUtcDateStr()).trim();
  const puzzle = generatePuzzle({
    seed: `daily-word-hunt-${normalized}`,
    difficulty: 'medium',
  });
  return {
    ...puzzle,
    dateStr: normalized,
  };
}

/**
 * Snap a drag from startIdx to endIdx onto the nearest 8-way straight line
 * (horizontal, vertical, or 45-degree diagonal), clamped within the grid.
 * @param {number} size
 * @param {number} startIdx
 * @param {number} endIdx
 * @returns {number[]}
 */
export function snapLineCells(size, startIdx, endIdx) {
  if (
    !Number.isInteger(size) || size <= 0 ||
    !Number.isInteger(startIdx) || startIdx < 0 || startIdx >= size * size ||
    !Number.isInteger(endIdx) || endIdx < 0 || endIdx >= size * size
  ) {
    return [];
  }

  if (startIdx === endIdx) return [startIdx];

  const r0 = Math.floor(startIdx / size);
  const c0 = startIdx % size;
  const r1 = Math.floor(endIdx / size);
  const c1 = endIdx % size;

  const rawDr = r1 - r0;
  const rawDc = c1 - c0;

  // Quantize angle to nearest 45-degree octant
  const angle = Math.atan2(rawDr, rawDc);
  const octant = Math.round(angle / (Math.PI / 4));
  const snappedAngle = octant * (Math.PI / 4);
  const dr = Math.round(Math.sin(snappedAngle));
  const dc = Math.round(Math.cos(snappedAngle));

  const steps = Math.max(Math.abs(rawDr), Math.abs(rawDc));
  const cells = [];
  for (let i = 0; i <= steps; i++) {
    const r = r0 + dr * i;
    const c = c0 + dc * i;
    if (r < 0 || r >= size || c < 0 || c >= size) break;
    cells.push(r * size + c);
  }
  return cells;
}

/**
 * Check if an array of cell indices forms an exact contiguous straight line
 * (horizontal, vertical, or diagonal) on a size x size grid.
 * @param {number} size
 * @param {number[]} cells
 * @returns {boolean}
 */
export function isContiguousStraightLine(size, cells) {
  if (!Array.isArray(cells) || cells.length === 0) return false;
  const maxIdx = size * size;
  for (const idx of cells) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= maxIdx) return false;
  }
  if (cells.length === 1) return true;

  const r0 = Math.floor(cells[0] / size);
  const c0 = cells[0] % size;
  const r1 = Math.floor(cells[1] / size);
  const c1 = cells[1] % size;
  const dr = r1 - r0;
  const dc = c1 - c0;

  // Must step by -1, 0, or 1 in each axis, and not (0, 0)
  if (Math.abs(dr) > 1 || Math.abs(dc) > 1 || (dr === 0 && dc === 0)) {
    return false;
  }

  const seen = new Set([cells[0]]);
  for (let i = 1; i < cells.length; i++) {
    const expectedR = r0 + dr * i;
    const expectedC = c0 + dc * i;
    const expectedIdx = expectedR * size + expectedC;
    if (expectedR < 0 || expectedR >= size || expectedC < 0 || expectedC >= size) {
      return false;
    }
    if (cells[i] !== expectedIdx || seen.has(cells[i])) {
      return false;
    }
    seen.add(cells[i]);
  }
  return true;
}

/**
 * Validate a player's straight-line cell selection against remaining target words.
 * Matches forward or reverse direction.
 * @param {{ grid: string[], size: number, words: { word: string, cells: number[] }[] }} puzzle
 * @param {number[]} selectedCells
 * @param {Iterable<string>} [foundWords=[]]
 * @returns {{ valid: boolean, word: string|null, cells: number[] }}
 */
export function checkSelection(puzzle, selectedCells, foundWords = []) {
  if (!puzzle || !Array.isArray(puzzle.grid) || !Array.isArray(puzzle.words)) {
    return { valid: false, word: null, cells: [] };
  }
  if (!isContiguousStraightLine(puzzle.size, selectedCells)) {
    return { valid: false, word: null, cells: [] };
  }

  const foundSet = new Set(
    Array.from(foundWords || [], (w) => String(w).toUpperCase())
  );

  const forward = selectedCells.map((idx) => puzzle.grid[idx]).join('');
  const reverse = [...forward].reverse().join('');

  for (const entry of puzzle.words) {
    const target = entry.word.toUpperCase();
    if (foundSet.has(target)) continue;
    if (forward === target || reverse === target) {
      return {
        valid: true,
        word: target,
        cells: [...selectedCells],
      };
    }
  }

  return { valid: false, word: null, cells: [] };
}

/**
 * Format seconds as MM:SS.
 * @param {number} totalSec
 * @returns {string}
 */
export function formatTime(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Generate a spoiler-free shareable summary string (no grid letters or answers).
 * @param {{ words: any[], theme: string, difficulty: string, dateStr?: string }} puzzle
 * @param {{ timeSec?: number, score?: number, streak?: number, foundCount?: number }} [stats]
 * @returns {string}
 */
export function formatShareText(puzzle, { timeSec = 0, score = 0, streak = 0, foundCount } = {}) {
  const total = puzzle?.words?.length ?? 0;
  const found = Number.isFinite(foundCount) ? Math.min(total, Math.max(0, foundCount)) : total;
  const diffLabel = DIFFICULTIES[puzzle?.difficulty]?.label || 'Medium';
  const header = puzzle?.dateStr
    ? `🔎 Daily Word Hunt (${puzzle.dateStr})`
    : `🔎 Word Hunt — ${puzzle?.theme || 'Classic'} (${diffLabel})`;

  const tiles = '🟩'.repeat(found) + '⬜'.repeat(Math.max(0, total - found));
  const lines = [
    header,
    `✅ ${found}/${total} words | ⏱ ${formatTime(timeSec)} | ⭐ ${score} pts`,
  ];

  if (streak > 0) {
    lines.push(`🔥 Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`);
  }
  if (tiles) {
    lines.push(tiles);
  }

  return lines.join('\n');
}
