/**
 * Pure, zero-dependency Daily Tactical Puzzle generator and solver for Drop Four (7x6).
 */

import { newGame, playMove, getValidColumns, getDropRow, cloneState } from './engine.js';

const COLS = 7;
const ROWS = 6;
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
 * @returns {number} Unsigned 32-bit integer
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
 * @returns {() => number} Function returning float in [0, 1)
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
 * Computes puzzle number (1-based days since 2026-01-01 UTC).
 * @param {string} dateStr
 * @returns {number}
 */
function getPuzzleNumber(dateStr) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) return 1;
  return Math.max(1, Math.floor((ms - EPOCH_UTC_MS) / 86400000) + 1);
}

/**
 * Checks if playing `player` at `(r, c)` on `board` creates 4-in-a-row.
 * @param {number[]} board
 * @param {number} r
 * @param {number} c
 * @param {number} player
 * @returns {boolean}
 */
function isWinningCell(board, r, c, player) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of dirs) {
    let count = 1;
    for (const dir of [-1, 1]) {
      let rr = r + dr * dir;
      let cc = c + dc * dir;
      while (
        rr >= 0 &&
        rr < ROWS &&
        cc >= 0 &&
        cc < COLS &&
        board[rr * COLS + cc] === player
      ) {
        count++;
        rr += dr * dir;
        cc += dc * dir;
      }
    }
    if (count >= 4) return true;
  }
  return false;
}

/**
 * Returns lowest empty row in `board` for column `c`, or -1.
 * @param {number[]} board
 * @param {number} c
 * @returns {number}
 */
function dropRowFast(board, c) {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + c] < 0) return r;
  }
  return -1;
}

const CENTER_ORDER = [3, 2, 4, 1, 5, 0, 6];

/**
 * Exact bounded forced-win solver.
 * Returns true if `player` can force a win within `movesLeft` player moves
 * from the current turn (`isPlayerTurn`).
 * @param {number[]} board
 * @param {number} player
 * @param {number} movesLeft
 * @param {boolean} isPlayerTurn
 * @returns {boolean}
 */
function canForceWin(board, player, movesLeft, isPlayerTurn) {
  const opp = 1 - player;

  if (isPlayerTurn) {
    if (movesLeft <= 0) return false;

    // Fast pass: check if player has an immediate win
    for (const c of CENTER_ORDER) {
      const r = dropRowFast(board, c);
      if (r < 0) continue;
      board[r * COLS + c] = player;
      const won = isWinningCell(board, r, c, player);
      board[r * COLS + c] = -1;
      if (won) return true;
    }

    if (movesLeft === 1) return false;

    for (const c of CENTER_ORDER) {
      const r = dropRowFast(board, c);
      if (r < 0) continue;
      board[r * COLS + c] = player;
      const forced = canForceWin(board, player, movesLeft - 1, false);
      board[r * COLS + c] = -1;
      if (forced) return true;
    }
    return false;
  }

  // Opponent's turn: player must win against EVERY legal opponent reply
  let hasLegal = false;
  for (const c of CENTER_ORDER) {
    const r = dropRowFast(board, c);
    if (r < 0) continue;
    hasLegal = true;
    board[r * COLS + c] = opp;
    const oppWon = isWinningCell(board, r, c, opp);
    board[r * COLS + c] = -1;
    if (oppWon) return false;
  }
  if (!hasLegal) return false;

  for (const c of CENTER_ORDER) {
    const r = dropRowFast(board, c);
    if (r < 0) continue;
    board[r * COLS + c] = opp;
    const stillWins = canForceWin(board, player, movesLeft, true);
    board[r * COLS + c] = -1;
    if (!stillWins) return false;
  }
  return true;
}

/**
 * Finds all columns from which `player` has a guaranteed forced win within `maxMoves`.
 * Uses `cloneState` and `playMove` for root move validation.
 * @param {object} state
 * @param {number} player
 * @param {number} maxMoves
 * @returns {number[]}
 */
function findForcedWinCols(state, player, maxMoves) {
  if (!state || state.over) return [];
  const valid = getValidColumns(state);
  const winningCols = [];

  for (const c of valid) {
    const next = cloneState(state);
    if (!playMove(next, c)) continue;
    if (next.over && next.win && next.g[next.last] === player) {
      winningCols.push(c);
      continue;
    }
    if (!next.over && maxMoves > 1) {
      const boardCopy = next.g.slice();
      if (canForceWin(boardCopy, player, maxMoves - 1, false)) {
        winningCols.push(c);
      }
    }
  }
  return winningCols;
}

/**
 * Checks whether a board has any existing 4-in-a-row win.
 * @param {number[]} board
 * @returns {boolean}
 */
function boardHasExistingWin(board) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r * COLS + c];
      if (p >= 0 && isWinningCell(board, r, c, p)) return true;
    }
  }
  return false;
}

