/**
 * Pure, zero-dependency Drop Four AI module.
 * Supports 'easy', 'medium', and 'hard' difficulties for 2-4 players.
 */

import { getDropRow, getValidColumns, playMove, cloneState, checkWin } from './engine.js';

const WIN_SCORE = 1_000_000;
const MAX_TT_SIZE = 40_000;

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/**
 * Returns active player indices (not in `s.gone`).
 * @param {object} s - Game state
 * @returns {number[]}
 */
function getActivePlayers(s) {
  const active = [];
  for (let p = 0; p < s.n; p++) {
    if (!s.gone.includes(p)) active.push(p);
  }
  return active;
}

/**
 * Returns playable columns ordered from center outward.
 * @param {object} s - Game state
 * @returns {number[]}
 */
function getCenterOrderedCols(s) {
  const valid = getValidColumns(s);
  const center = (s.cols - 1) / 2;
  return valid.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
}

/**
 * Finds a column where `player` wins immediately, or null.
 * @param {object} s - Game state
 * @param {number} player - Player index
 * @param {number[]} cols - Candidate columns
 * @returns {number|null}
 */
function findImmediateWinCol(s, player, cols) {
  for (const c of cols) {
    const r = getDropRow(s, c);
    if (r < 0) continue;
    const idx = r * s.cols + c;
    s.g[idx] = player;
    const won = checkWin(s, r, c) !== null;
    s.g[idx] = -1;
    if (won) return c;
  }
  return null;
}

/**
 * Counts how many distinct columns give `player` an immediate win on the current board.
 * @param {object} s - Game state
 * @param {number} player - Player index
 * @returns {number}
 */
function countImmediateThreats(s, player) {
  let threats = 0;
  for (let c = 0; c < s.cols; c++) {
    const r = getDropRow(s, c);
    if (r < 0) continue;
    const idx = r * s.cols + c;
    s.g[idx] = player;
    if (checkWin(s, r, c) !== null) threats++;
    s.g[idx] = -1;
  }
  return threats;
}

/**
 * Finds a column that creates a double threat (>= 2 immediate winning moves) for `player`.
 * @param {object} s - Game state
 * @param {number} player - Player index
 * @param {number[]} cols - Candidate columns
 * @returns {number|null}
 */
function findForkCol(s, player, cols) {
  for (const c of cols) {
    const r = getDropRow(s, c);
    if (r < 0) continue;
    const idx = r * s.cols + c;
    s.g[idx] = player;
    const threats = countImmediateThreats(s, player);
    s.g[idx] = -1;
    if (threats >= 2) return c;
  }
  return null;
}

/**
 * Evaluates all 4-cell windows and center control for `aiPlayer` vs active opponents.
 * @param {object} s - Game state
 * @param {number} aiPlayer - Maximizing player index
 * @param {boolean} strong - Enables fork/double-threat and stronger positional weights
 * @returns {number} Heuristic score
 */
