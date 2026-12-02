/**
 * Pure Ultimate Tic Tac Toe game engine & AI (Node-compatible ES module).
 */

export const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

const POS_WEIGHTS = [1.15, 0.9, 1.15, 0.9, 1.4, 0.9, 1.15, 0.9, 1.15];

/**
 * Create a fresh Ultimate Tic Tac Toe game state.
 */
export function createGame() {
  return {
    boards: Array.from({ length: 9 }, () => Array(9).fill(null)),
    macro: Array(9).fill(null),
    turn: 'X',
    activeBoard: null,
    winner: null,
    winLine: null,
    moves: []
  };
}

/**
 * Deep-clone a game state.
 */
export function cloneGame(state) {
  return {
    boards: state.boards.map((b) => b.slice()),
    macro: state.macro.slice(),
    turn: state.turn,
    activeBoard: state.activeBoard,
    winner: state.winner,
    winLine: state.winLine ? state.winLine.slice() : null,
    moves: state.moves.slice()
  };
}

/**
 * Find a 3-in-a-row winning line for a given player on a 9-cell array.
 * Returns the [a, b, c] indices or null.
 */
export function findWinLine(cells, player) {
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    if (cells[a] === player && cells[b] === player && cells[c] === player) {
      return [a, b, c];
    }
  }
  return null;
}

/**
 * Check if a 9-cell board is completely filled (no nulls).
 */
function isBoardFull(cells) {
  for (let i = 0; i < 9; i++) {
    if (cells[i] === null) return false;
  }
  return true;
}

/**
 * Return all valid { board, cell } moves for the current state.
 */
export function getValidMoves(state) {
  if (!state || state.winner !== null) return [];

  const moves = [];
  const forced =
    state.activeBoard !== null &&
    Number.isInteger(state.activeBoard) &&
    state.activeBoard >= 0 &&
    state.activeBoard <= 8 &&
    state.macro[state.activeBoard] === null;

  if (forced) {
    const b = state.activeBoard;
    const board = state.boards[b];
    for (let c = 0; c < 9; c++) {
      if (board[c] === null) moves.push({ board: b, cell: c });
    }
    return moves;
  }

  for (let b = 0; b < 9; b++) {
    if (state.macro[b] !== null) continue;
    const board = state.boards[b];
    for (let c = 0; c < 9; c++) {
      if (board[c] === null) moves.push({ board: b, cell: c });
    }
  }
  return moves;
}

/**
 * Validate and apply a move to `state` in place.
 * Returns true if the move was valid and applied, false otherwise.
 */
export function playMove(state, boardIdx, cellIdx) {
  if (!state || state.winner !== null) return false;
  if (!Number.isInteger(boardIdx) || boardIdx < 0 || boardIdx > 8) return false;
  if (!Number.isInteger(cellIdx) || cellIdx < 0 || cellIdx > 8) return false;

  const forced =
    state.activeBoard !== null &&
    state.macro[state.activeBoard] === null;
  if (forced && boardIdx !== state.activeBoard) return false;
  if (state.macro[boardIdx] !== null) return false;
  if (state.boards[boardIdx][cellIdx] !== null) return false;

  const player = state.turn;
  const board = state.boards[boardIdx];
  board[cellIdx] = player;

  let macroClaimed = null;
  if (findWinLine(board, player)) {
    state.macro[boardIdx] = player;
    macroClaimed = player;
  } else if (isBoardFull(board)) {
    state.macro[boardIdx] = 'D';
    macroClaimed = 'D';
  }

  const macroWin = findWinLine(state.macro, player);
  if (macroWin) {
    state.winner = player;
    state.winLine = macroWin;
    state.activeBoard = null;
  } else if (isBoardFull(state.macro)) {
    state.winner = 'D';
    state.winLine = null;
    state.activeBoard = null;
  } else {
    state.activeBoard = state.macro[cellIdx] === null ? cellIdx : null;
    state.turn = player === 'X' ? 'O' : 'X';
  }

  state.moves.push({
    player,
    board: boardIdx,
    cell: cellIdx,
    claimed: macroClaimed
  });

  return true;
}

/**
 * Check if playing `cellIdx` on `board` would immediately win that small board for `player`.
 */
function wouldWinSmallBoard(board, cellIdx, player) {
  if (board[cellIdx] !== null) return false;
  board[cellIdx] = player;
  const won = findWinLine(board, player) !== null;
  board[cellIdx] = null;
  return won;
}

/**
 * Count how many immediate winning cells `player` has on `board`.
 */
function countImmediateWins(board, player) {
  let count = 0;
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let pCount = 0;
    let emptyCount = 0;
    if (board[a] === player) pCount++;
    else if (board[a] === null) emptyCount++;
    if (board[b] === player) pCount++;
    else if (board[b] === null) emptyCount++;
    if (board[c] === player) pCount++;
    else if (board[c] === null) emptyCount++;
    if (pCount === 2 && emptyCount === 1) count++;
  }
  return count;
}