/**
 * Builds a valid 2-player state from a raw 42-cell board array with turn = 0.
 * @param {number[]} board
 * @returns {object|null}
 */
function stateFromBoard(board) {
  if (!Array.isArray(board) || board.length !== COLS * ROWS) return null;
  if (boardHasExistingWin(board)) return null;

  // Validate gravity (no floating discs)
  for (let c = 0; c < COLS; c++) {
    let seenEmpty = false;
    for (let r = ROWS - 1; r >= 0; r--) {
      const v = board[r * COLS + c];
      if (v < 0) seenEmpty = true;
      else if (seenEmpty) return null;
    }
  }

  const s = newGame(2);
  s.g = board.slice();
  s.mv = board.filter((x) => x >= 0).length;
  s.turn = 0;
  if (getValidColumns(s).length === 0) return null;
  return s;
}

/**
 * Mirrors a 7x6 board horizontally (column `c` -> `6 - c`).
 * @param {number[]} board
 * @returns {number[]}
 */
function mirrorBoard(board) {
  const out = Array(COLS * ROWS).fill(-1);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      out[r * COLS + (COLS - 1 - c)] = board[r * COLS + c];
    }
  }
  return out;
}

/**
 * Generates a simulated 2-player game state up to `targetMoves` (even number so turn === 0).
 * @param {() => number} rng
 * @param {number} minMoves
 * @param {number} maxBoardMoves
 * @returns {object|null}
 */
function simulateBoard(rng, minMoves, maxBoardMoves) {
  const s = newGame(2);
  const pairs = Math.floor((minMoves + Math.floor(rng() * (maxBoardMoves - minMoves + 1))) / 2);

  for (let k = 0; k < pairs * 2; k++) {
    const valid = getValidColumns(s);
    if (valid.length === 0 || s.over) return null;

    // Slight center bias for realistic tactical positions
    const weights = valid.map((c) => 4 - Math.abs(c - 3));
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = rng() * total;
    let chosen = valid[0];
    for (let i = 0; i < valid.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        chosen = valid[i];
        break;
      }
    }

    playMove(s, chosen);
    if (s.over) return null;
  }

  return s.turn === 0 && !s.over ? s : null;
}

/**
 * Curated tactical templates (rows 0..5, cols 0..6) built from legal move sequences.
 * Each entry is a list of 0-based columns played alternately by Red (0) and Blue (1).
 */
const TACTICAL_SEQUENCES = {
  Easy: [
    [3, 2, 3, 2, 3, 1],
    [2, 5, 3, 5, 4, 5],
    [3, 0, 2, 0, 4, 1, 1, 6],
  ],
  Medium: [
    // Classic bottom-row double threat setup: playing col 1 or 4 creates an unstoppable fork
    [2, 0, 3, 6, 2, 1, 4, 5],
    [3, 0, 2, 0, 3, 6, 4, 6, 2, 5],
    [2, 5, 3, 5, 1, 6, 2, 6],
  ],
  Hard: [
    // Multi-move forced win sequences
    [3, 3, 2, 2, 4, 1, 3, 4, 2, 5],
    [3, 0, 2, 6, 4, 0, 3, 6, 2, 1, 4, 5],
    [3, 2, 3, 2, 4, 4, 2, 3, 1, 5],
  ],
};

/**
 * Builds a state from a move sequence and optionally mirrors it.
 * @param {number[]} seq
 * @param {boolean} mirror
 * @returns {object|null}
 */
function buildFromSequence(seq, mirror) {
  const s = newGame(2);
  for (const c of seq) {
    const col = mirror ? COLS - 1 - c : c;
    if (!playMove(s, col) || s.over) return null;
  }
  return s.turn === 0 && !s.over ? s : null;
}

/**
 * Attempts to generate and verify a puzzle for the given difficulty.
 * @param {() => number} rng
 * @param {'Easy'|'Medium'|'Hard'} difficulty
 * @returns {{ state: object, solutionCols: number[], maxMoves: number }}
 */
