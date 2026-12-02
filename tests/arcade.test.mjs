import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generatePuzzle as whGenerate,
  getDailyWordHunt,
  checkSelection as whCheck,
  formatShareText as whShare,
} from '../js/games/word-hunt/engine.js';

import {
  createGame as utttCreate,
  getValidMoves as utttValidMoves,
  playMove as utttPlay,
  chooseAIMove as utttAI,
} from '../js/games/ultimate-tic-tac-toe/engine.js';

import {
  TOTAL_ROUNDS,
  isValidReactionMs,
  calculateStats as rrStats,
  getDailyReflexConfig,
  compareDuelPlayers,
  formatShareText as rrShare,
} from '../js/games/reflex-rush/engine.js';

import {
  createGame as mmCreate,
  flipCard as mmFlip,
  resolveMismatch as mmResolve,
  getPublicState as mmPublicState,
  getDailyMemoryPuzzle,
} from '../js/games/memory-match/engine.js';

import { ARCADE_GAMES } from '../js/arcadeRegistry.js';
import { deleteAllData, getArcadeStats, getRecentlyPlayed } from '../js/storage.js';
import { recordArcadeResult } from '../js/progression.js';

test('Word Hunt generates valid deterministic daily puzzles and validates forward/reverse selections', () => {
  const p1 = getDailyWordHunt('2026-12-03');
  const p2 = getDailyWordHunt('2026-12-03');
  assert.deepEqual(p1, p2);
  assert.equal(p1.size, 10);
  assert.equal(p1.words.length, 8);

  const first = p1.words[0];
  const fwd = whCheck(p1, first.cells, new Set());
  assert.equal(fwd.valid, true);
  assert.equal(fwd.word, first.word);

  const rev = whCheck(p1, [...first.cells].reverse(), new Set());
  assert.equal(rev.valid, true);
  assert.equal(rev.word, first.word);

  const share = whShare(p1, { timeSec: 42, score: 680, streak: 3, foundCount: 8 });
  assert.ok(share.includes('Word Hunt'));
  assert.ok(!share.includes(first.word)); // spoiler-free

  const hard = whGenerate({ seed: 'abc', difficulty: 'hard', theme: 'Space' });
  assert.equal(hard.size, 12);
  assert.equal(hard.words.length, 10);
});

test('Ultimate Tic Tac Toe enforces activeBoard, free-choice, macro win, and valid AI moves', () => {
  const g = utttCreate();
  assert.equal(g.activeBoard, null);
  assert.equal(utttPlay(g, 0, 4), true);
  assert.equal(g.activeBoard, 4);
  assert.equal(utttPlay(g, 0, 1), false); // invalid: must play in board 4

  // Play AI vs AI to completion
  const aiGame = utttCreate();
  let steps = 0;
  while (!aiGame.winner && steps < 85) {
    const diff = aiGame.turn === 'X' ? 'hard' : 'medium';
    const mv = utttAI(aiGame, diff);
    assert.ok(mv !== null);
    assert.ok(utttValidMoves(aiGame).some((v) => v.board === mv.board && v.cell === mv.cell));
    assert.equal(utttPlay(aiGame, mv.board, mv.cell), true);
    steps++;
  }
  assert.ok(aiGame.winner === 'X' || aiGame.winner === 'O' || aiGame.winner === 'D');
});

test('Reflex Rush validates reaction bounds, daily determinism, stats, and 2P duel comparison', () => {
  assert.equal(TOTAL_ROUNDS, 5);
  assert.equal(isValidReactionMs(59), false);
  assert.equal(isValidReactionMs(245), true);
  assert.equal(isValidReactionMs(5001), false);

  const d1 = getDailyReflexConfig('2026-12-03');
  const d2 = getDailyReflexConfig('2026-12-03');
  assert.deepEqual(d1, d2);
  assert.equal(d1.delays.length, 5);

  const stats = rrStats([210, 240, 230, 220, 250], 1);
  assert.equal(stats.bestMs, 210);
  assert.equal(stats.avgMs, 230);
  assert.equal(stats.falseStarts, 1);
  assert.ok(stats.score > 0);

  const duel = compareDuelPlayers({ avgMs: 220, bestMs: 195, falseStarts: 0 }, { avgMs: 245, bestMs: 205, falseStarts: 0 });
  assert.equal(duel.winner, 1);

  const share = rrShare({ bestMs: 210, avgMs: 230, score: stats.score, isDaily: true, dateStr: '2026-12-03', streak: 2 });
  assert.ok(share.includes('Reflex Rush'));
});

test('Memory Match Duel strips hidden symbols in getPublicState and handles matching/mismatching', () => {
  const g = mmCreate({ mode: 'online', theme: 'space', difficulty: 'easy', seed: 'test-seed' });
  assert.equal(g.cards.length, 12);

  // Before any flip, ALL symbols must be null in public state
  const pub0 = mmPublicState(g);
  assert.ok(pub0.cards.every((c) => c.symbol === null));

  // Find a matching pair and a non-matching pair
  const firstSym = g.cards[0].symbol;
  const matchIdx = g.cards.findIndex((c, idx) => idx > 0 && c.symbol === firstSym);
  const mismatchIdx = g.cards.findIndex((c, idx) => idx > 0 && c.symbol !== firstSym);

  // Test mismatch + turn advance
  const f1 = mmFlip(g, 0);
  assert.equal(f1.flipped, true);
  const f2 = mmFlip(g, mismatchIdx);
  assert.equal(f2.pairResolved, true);
  assert.equal(f2.matched, false);
  const pubFlipped = mmPublicState(g);
  assert.equal(pubFlipped.cards[0].symbol, firstSym);
  assert.equal(pubFlipped.cards[mismatchIdx].symbol, g.cards[mismatchIdx].symbol);
  mmResolve(g);
  assert.equal(g.turn, 1);

  // Test match
  mmFlip(g, 0);
  const fMatch = mmFlip(g, matchIdx);
  assert.equal(fMatch.matched, true);
  assert.equal(g.scores[1], 1);

  // Daily determinism
  const dm1 = getDailyMemoryPuzzle('2026-12-03');
  const dm2 = getDailyMemoryPuzzle('2026-12-03');
  assert.deepEqual(dm1, dm2);
});

test('Arcade Registry & Shared Progression integration', () => {
  assert.equal(ARCADE_GAMES.length, 5);
  deleteAllData();

  const res = recordArcadeResult({
    gameId: 'word-hunt',
    mode: 'daily',
    result: 'win',
    xpBase: 45,
    statsPatch: { wordsFound: 8, bestTimeSec: 52, bestScore: 600 },
    dailyDateStr: '2026-12-03',
    dailyPayload: { timeSec: 52 },
  });

  assert.ok(res.xpEarned >= 45);
  assert.ok(res.newAchievements.some((a) => a.id === 'word_hunter'));
  assert.equal(getArcadeStats('word-hunt').wordsFound, 8);
  assert.equal(getArcadeStats('word-hunt').dailyStreak, 1);
  assert.ok(getRecentlyPlayed().includes('word-hunt'));

  deleteAllData();
});
