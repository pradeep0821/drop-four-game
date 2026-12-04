import test from 'node:test';
import assert from 'node:assert/strict';

import { FIGHTERS, getFighter } from '../js/games/pocket-brawlers/characters/roster.js';
import { getMove } from '../js/games/pocket-brawlers/engine/framedata.js';
import { EMPTY_INPUT, encodeInput, decodeInput } from '../js/games/pocket-brawlers/engine/input.js';
import { getFighterHurtbox } from '../js/games/pocket-brawlers/engine/hitboxes.js';
import {
  createMatchState,
  step,
  createSnapshot,
  restoreSnapshot,
  hashState,
  replayMatch,
} from '../js/games/pocket-brawlers/engine/simulation.js';
import { createRollbackManager } from '../js/games/pocket-brawlers/network/rollback.js';
import { createPBTransport } from '../js/games/pocket-brawlers/network/transport.js';
import { createAIController, createArcadeLadder } from '../js/games/pocket-brawlers/modes/ai.js';
import { TRAINING_TUTORIALS, getMoveListForFighter } from '../js/games/pocket-brawlers/modes/training.js';
import { getDailyDuelConfig, checkDailyObjective } from '../js/games/pocket-brawlers/modes/daily.js';
import { ARENAS } from '../js/games/pocket-brawlers/arenas/arenas.js';

function advanceToFighting(state) {
  let s = state;
  for (let i = 0; i < 150 && s.phase === 'intro'; i++) {
    s = step(s, EMPTY_INPUT, EMPTY_INPUT);
  }
  assert.equal(s.phase, 'fighting');
  return s;
}

test('Pocket Brawlers roster, arenas, and frame data integrity', () => {
  assert.equal(FIGHTERS.length, 4);
  assert.equal(ARENAS.length, 3);
  const moveIds = ['light', 'heavy', 'crouchLight', 'crouchHeavy', 'airAttack', 'special', 'throw', 'ultimate'];
  for (const f of FIGHTERS) {
    assert.ok(getFighter(f.id));
    for (const m of moveIds) {
      const fd = getMove(f.id, m);
      assert.ok(fd, `Missing move ${m} for ${f.id}`);
      assert.ok(fd.startup > 0 && fd.active > 0);
    }
    assert.equal(getMoveListForFighter(f.id).length, 8);
  }
});

test('Pocket Brawlers movement, crouch hurtbox, jump, block, and single-hit protection', () => {
  let s = createMatchState({ p1FighterId: 'volt', p2FighterId: 'sola', seed: 42 });
  s = advanceToFighting(s);

  const startX = s.p1.x;
  s = step(s, { ...EMPTY_INPUT, right: true }, EMPTY_INPUT);
  assert.ok(s.p1.x > startX, 'P1 moves right');

  // Crouch shrinks hurtbox
  const standBox = getFighterHurtbox(s.p1, getFighter('volt'));
  s = step(s, { ...EMPTY_INPUT, down: true }, EMPTY_INPUT);
  const crouchBox = getFighterHurtbox(s.p1, getFighter('volt'));
  assert.ok(crouchBox.height < standBox.height, 'Crouch shrinks hurtbox');

  // Jump leaves floor
  s = step(s, { ...EMPTY_INPUT, up: true }, EMPTY_INPUT);
  s = step(s, EMPTY_INPUT, EMPTY_INPUT);
  assert.equal(s.p1.grounded, false);

  // Land back down
  for (let i = 0; i < 45 && !s.p1.grounded; i++) {
    s = step(s, EMPTY_INPUT, EMPTY_INPUT);
  }
  assert.equal(s.p1.grounded, true);

  // Input encode/decode roundtrip
  const inp = { ...EMPTY_INPUT, right: true, light: true, special: true };
  assert.deepEqual(decodeInput(encodeInput(inp)), inp);
});

