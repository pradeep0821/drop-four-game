/**
 * Pure, zero-dependency Drop Four game engine.
 * Works in both modern browsers and Node.js.
 */

export const COLORS = ['#ff4d6d', '#3a86ff', '#12b886', '#ffb703'];
export const NAMES = ['Red', 'Blue', 'Green', 'Gold'];

const WIN_DIRECTIONS = [
  [0, 1],  // horizontal
  [1, 0],  // vertical
  [1, 1],  // diagonal down-right
  [1, -1], // diagonal down-left
];

/**
 * Creates a new Drop Four game state.
 * 2 players => 7x6; 3-4 players => 8x7.
 * @param {number} n - Number of players (2-4)
 * @returns {object} Initial game state
 */
export function newGame(n) {
  if (!Number.isInteger(n) || n < 2 || n > 4) {
    throw new RangeError(`Invalid player count: ${n}. Expected integer 2-4.`);
  }
  const cols = n > 2 ? 8 : 7;
  const rows = n > 2 ? 7 : 6;
  return {
    n,
    cols,
    rows,
    g: Array(cols * rows).fill(-1),
    turn: 0,
    win: null,
    last: -1,
    over: false,
    draw: false,
    alone: false,
    started: true,
    mv: 0,
    gone: [],
    history: [],
  };
}

/**
 * Deep clones a game state object.
 * @param {object} s - Game state
 * @returns {object} Cloned game state
 */
export function cloneState(s) {
  return {
    ...s,
    g: s.g.slice(),
    win: Array.isArray(s.win) ? s.win.slice() : null,
    gone: Array.isArray(s.gone) ? s.gone.slice() : [],
    history: Array.isArray(s.history) ? s.history.map((m) => ({ ...m })) : [],
  };
}

/**
 * Returns the lowest empty row index in column `c`, or -1 if full/invalid.
 * Row 0 is the top row; row `rows - 1` is the bottom row.
 * @param {object} s - Game state
 * @param {number} c - Column index
 * @returns {number} Row index or -1
 */
export function getDropRow(s, c) {
  if (!s || !Number.isInteger(c) || c < 0 || c >= s.cols) {
    return -1;
  }
  for (let r = s.rows - 1; r >= 0; r--) {
    if (s.g[r * s.cols + c] < 0) {
      return r;
    }
  }
  return -1;
}

/**
 * Returns an array of playable column indices.
 * @param {object} s - Game state
 * @returns {number[]} Playable column indices
 */
export function getValidColumns(s) {
  if (!s || s.over) return [];
  const cols = [];
  for (let c = 0; c < s.cols; c++) {
    if (s.g[c] < 0) {
      cols.push(c);
    }
  }
  return cols;
}

/**
 * Advances `s.turn` to the next active player not in `s.gone`.
 * @param {object} s - Game state
 */
export function advTurn(s) {
  for (let k = 0; k < s.n; k++) {
    s.turn = (s.turn + 1) % s.n;
    if (!s.gone.includes(s.turn)) {
      return;
    }
  }
}

/**
 * Checks horizontal, vertical, and both diagonals from `(r, c)`.
 * Returns an array of winning cell indices (length >= 4) or `null`.
 * @param {object} s - Game state
 * @param {number} r - Row index
 * @param {number} c - Column index
 * @returns {number[]|null} Winning cell indices or null
 */
export function checkWin(s, r, c) {
  if (!s || r < 0 || r >= s.rows || c < 0 || c >= s.cols) {
    return null;
  }
  const p = s.g[r * s.cols + c];
  if (p < 0) return null;

  for (const [dr, dc] of WIN_DIRECTIONS) {
    const cells = [[r, c]];
    for (const dir of [-1, 1]) {
      let rr = r + dr * dir;
      let cc = c + dc * dir;
      while (
        rr >= 0 &&
        rr < s.rows &&
        cc >= 0 &&
        cc < s.cols &&
        s.g[rr * s.cols + cc] === p
      ) {
        cells.push([rr, cc]);
        rr += dr * dir;
        cc += dc * dir;
      }
    }
    if (cells.length >= 4) {
      return cells.map(([row, col]) => row * s.cols + col);
    }
  }
  return null;
}

/**
 * Plays a move in column `c` for the current player (`s.turn`).
 * Mutates `s` in place.
 * @param {object} s - Game state
 * @param {number} c - Column index
 * @returns {boolean} True if move was valid and applied, false otherwise
 */
export function playMove(s, c) {
  if (!s || s.over || !Number.isInteger(c) || c < 0 || c >= s.cols) {
    return false;
  }
  const r = getDropRow(s, c);
  if (r < 0) return false;

  const p = s.turn;
  const i = r * s.cols + c;
  s.g[i] = p;
  s.last = i;
  s.mv++;

  if (Array.isArray(s.history)) {
    s.history.push({ p, c, r, i });
  }

  const w = checkWin(s, r, c);
  if (w) {
    s.win = w;
    s.over = true;
  } else if (s.g.every((cell) => cell >= 0)) {
    s.over = true;
    s.draw = true;
  } else {
    advTurn(s);
  }

  return true;
}

/**
 * Validates all fields, bounds, array lengths, and types of a game state.
 * @param {unknown} s - Candidate game state
 * @returns {boolean} True if valid
 */
export function validGameState(s) {
  if (!s || typeof s !== 'object') return false;
  if (!Number.isInteger(s.n) || s.n < 2 || s.n > 4) return false;
  if (!Number.isInteger(s.cols) || !Number.isInteger(s.rows)) return false;

  const expectedCols = s.n > 2 ? 8 : 7;
  const expectedRows = s.n > 2 ? 7 : 6;
  if (s.cols !== expectedCols || s.rows !== expectedRows) return false;

  if (!Array.isArray(s.g) || s.g.length !== s.cols * s.rows) return false;
  if (!s.g.every((v) => Number.isInteger(v) && v >= -1 && v < s.n)) return false;

  if (!Number.isInteger(s.turn) || s.turn < 0 || s.turn >= s.n) return false;
  if (!Number.isInteger(s.mv) || s.mv < 0) return false;
  if (!Number.isInteger(s.last) || s.last < -1 || s.last >= s.g.length) return false;

  if (!Array.isArray(s.gone) || !s.gone.every((v) => Number.isInteger(v) && v >= 0 && v < s.n)) {
    return false;
  }

  if (
    s.win !== null &&
    (!Array.isArray(s.win) ||
      s.win.length < 4 ||
      !s.win.every((v) => Number.isInteger(v) && v >= 0 && v < s.g.length))
  ) {
    return false;
  }

  if (
    typeof s.over !== 'boolean' ||
    typeof s.draw !== 'boolean' ||
    typeof s.alone !== 'boolean' ||
    typeof s.started !== 'boolean'
  ) {
    return false;
  }

  if (s.history !== undefined) {
    if (!Array.isArray(s.history)) return false;
    for (const m of s.history) {
      if (
        !m ||
        typeof m !== 'object' ||
        !Number.isInteger(m.p) ||
        m.p < 0 ||
        m.p >= s.n ||
        !Number.isInteger(m.c) ||
        m.c < 0 ||
        m.c >= s.cols ||
        !Number.isInteger(m.r) ||
        m.r < 0 ||
        m.r >= s.rows ||
        !Number.isInteger(m.i) ||
        m.i !== m.r * s.cols + m.c
      ) {
        return false;
      }
    }
  }

  return true;
}
