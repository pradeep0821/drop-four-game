import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, playMove, getValidColumns } from '../js/engine.js';
import { chooseAIMove } from '../js/ai.js';
import { getUTCDateString, getDailyPuzzle, formatDailyShareText } from '../js/daily.js';
import { getLevelInfo, calculateMatchXP, recordMatchOutcome, recordDailyOutcome } from '../js/progression.js';
import { deleteAllData, getStats } from '../js/storage.js';

test('AI chooses immediate winning move and blocks opponent win on Medium/Hard', () => {
  const g = newGame(2);
  // Player 0 has 3 in a row horizontally at bottom (cols 0,1,2)
  playMove(g, 0); // P0
  playMove(g, 6); // P1
  playMove(g, 1); // P0
  playMove(g, 6); // P1
  playMove(g, 2); // P0 -> now P1 must block col 3!

  const blockCol = chooseAIMove(g, 'hard');
  assert.equal(blockCol, 3);

  // Now test AI taking an immediate win
  const gWin = newGame(2);
  playMove(gWin, 6); // P0
  playMove(gWin, 0); // P1
  playMove(gWin, 6); // P0
  playMove(gWin, 1); // P1
  playMove(gWin, 5); // P0
  playMove(gWin, 2); // P1
  playMove(gWin, 5); // P0 -> P1 can win at col 3
  const winCol = chooseAIMove(gWin, 'medium');
  assert.equal(winCol, 3);
});

test('AI returns valid moves for 4-player 8x7 boards', () => {
  const g4 = newGame(4);
  playMove(g4, 3);
  for (const diff of ['easy', 'medium', 'hard']) {
    const c = chooseAIMove(g4, diff);
    assert.ok(getValidColumns(g4).includes(c));
  }
});

test('Daily Drop generates deterministic, valid, solvable UTC puzzles', () => {
  const dateStr = getUTCDateString(new Date('2026-12-03T12:00:00Z'));
  assert.equal(dateStr, '2026-12-03');

  const p1 = getDailyPuzzle('2026-12-03');
  const p2 = getDailyPuzzle('2026-12-03');
  assert.deepEqual(p1, p2);
  assert.equal(p1.cols, 7);
  assert.equal(p1.rows, 6);
  assert.ok(p1.solutionCols.length > 0);

  const share = formatDailyShareText(p1, { solved: true, attempts: 1, movesUsed: 1, streak: 4 });
  assert.ok(share.includes('Drop Four'));
  assert.ok(share.includes('4'));
});

test('Progression XP, levels, streaks, and achievements', () => {
  deleteAllData();
  const lvl1 = getLevelInfo(0);
  assert.equal(lvl1.level, 1);

  const xpWinHard = calculateMatchXP({ mode: 'ai', result: 'win', difficulty: 'hard', playerCount: 2, moves: 15 });
  assert.ok(xpWinHard > 50);

  const out = recordMatchOutcome({ mode: 'ai', result: 'win', difficulty: 'hard', playerCount: 2, moves: 15 });
  assert.ok(out.xpEarned > 0);
  assert.ok(out.newAchievements.some((a) => a.id === 'first_win'));
  assert.ok(out.newAchievements.some((a) => a.id === 'ai_hard_win'));

  const dailyOut = recordDailyOutcome({ dateStr: '2026-12-03', movesUsed: 1, attempts: 1, timeSec: 5 });
  assert.equal(dailyOut.streak, 1);
  assert.equal(getStats().dailyCompleted, 1);

  deleteAllData();
});