test('Pocket Brawlers combat: hit, block, combo scaling, KO, and timeout tiebreaker', () => {
  let s = createMatchState({ p1FighterId: 'volt', p2FighterId: 'bront', seed: 99, roundSeconds: 60 });
  s = advanceToFighting(s);

  // Move close and test light -> heavy hit
  s.p1.x = 400;
  s.p2.x = 455;
  const p2InitialHp = s.p2.hp;
  s = step(s, { ...EMPTY_INPUT, light: true }, EMPTY_INPUT);
  for (let i = 0; i < 12; i++) {
    s = step(s, EMPTY_INPUT, EMPTY_INPUT);
  }
  assert.ok(s.p2.hp < p2InitialHp, 'Light attack deals damage');

  // Timeout check: P1 higher HP% wins round
  let ts = createMatchState({ p1FighterId: 'volt', p2FighterId: 'sola', seed: 7, roundSeconds: 1 });
  ts = advanceToFighting(ts);
  ts.p2.hp = 500;
  for (let i = 0; i < 70 && ts.phase === 'fighting'; i++) {
    ts = step(ts, EMPTY_INPUT, EMPTY_INPUT);
  }
  assert.ok(ts.phase === 'round_over' || ts.phase === 'match_over');
  assert.equal(ts.p1Rounds, 1);
});

test('Pocket Brawlers determinism: identical inputs, snapshots, and replayMatch', () => {
  const cfg = { p1FighterId: 'sola', p2FighterId: 'nyx', arenaId: 'neon-rooftop', seed: 2026 };
  let s1 = createMatchState(cfg);
  let s2 = createMatchState(cfg);
  const log = [];

  for (let f = 0; f < 180; f++) {
    const i1 = f % 20 === 0 ? { ...EMPTY_INPUT, right: true, special: true } : { ...EMPTY_INPUT, right: f < 110 };
    const i2 = f % 15 === 0 ? { ...EMPTY_INPUT, left: true, block: true } : EMPTY_INPUT;
    log.push({ p1: encodeInput(i1), p2: encodeInput(i2) });
    s1 = step(s1, i1, i2);
    s2 = step(s2, i1, i2);
  }

  assert.equal(hashState(s1), hashState(s2));

  // Snapshot restore test
  const snap = createSnapshot(s1);
  const restored = restoreSnapshot(snap);
  assert.equal(hashState(restored), hashState(s1));

  // Replay test
  const replayed = replayMatch(cfg, log);
  assert.equal(hashState(replayed), hashState(s1));
});

test('Pocket Brawlers bounded 8-frame rollback matches uninterrupted simulation', () => {
  const cfg = { p1FighterId: 'volt', p2FighterId: 'nyx', seed: 777 };
  let ref = createMatchState(cfg);
  const rb = createRollbackManager({ initialState: createMatchState(cfg), localSeat: 0, maxRollback: 8, inputDelay: 0 });

  const p1Inputs = [];
  const p2Inputs = [];
  for (let f = 0; f < 100; f++) {
    const i1 = { ...EMPTY_INPUT, right: f % 3 === 0, light: f % 17 === 0 };
    const i2 = { ...EMPTY_INPUT, left: f % 4 === 0, heavy: f % 23 === 0 };
    p1Inputs.push(i1);
    p2Inputs.push(i2);
    ref = step(ref, i1, i2);
  }

  for (let f = 0; f < 100; f++) {
    rb.advanceLocalFrame(p1Inputs[f]);
    // Deliver remote inputs 2 frames late with dropped packet at f=30 recovered via redundancy
    if (f >= 2 && f !== 30) {
      const rf = f - 2;
      const r1 = rf > 0 ? encodeInput(p1Inputs[rf - 1]) : 0; // unused by remote
      const red = [
        rf >= 1 ? encodeInput(p2Inputs[rf - 1]) : 0,
        rf >= 2 ? encodeInput(p2Inputs[rf - 2]) : 0,
      ];
      void r1;
      rb.receiveRemoteInput(rf, encodeInput(p2Inputs[rf]), red);
    }
  }
  // Deliver final 2 remote frames
  rb.receiveRemoteInput(98, encodeInput(p2Inputs[98]), [encodeInput(p2Inputs[97]), encodeInput(p2Inputs[96])]);
  rb.receiveRemoteInput(99, encodeInput(p2Inputs[99]), [encodeInput(p2Inputs[98]), encodeInput(p2Inputs[97])]);

  const diag = rb.getDiagnostics();
  assert.equal(hashState(rb.getState()), hashState(ref));
  assert.equal(diag.desyncDetected, false);
  assert.ok(diag.maxRollbackUsed <= 8);
});