function evaluateBoard(s, aiPlayer, strong = false) {
  const { cols, rows, g } = s;
  const centerCol = Math.floor(cols / 2);
  let score = 0;

  // Center column control
  const centerWeight = strong ? 6 : 4;
  for (let r = 0; r < rows; r++) {
    const p = g[r * cols + centerCol];
    if (p === aiPlayer) score += centerWeight;
    else if (p >= 0) score -= centerWeight - 1;
  }

  // Adjacent-to-center positional bonus for strong evaluation
  if (strong) {
    for (let c = 0; c < cols; c++) {
      const dist = Math.abs(c - (cols - 1) / 2);
      const colBonus = Math.max(0, 3 - Math.floor(dist));
      if (colBonus === 0) continue;
      for (let r = 0; r < rows; r++) {
        const p = g[r * cols + c];
        if (p === aiPlayer) score += colBonus;
        else if (p >= 0) score -= colBonus;
      }
    }
  }

  // Score every 4-cell window across the board
  const oppCounts = new Int8Array(s.n);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const [dr, dc] of DIRECTIONS) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (er < 0 || er >= rows || ec < 0 || ec >= cols) continue;

        let aiCount = 0;
        let emptyCount = 0;
        let oppMaxCount = 0;
        let mixed = false;
        oppCounts.fill(0);

        for (let k = 0; k < 4; k++) {
          const cell = g[(r + dr * k) * cols + (c + dc * k)];
          if (cell < 0) {
            emptyCount++;
          } else if (cell === aiPlayer) {
            aiCount++;
          } else {
            oppCounts[cell]++;
            if (oppCounts[cell] > oppMaxCount) oppMaxCount = oppCounts[cell];
          }
        }

        // Window is open for AI if no opponent discs are in it
        if (aiCount > 0 && oppMaxCount === 0) {
          if (aiCount === 4) score += 10000;
          else if (aiCount === 3 && emptyCount === 1) score += strong ? 45 : 30;
          else if (aiCount === 2 && emptyCount === 2) score += strong ? 8 : 5;
        } else if (aiCount === 0 && oppMaxCount > 0) {
          // Check if single opponent owns all discs in this window
          for (let p = 0; p < s.n; p++) {
            if (p !== aiPlayer && oppCounts[p] > 0 && oppCounts[p] < oppMaxCount) {
              mixed = true;
              break;
            }
          }
          if (!mixed && oppMaxCount + emptyCount === 4) {
            if (oppMaxCount === 4) score -= 10000;
            else if (oppMaxCount === 3 && emptyCount === 1) score -= strong ? 55 : 36;
            else if (oppMaxCount === 2 && emptyCount === 2) score -= strong ? 9 : 6;
          }
        }
      }
    }
  }

  if (strong) {
    const aiThreats = countImmediateThreats(s, aiPlayer);
    if (aiThreats >= 2) score += 250 * aiThreats;
    for (let p = 0; p < s.n; p++) {
      if (p === aiPlayer || s.gone.includes(p)) continue;
      const oppThreats = countImmediateThreats(s, p);
      if (oppThreats >= 2) score -= 300 * oppThreats;
    }
  }

  return score;
}

/**
 * Advances turn to next active player without mutating `s.gone`.
 * @param {object} s - Game state
 * @returns {number} Next player index
 */
function nextActiveTurn(s) {
  let t = s.turn;
  for (let k = 0; k < s.n; k++) {
    t = (t + 1) % s.n;
    if (!s.gone.includes(t)) return t;
  }
  return t;
}

/**
 * Alpha-beta Minimax search (paranoid model for 3-4 players).
 * @param {object} s - Mutable cloned game state
 * @param {number} depth - Remaining ply depth
 * @param {number} alpha - Alpha bound
 * @param {number} beta - Beta bound
 * @param {number} aiPlayer - Maximizing player index
 * @param {object} opts - Search options { strong, tt, deadline }
 * @returns {{ score: number, col: number|null }}
 */
function minimax(s, depth, alpha, beta, aiPlayer, opts) {
  const { strong, tt, deadline } = opts;
  const cols = getCenterOrderedCols(s);

  if (cols.length === 0) {
    return { score: 0, col: null };
  }
  if (depth === 0 || Date.now() > deadline) {
    return { score: evaluateBoard(s, aiPlayer, strong), col: cols[0] };
  }

  const ttKey = tt ? `${s.turn}:${s.g.join(',')}` : null;
  let ttBestCol = null;
  if (tt) {
    const entry = tt.get(ttKey);
    if (entry && entry.depth >= depth) {
      if (entry.flag === TT_EXACT) return { score: entry.score, col: entry.bestCol };
      if (entry.flag === TT_LOWER) alpha = Math.max(alpha, entry.score);
      else if (entry.flag === TT_UPPER) beta = Math.min(beta, entry.score);
      if (alpha >= beta) return { score: entry.score, col: entry.bestCol };
    }
    if (entry) ttBestCol = entry.bestCol;
  }

  // Order TT best move first if valid
  if (ttBestCol !== null) {
    const idx = cols.indexOf(ttBestCol);
    if (idx > 0) {
      cols.splice(idx, 1);
      cols.unshift(ttBestCol);
    }
  }

  const isMax = s.turn === aiPlayer;
  const origAlpha = alpha;
  const origBeta = beta;
  let bestCol = cols[0];
  let bestScore = isMax ? -Infinity : Infinity;

  const prevTurn = s.turn;

  for (const c of cols) {
    const r = getDropRow(s, c);
    if (r < 0) continue;
    const cellIdx = r * s.cols + c;

    s.g[cellIdx] = prevTurn;
    const won = checkWin(s, r, c) !== null;

    let score;
    if (won) {
      score = prevTurn === aiPlayer ? WIN_SCORE + depth : -(WIN_SCORE + depth);
    } else {
      s.turn = nextActiveTurn(s);
      score = minimax(s, depth - 1, alpha, beta, aiPlayer, opts).score;
    }

    // Undo move
    s.g[cellIdx] = -1;
    s.turn = prevTurn;

    if (isMax) {
      if (score > bestScore) {
        bestScore = score;
        bestCol = c;
      }
      if (bestScore > alpha) alpha = bestScore;
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestCol = c;
      }
      if (bestScore < beta) beta = bestScore;
    }

    if (alpha >= beta) break;
  }

  if (tt) {
    if (tt.size >= MAX_TT_SIZE) tt.clear();
    let flag = TT_EXACT;
    if (bestScore <= origAlpha) flag = TT_UPPER;
    else if (bestScore >= origBeta) flag = TT_LOWER;
    tt.set(ttKey, { depth, score: bestScore, flag, bestCol });
  }

  return { score: bestScore, col: bestCol };
}