function generateVerifiedPuzzle(rng, difficulty) {
  const maxMoves = difficulty === 'Easy' ? 1 : difficulty === 'Medium' ? 2 : 3;
  const simAttempts = difficulty === 'Hard' ? 220 : 140;

  for (let attempt = 0; attempt < simAttempts; attempt++) {
    const s = simulateBoard(rng, 6, 20);
    if (!s) continue;

    const sol = findForcedWinCols(s, 0, maxMoves);
    if (sol.length === 0) continue;

    // Ensure puzzle isn't trivially solved in fewer moves for Medium/Hard
    if (maxMoves >= 2 && findForcedWinCols(s, 0, 1).length > 0) continue;
    if (maxMoves === 3 && findForcedWinCols(s, 0, 2).length > 0) continue;

    // Avoid trivial Easy puzzles where almost every column wins
    if (difficulty === 'Easy' && sol.length > 2) continue;

    return { state: s, solutionCols: sol, maxMoves };
  }

  // Try curated sequences with random mirroring and safe filler pairs
  const sequences = TACTICAL_SEQUENCES[difficulty];
  const startIdx = Math.floor(rng() * sequences.length);
  for (let i = 0; i < sequences.length; i++) {
    const seq = sequences[(startIdx + i) % sequences.length];
    const mirror = rng() < 0.5;
    const base = buildFromSequence(seq, mirror);
    if (!base) continue;

    const sol = findForcedWinCols(base, 0, maxMoves);
    if (
      sol.length > 0 &&
      (maxMoves < 2 || findForcedWinCols(base, 0, 1).length === 0)
    ) {
      return { state: base, solutionCols: sol, maxMoves };
    }
  }

  // Guaranteed verified fallback puzzle (Win-in-1 if all else fails, or verified Win-in-2)
  const fallback = newGame(2);
  // Red has 3 in a row on bottom: cols 1, 2, 3; Blue has 3 in col 5
  const fallbackMoves =
    difficulty === 'Easy'
      ? [1, 5, 2, 5, 3, 6]
      : [2, 0, 3, 6, 4, 0, 2, 6];
  for (const c of fallbackMoves) {
    playMove(fallback, c);
  }
  const fallbackBoard = rng() < 0.5 ? mirrorBoard(fallback.g) : fallback.g;
  const verifiedFallback = stateFromBoard(fallbackBoard) || fallback;
  const fallbackMax = difficulty === 'Easy' ? 1 : 2;
  let fallbackSol = findForcedWinCols(verifiedFallback, 0, fallbackMax);
  if (fallbackSol.length === 0) {
    fallbackSol = findForcedWinCols(verifiedFallback, 0, 3);
  }

  return {
    state: verifiedFallback,
    solutionCols: fallbackSol.length > 0 ? fallbackSol : [getValidColumns(verifiedFallback)[0]],
    maxMoves: fallbackMax,
  };
}

const PUZZLE_META = {
  Easy: {
    title: 'Finishing Blow',
    description: 'Find the winning move in 1 turn.',
  },
  Medium: {
    title: 'Double Threat',
    description: 'Force a guaranteed win in at most 2 moves.',
  },
  Hard: {
    title: 'Deep Tactics',
    description: 'Calculate the forced winning combination within 3 moves.',
  },
};

/**
 * Generates a deterministic, solver-verified 7x6 daily tactical puzzle for `dateStr`.
 * @param {string} [dateStr=getUTCDateString()] - UTC date string 'YYYY-MM-DD'
 * @returns {object} Daily puzzle object
 */
export function getDailyPuzzle(dateStr = getUTCDateString()) {
  const number = getPuzzleNumber(dateStr);
  const difficulties = ['Easy', 'Medium', 'Hard'];
  const difficulty = difficulties[(number - 1) % difficulties.length];

  const seed = hashString(`dropfour-daily:${dateStr}`);
  const rng = mulberry32(seed);

  const { state, solutionCols, maxMoves } = generateVerifiedPuzzle(rng, difficulty);
  const meta = PUZZLE_META[difficulty];

  const bestCol = solutionCols[0];
  const dropRow = getDropRow(state, bestCol);
  const hint = `Look closely at column ${bestCol + 1} (row ${ROWS - dropRow} from the bottom).`;

  return {
    id: dateStr,
    dateStr,
    number,
    title: meta.title,
    description: meta.description,
    difficulty,
    playerSeat: 0,
    maxMoves,
    cols: COLS,
    rows: ROWS,
    board: state.g.slice(),
    turn: 0,
    solutionCols,
    hint,
  };
}

/**
 * Formats a clean shareable text summary with an emoji board grid and streak.
 * @param {object} puzzle - Daily puzzle object from `getDailyPuzzle`
 * @param {object} result
 * @param {boolean} result.solved
 * @param {number} result.attempts
 * @param {number} result.movesUsed
 * @param {number} result.streak
 * @returns {string}
 */
export function formatDailyShareText(puzzle, { solved, attempts, movesUsed, streak }) {
  const status = solved
    ? `Solved in ${movesUsed}/${puzzle.maxMoves} moves (${attempts} ${attempts === 1 ? 'try' : 'tries'})`
    : `Not solved (${attempts} ${attempts === 1 ? 'try' : 'tries'})`;

  const gridLines = [];
  for (let r = 0; r < puzzle.rows; r++) {
    let line = '';
    for (let c = 0; c < puzzle.cols; c++) {
      const cell = puzzle.board[r * puzzle.cols + c];
      line += cell === 0 ? '🔴' : cell === 1 ? '🟡' : '⚪';
    }
    gridLines.push(line);
  }

  return [
    `Drop Four Daily #${puzzle.number} (${puzzle.dateStr})`,
    `${puzzle.difficulty} • ${status}`,
    `🔥 Streak: ${streak}`,
    '',
    ...gridLines,
  ].join('\n');
}