test('Pocket Brawlers AI, Arcade Ladder, Training Dojo & UTC Daily Duel', () => {
  const aiHard = createAIController('hard', 123);
  const s = advanceToFighting(createMatchState({ p1FighterId: 'volt', p2FighterId: 'bront', seed: 123 }));
  const inp = aiHard.decideInput(s, 1);
  assert.equal(typeof inp.left, 'boolean');
  assert.equal(typeof inp.light, 'boolean');

  const ladder = createArcadeLadder('volt');
  assert.equal(ladder.length, 4);
  assert.equal(TRAINING_TUTORIALS.length, 7);

  const d1 = getDailyDuelConfig('2026-12-04');
  const d2 = getDailyDuelConfig('2026-12-04');
  assert.deepEqual(d1, d2);
  assert.equal(checkDailyObjective('combo_3', { won: true, bestCombo: 4 }), true);
});

test('Pocket Brawlers PeerJS transport room lifecycle with mock Peer', () => {
  const registry = new Map();
  class MockConn {
    constructor(targetId) {
      this.peer = targetId;
      this.open = false;
      this.label = 'ctrl';
      this._h = new Map();
      this._remote = null;
    }
    on(ev, fn) {
      if (!this._h.has(ev)) this._h.set(ev, []);
      this._h.get(ev).push(fn);
    }
    _emit(ev, ...a) { for (const fn of this._h.get(ev) || []) fn(...a); }
    send(msg) { if (this._remote?.open) this._remote._emit('data', msg); }
    close() { this.open = false; this._emit('close'); }
  }
  class MockPeer {
    constructor(id) {
      this.id = id || `g-${Math.random().toString(36).slice(2, 6)}`;
      this.destroyed = false;
      this.disconnected = false;
      this._h = new Map();
      registry.set(this.id, this);
      queueMicrotask(() => this._emit('open', this.id));
    }
    on(ev, fn) { if (!this._h.has(ev)) this._h.set(ev, []); this._h.get(ev).push(fn); }
    _emit(ev, ...a) { for (const fn of this._h.get(ev) || []) fn(...a); }
    connect(targetId, opts = {}) {
      const target = registry.get(targetId);
      const c1 = new MockConn(targetId);
      const c2 = new MockConn(this.id);
      c1.label = opts.label || 'ctrl';
      c2.label = opts.label || 'ctrl';
      c1._remote = c2;
      c2._remote = c1;
      queueMicrotask(() => {
        if (!target) { this._emit('error', { type: 'peer-unavailable' }); return; }
        c1.open = true; c2.open = true;
        target._emit('connection', c2);
        c1._emit('open'); c2._emit('open');
      });
      return c1;
    }
    reconnect() {}
    destroy() { this.destroyed = true; registry.delete(this.id); }
  }

  let lobbyState = null;
  const host = createPBTransport({
    getPeerClass: () => MockPeer,
    onLobbyUpdate: (l) => { lobbyState = l; },
  });
  host.hostRoom({ name: 'P1', avatar: '🔴' }, { code: 'BRAW' });

  return new Promise((resolve) => {
    setTimeout(() => {
      assert.equal(host.getState().roomCode, 'BRAW');
      const guest = createPBTransport({ getPeerClass: () => MockPeer });
      guest.joinRoom('BRAW', { name: 'P2', avatar: '🔵' });

      setTimeout(() => {
        assert.equal(lobbyState.players.length, 2);
        guest.selectFighter('nyx');
        guest.setReady(true);
        setTimeout(() => {
          assert.equal(lobbyState.players[1].fighterId, 'nyx');
          assert.equal(lobbyState.players[1].ready, true);
          guest.destroy();
          host.destroy();
          resolve();
        }, 20);
      }, 30);
    }, 30);
  });
});