/**
 * Chooses an easy move: 65% win, 45% block, otherwise center-weighted random.
 * @param {object} s - Cloned game state
 * @param {number[]} orderedCols - Center-ordered valid columns
 * @returns {number}
 */
function chooseEasyMove(s, orderedCols) {
  const aiPlayer = s.turn;
  const winCol = findImmediateWinCol(s, aiPlayer, orderedCols);
  if (winCol !== null && Math.random() < 0.65) {
    return winCol;
  }

  const activeOpps = getActivePlayers(s).filter((p) => p !== aiPlayer);
  for (const opp of activeOpps) {
    const blockCol = findImmediateWinCol(s, opp, orderedCols);
    if (blockCol !== null && Math.random() < 0.45) {
      return blockCol;
    }
  }

  const center = (s.cols - 1) / 2;
  const weights = orderedCols.map((c) => Math.max(1, s.cols - Math.abs(c - center) * 1.5));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < orderedCols.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return orderedCols[i];
  }
  return orderedCols[0];
}

/**
 * Chooses a column for the current player (`state.turn`) using the requested difficulty.
 * @param {object} state - Current Drop Four game state
 * @param {'easy'|'medium'|'hard'} [difficulty='medium'] - AI difficulty
 * @returns {number|null} Valid column index, or null if no legal moves
 */
export function chooseAIMove(state, difficulty = 'medium') {
  if (!state || state.over) return null;
  const orderedCols = getCenterOrderedCols(state);
  if (orderedCols.length === 0) return null;
  if (orderedCols.length === 1) return orderedCols[0];

  const s = cloneState(state);
  const aiPlayer = s.turn;

  if (difficulty === 'easy') {
    return chooseEasyMove(s, orderedCols);
  }

  // Medium & Hard: always take immediate win
  const winCol = findImmediateWinCol(s, aiPlayer, orderedCols);
  if (winCol !== null) return winCol;

  // Always block immediate opponent win (check in turn order starting from next player)
  const active = getActivePlayers(s);
  const startIdx = active.indexOf(aiPlayer);
  for (let offset = 1; offset < active.length; offset++) {
    const opp = active[(startIdx + offset) % active.length];
    const blockCol = findImmediateWinCol(s, opp, orderedCols);
    if (blockCol !== null) return blockCol;
  }

  const isHard = difficulty === 'hard';
  if (isHard) {
    // Immediate double-threat / fork creation
    const forkCol = findForkCol(s, aiPlayer, orderedCols);
    if (forkCol !== null) {
      // Verify it doesn't hand an immediate win to the next opponent
      const testState = cloneState(s);
      if (playMove(testState, forkCol) && !testState.over) {
        const nextOppWin = findImmediateWinCol(testState, testState.turn, getCenterOrderedCols(testState));
        if (nextOppWin === null) return forkCol;
      }
    }
  }

  const depth = isHard ? (s.cols === 7 ? 6 : 4) : 4;
  const tt = isHard ? new Map() : null;
  const deadline = Date.now() + 130;

  const { col } = minimax(s, depth, -Infinity, Infinity, aiPlayer, {
    strong: isHard,
    tt,
    deadline,
  });

  return col !== null && orderedCols.includes(col) ? col : orderedCols[0];
}
