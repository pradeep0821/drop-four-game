import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, playMove, getValidColumns, validGameState } from '../js/engine.js';

test('2-player, 3-player, and 4-player board dimensions and turn switching', () => {
  const g2 = newGame(2);
  assert.equal(g2.cols, 7);
  assert.equal(g2.rows, 6);
  assert.equal(validGameState(g2), true);

  assert.equal(playMove(g2, 3), true);
  assert.equal(g2.turn, 1);
  assert.equal(playMove(g2, 3), true);
  assert.equal(g2.turn, 0);

  const g3 = newGame(3);
  assert.equal(g3.cols, 8);
  assert.equal(g3.rows, 7);
  playMove(g3, 0);
  playMove(g3, 1);
  assert.equal(g3.turn, 2);
  playMove(g3, 2);
  assert.equal(g3.turn, 0);

  const g4 = newGame(4);
  assert.equal(g4.cols, 8);
  assert.equal(g4.rows, 7);
  for (let p = 0; p < 4; p++) {
    assert.equal(g4.turn, p);
    playMove(g4, p);
  }
  assert.equal(g4.turn, 0);
});

test('Horizontal, vertical, and diagonal wins', () => {
  // Horizontal
  const h = newGame(2);
  for (let c = 0; c < 3; c++) {
    playMove(h, c);
    playMove(h, c);
  }
  playMove(h, 3);
  assert.equal(h.over, true);
  assert.equal(h.draw, false);
  assert.equal(h.turn, 0);
  assert.equal(h.win.length, 4);

  // Vertical
  const v = newGame(2);
  for (let i = 0; i < 3; i++) {
    playMove(v, 0);
    playMove(v, 1);
  }
  playMove(v, 0);
  assert.equal(v.over, true);
  assert.equal(v.turn, 0);
  assert.equal(v.win.length, 4);

  // Diagonal
  const d = newGame(2);
  // Build staircase for player 0 on (5,0), (4,1), (3,2), (2,3)
  playMove(d, 0); // P0 (5,0)
  playMove(d, 1); // P1 (5,1)
  playMove(d, 1); // P0 (4,1)
  playMove(d, 2); // P1 (5,2)
  playMove(d, 2); // P0 (4,2)
  playMove(d, 3); // P1 (5,3)
  playMove(d, 2); // P0 (3,2)
  playMove(d, 3); // P1 (4,3)
  playMove(d, 6); // P0 filler
  playMove(d, 3); // P1 (3,3)
  playMove(d, 3); // P0 (2,3) -> diagonal win!
  assert.equal(d.over, true);
  assert.equal(d.turn, 0);
  assert.ok(d.win.length >= 4);
});

test('Full column, invalid moves, and draw condition', () => {
  const g = newGame(2);
  assert.equal(playMove(g, -1), false);
  assert.equal(playMove(g, 7), false);
  assert.equal(playMove(g, 1.5), false);

  for (let r = 0; r < g.rows; r++) {
    assert.equal(playMove(g, 0), true);
  }
  assert.equal(playMove(g, 0), false);
  assert.equal(getValidColumns(g).includes(0), false);

  // Fill a 7x6 board without any 4-in-a-row to test draw
  const drawGame = newGame(2);
  // Pattern of 0 and 1 with no 4 in a row
  const pattern = [
    [0, 1, 0, 1, 0, 1, 0],
    [0, 1, 0, 1, 0, 1, 0],
    [1, 0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0, 1],
    [0, 1, 0, 1, 0, 1, 0],
    [1, 0, 1, 0, 1, 0, 1],
  ];
  drawGame.g = pattern.flat();
  drawGame.g[0] = -1; // leave top-left empty
  drawGame.mv = 41;
  drawGame.turn = 0;
  assert.equal(playMove(drawGame, 0), true);
  assert.equal(drawGame.over, true);
  assert.equal(drawGame.draw, true);
});