/**
 * Heuristic evaluation of `state` from `aiPlayer`'s perspective.
 */
function evaluateState(state, aiPlayer) {
  const opp = aiPlayer === 'X' ? 'O' : 'X';

  if (state.winner === aiPlayer) return 100000;
  if (state.winner === opp) return -100000;
  if (state.winner === 'D') return 0;

  let score = 0;

  // Macro claimed boards
  for (let b = 0; b < 9; b++) {
    const m = state.macro[b];
    if (m === aiPlayer) {
      score += 120 * POS_WEIGHTS[b];
    } else if (m === opp) {
      score -= 120 * POS_WEIGHTS[b];
    } else if (m === null) {
      // Micro board potential
      const board = state.boards[b];
      const w = POS_WEIGHTS[b];
      for (let i = 0; i < WIN_LINES.length; i++) {
        const [x, y, z] = WIN_LINES[i];
        let aiC = 0;
        let oppC = 0;
        if (board[x] === aiPlayer) aiC++;
        else if (board[x] === opp) oppC++;
        if (board[y] === aiPlayer) aiC++;
        else if (board[y] === opp) oppC++;
        if (board[z] === aiPlayer) aiC++;
        else if (board[z] === opp) oppC++;

        if (aiC > 0 && oppC === 0) {
          score += (aiC === 2 ? 15 : 3) * w;
        } else if (oppC > 0 && aiC === 0) {
          score -= (oppC === 2 ? 15 : 3) * w;
        }
      }
      if (board[4] === aiPlayer) score += 4 * w;
      else if (board[4] === opp) score -= 4 * w;
    }
  }

  // Macro line threats
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let aiC = 0;
    let oppC = 0;
    let dC = 0;
    for (const idx of [a, b, c]) {
      const v = state.macro[idx];
      if (v === aiPlayer) aiC++;
      else if (v === opp) oppC++;
      else if (v === 'D') dC++;
    }
    if (dC === 0) {
      if (aiC > 0 && oppC === 0) {
        score += aiC === 2 ? 175 : 28;
      } else if (oppC > 0 && aiC === 0) {
        score -= oppC === 2 ? 185 : 28;
      }
    }
  }

  // Free-choice tempo
  if (state.activeBoard === null) {
    score += state.turn === aiPlayer ? 22 : -22;
  }

  return score;
}

/**
 * Score a move quickly for move ordering or medium AI.
 */
function scoreMoveHeuristic(state, move, player) {
  const opp = player === 'X' ? 'O' : 'X';
  const board = state.boards[move.board];
  let s = POS_WEIGHTS[move.cell] * 4 + POS_WEIGHTS[move.board] * 2;

  // Immediate small-board win?
  const winsSmall = wouldWinSmallBoard(board, move.cell, player);
  if (winsSmall) {
    s += 140 * POS_WEIGHTS[move.board];
    // Check if that wins the macro!
    const prevMacro = state.macro[move.board];
    state.macro[move.board] = player;
    const winsMacro = findWinLine(state.macro, player) !== null;
    state.macro[move.board] = prevMacro;
    if (winsMacro) return 100000;
  }

  // Blocks opponent's small-board win?
  if (wouldWinSmallBoard(board, move.cell, opp)) {
    s += 85 * POS_WEIGHTS[move.board];
  }

  // Evaluate where we send the opponent
  const targetIsSelfAndJustCompleted =
    move.cell === move.board && (winsSmall || board.filter((v) => v === null).length === 1);
  const sendsToFreeChoice =
    state.macro[move.cell] !== null || targetIsSelfAndJustCompleted;

  if (sendsToFreeChoice) {
    s -= 95;
  } else {
    // Check if opponent has immediate wins in target board
    const targetBoard = state.boards[move.cell];
    const oppThreats = countImmediateWins(targetBoard, opp);
    if (oppThreats > 0) {
      s -= 70 * oppThreats;
      // Even worse if winning that board wins macro for opponent
      const prev = state.macro[move.cell];
      state.macro[move.cell] = opp;
      if (findWinLine(state.macro, opp) !== null) {
        s -= 500;
      }
      state.macro[move.cell] = prev;
    }
  }

  return s;
}

/**
 * Fast, lightweight move application & undo for minimax search.
 */
function makeSearchMove(state, boardIdx, cellIdx) {
  const player = state.turn;
  const prevMacro = state.macro[boardIdx];
  const prevActive = state.activeBoard;
  const prevWinner = state.winner;
  const prevTurn = state.turn;

  const board = state.boards[boardIdx];
  board[cellIdx] = player;

  if (findWinLine(board, player)) {
    state.macro[boardIdx] = player;
  } else if (isBoardFull(board)) {
    state.macro[boardIdx] = 'D';
  }

  if (findWinLine(state.macro, player)) {
    state.winner = player;
    state.activeBoard = null;
  } else if (isBoardFull(state.macro)) {
    state.winner = 'D';
    state.activeBoard = null;
  } else {
    state.activeBoard = state.macro[cellIdx] === null ? cellIdx : null;
    state.turn = player === 'X' ? 'O' : 'X';
  }

  return { prevMacro, prevActive, prevWinner, prevTurn };
}

function undoSearchMove(state, boardIdx, cellIdx, undo) {
  state.boards[boardIdx][cellIdx] = null;
  state.macro[boardIdx] = undo.prevMacro;
  state.activeBoard = undo.prevActive;
  state.winner = undo.prevWinner;
  state.turn = undo.prevTurn;
}

/**
 * Choose an AI move for `state` at the given difficulty ('easy' | 'medium' | 'hard').
 * Returns { board, cell } or null if no valid moves exist.
 */
export function chooseAIMove(state, difficulty = 'medium') {
  const valid = getValidMoves(state);
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0];

  const aiPlayer = state.turn;

  if (difficulty === 'easy') {
    // Occasional immediate small-board win (55% chance), otherwise random
    if (Math.random() < 0.55) {
      const wins = valid.filter((m) =>
        wouldWinSmallBoard(state.boards[m.board], m.cell, aiPlayer)
      );
      if (wins.length > 0) {
        return wins[Math.floor(Math.random() * wins.length)];
      }
    }
    return valid[Math.floor(Math.random() * valid.length)];
  }

  if (difficulty === 'medium') {
    let bestScore = -Infinity;
    let bestMoves = [];
    for (let i = 0; i < valid.length; i++) {
      const m = valid[i];
      const sc = scoreMoveHeuristic(state, m, aiPlayer);
      if (sc > bestScore) {
        bestScore = sc;
        bestMoves = [m];
      } else if (sc === bestScore) {
        bestMoves.push(m);
      }
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  // Hard: Iterative-deepening Minimax with Alpha-Beta pruning and strict <65ms time budget
  const searchState = cloneGame(state);
  const startTime = Date.now();
  const TIME_BUDGET_MS = 58;
  let nodes = 0;
  let timedOut = false;

  // Order root moves once
  const rootMoves = valid
    .map((m) => ({ move: m, order: scoreMoveHeuristic(searchState, m, aiPlayer) }))
    .sort((a, b) => b.order - a.order)
    .map((x) => x.move);

  // If there's an immediate macro win, take it immediately
  if (scoreMoveHeuristic(searchState, rootMoves[0], aiPlayer) >= 90000) {
    return rootMoves[0];
  }

  function alphabeta(depth, alpha, beta, maximizing) {
    if ((++nodes & 127) === 0) {
      if (Date.now() - startTime >= TIME_BUDGET_MS) {
        timedOut = true;
        return 0;
      }
    }

    if (searchState.winner !== null) {
      if (searchState.winner === aiPlayer) return 100000 + depth;
      if (searchState.winner === 'D') return 0;
      return -100000 - depth;
    }

    if (depth === 0) {
      return evaluateState(searchState, aiPlayer);
    }

    const moves = getValidMoves(searchState);
    if (moves.length === 0) return evaluateState(searchState, aiPlayer);

    // Lightweight move ordering for interior nodes when branching is moderate
    if (moves.length > 1 && depth >= 2) {
      const p = searchState.turn;
      moves.sort((a, b) => {
        const wa = wouldWinSmallBoard(searchState.boards[a.board], a.cell, p) ? 1 : 0;
        const wb = wouldWinSmallBoard(searchState.boards[b.board], b.cell, p) ? 1 : 0;
        if (wa !== wb) return wb - wa;
        return POS_WEIGHTS[b.cell] - POS_WEIGHTS[a.cell];
      });
    }

    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const undo = makeSearchMove(searchState, m.board, m.cell);
        const val = alphabeta(depth - 1, alpha, beta, false);
        undoSearchMove(searchState, m.board, m.cell, undo);
        if (timedOut) return 0;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const undo = makeSearchMove(searchState, m.board, m.cell);
        const val = alphabeta(depth - 1, alpha, beta, true);
        undoSearchMove(searchState, m.board, m.cell, undo);
        if (timedOut) return 0;
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
  }

  let bestMove = rootMoves[0];
  const maxDepth = rootMoves.length > 20 ? 4 : 6;

  for (let depth = 2; depth <= maxDepth; depth++) {
    let depthBestMove = rootMoves[0];
    let depthBestVal = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (let i = 0; i < rootMoves.length; i++) {
      const m = rootMoves[i];
      const undo = makeSearchMove(searchState, m.board, m.cell);
      const val = alphabeta(depth - 1, alpha, beta, false);
      undoSearchMove(searchState, m.board, m.cell, undo);
      if (timedOut) break;
      if (val > depthBestVal) {
        depthBestVal = val;
        depthBestMove = m;
      }
      if (val > alpha) alpha = val;
    }

    if (timedOut) break;
    bestMove = depthBestMove;
    if (depthBestVal >= 90000) break;
  }

  return bestMove;
}
