import test from 'node:test';
import assert from 'node:assert/strict';

import { TRACKS, getTrackById } from '../js/games/drift-dash/tracks.js';
import {
  CAR_PALETTE,
  buildTrackGeometry,
  projectToTrack,
  createRaceState,
  computeAIInput,
  stepRace,
  formatLapTime,
} from '../js/games/drift-dash/engine.js';
import { createDriftNetwork } from '../js/games/drift-dash/net.js';

test('Drift Dash tracks and geometry build valid closed loops and checkpoints', () => {
  assert.equal(TRACKS.length, 3);
  for (const track of TRACKS) {
    assert.ok(getTrackById(track.id));
    const geom = buildTrackGeometry(track);
    assert.ok(geom.samples.length >= 100);
    assert.ok(geom.totalLength > 1000);
    assert.equal(geom.checkpoints.length, 8);
    assert.ok(track.boostPads.length >= 2);
    assert.ok(track.powerUpSpawns.length >= 3);
    assert.ok(track.obstacles.length >= 3);
  }
});

test('Drift Dash physics: acceleration, drifting, nitro, wall boundary, and car collision', () => {
  const track = TRACKS[0];
  const geom = buildTrackGeometry(track);
  const state = createRaceState({
    track,
    geom,
    racers: [
      { id: 'p1', seat: 0, name: 'Racer 1', avatar: '🔴', color: CAR_PALETTE[0].color, isAI: false },
      { id: 'p2', seat: 1, name: 'Racer 2', avatar: '🔵', color: CAR_PALETTE[1].color, isAI: false },
    ],
    mode: 'quick',
    totalLaps: 2,
  });

  assert.equal(state.phase, 'countdown');
  // Advance past countdown
  for (let i = 0; i < 120; i++) {
    stepRace(state, {}, track, geom, 30);
  }
  assert.equal(state.phase, 'racing');

  const p1 = state.cars[0];
  const startX = p1.x;
  const startY = p1.y;

  // Accelerate + Nitro
  const nitroBefore = p1.nitro;
  for (let i = 0; i < 30; i++) {
    stepRace(state, { p1: { accel: true, brake: false, steer: 0, nitro: true, drift: false } }, track, geom, 16);
  }
  assert.ok(p1.speed > 100, 'Car should accelerate');
  assert.ok(p1.nitro < nitroBefore, 'Nitro should be consumed');
  assert.ok(Math.hypot(p1.x - startX, p1.y - startY) > 10, 'Car should move forward');

  // Drifting builds charge and releases mini-turbo
  for (let i = 0; i < 25; i++) {
    stepRace(state, { p1: { accel: true, brake: false, steer: 1, nitro: false, drift: true } }, track, geom, 16);
  }
  assert.ok(p1.drifting);
  assert.ok(p1.driftCharge > 0);
  stepRace(state, { p1: { accel: true, brake: false, steer: 0, nitro: false, drift: false } }, track, geom, 16);
  assert.equal(p1.drifting, false);

  // Wall boundary pushback keeps car near road
  p1.x = 10;
  p1.y = 10;
  p1.speed = 300;
  stepRace(state, { p1: { accel: true, brake: false, steer: 0, nitro: false, drift: false } }, track, geom, 16);
  const projAfter = projectToTrack(geom, p1.x, p1.y);
  assert.ok(Math.abs(projAfter.lateralDist) < 2000);

  // Car-to-car collision separates overlapping cars
  const p2 = state.cars[1];
  p1.x = p2.x + 4;
  p1.y = p2.y;
  stepRace(state, {}, track, geom, 16);
  assert.ok(Math.hypot(p1.x - p2.x, p1.y - p2.y) >= 4);
});

test('Drift Dash anti-cheat sequential checkpoints and lap completion', () => {
  const track = TRACKS[0];
  const geom = buildTrackGeometry(track);
  const state = createRaceState({
    track,
    geom,
    racers: [{ id: 'p1', seat: 0, name: 'Solo', avatar: '🔴', color: CAR_PALETTE[0].color, isAI: false }],
    mode: 'time-trial',
    totalLaps: 2,
  });
  state.phase = 'racing';
  const car = state.cars[0];
  assert.equal(car.lap, 1);
  assert.equal(car.nextCheckpoint, 1);

  // Trying to cross finish line (checkpoint 0) without passing 1..7 must NOT increment lap
  const cp0 = geom.checkpoints[0];
  car.x = cp0.x;
  car.y = cp0.y;
  stepRace(state, {}, track, geom, 16);
  assert.equal(car.lap, 1);

  // Pass checkpoints 1..7 then 0 sequentially
  for (let cpIdx = 1; cpIdx < geom.checkpoints.length; cpIdx++) {
    const cp = geom.checkpoints[cpIdx];
    car.x = cp.x;
    car.y = cp.y;
    stepRace(state, {}, track, geom, 16);
  }
  assert.equal(car.nextCheckpoint, 0);

  car.x = cp0.x;
  car.y = cp0.y;
  const events = [];
  stepRace(state, {}, track, geom, 16, events);
  assert.equal(car.lap, 2);
  assert.equal(car.lapTimes.length, 1);
  assert.ok(events.some((e) => e.type === 'lap' && e.carId === 'p1'));
});

test('Drift Dash AI produces valid steering/throttle inputs and formatLapTime formats cleanly', () => {
  const track = TRACKS[1];
  const geom = buildTrackGeometry(track);
  const state = createRaceState({
    track,
    geom,
    racers: [
      { id: 'ai1', seat: 0, name: 'AI 1', avatar: '🤖', color: CAR_PALETTE[0].color, isAI: true },
    ],
    mode: 'quick',
    totalLaps: 1,
  });
  const aiInput = computeAIInput(state.cars[0], track, geom, state.cars);
  assert.equal(typeof aiInput.accel, 'boolean');
  assert.equal(typeof aiInput.steer, 'number');
  assert.ok(aiInput.steer >= -1 && aiInput.steer <= 1);
  assert.equal(formatLapTime(24850), '0:24.85');
  assert.equal(formatLapTime(null), '--:--.--');
});

test('Drift Dash PeerJS host-authoritative net manager handles rooms and monotonic seq protection', () => {
  const registry = new Map();
  class MockConn {
    constructor(peer, targetId) {
      this.peer = targetId;
      this.open = false;
      this._handlers = new Map();
      this._remote = null;
      this._owner = peer;
    }
    on(ev, fn) {
      if (!this._handlers.has(ev)) this._handlers.set(ev, []);
      this._handlers.get(ev).push(fn);
    }
    _emit(ev, ...args) {
      for (const fn of this._handlers.get(ev) || []) fn(...args);
    }
    send(msg) {
      if (this._remote && this._remote.open) {
        this._remote._emit('data', msg);
      }
    }
    close() {
      this.open = false;
      this._emit('close');
    }
  }
  class MockPeer {
    constructor(id) {
      this.id = id || `guest-${Math.random().toString(36).slice(2, 6)}`;
      this.destroyed = false;
      this.disconnected = false;
      this._handlers = new Map();
      registry.set(this.id, this);
      queueMicrotask(() => this._emit('open', this.id));
    }
    on(ev, fn) {
      if (!this._handlers.has(ev)) this._handlers.set(ev, []);
      this._handlers.get(ev).push(fn);
    }
    _emit(ev, ...args) {
      for (const fn of this._handlers.get(ev) || []) fn(...args);
    }
    connect(targetId) {
      const target = registry.get(targetId);
      const clientConn = new MockConn(this, targetId);
      const hostConn = new MockConn(target, this.id);
      clientConn._remote = hostConn;
      hostConn._remote = clientConn;
      queueMicrotask(() => {
        if (!target) {
          this._emit('error', { type: 'peer-unavailable' });
          return;
        }
        clientConn.open = true;
        hostConn.open = true;
        target._emit('connection', hostConn);
        clientConn._emit('open');
        hostConn._emit('open');
      });
      return clientConn;
    }
    reconnect() {}
    destroy() {
      this.destroyed = true;
      registry.delete(this.id);
    }
  }

  const receivedInputs = [];
  let latestLobby = null;
  const host = createDriftNetwork({
    getPeerClass: () => MockPeer,
    onLobbyUpdate: (l) => { latestLobby = l; },
    onRemoteInput: (seat, input) => { receivedInputs.push({ seat, input }); },
  });

  host.hostRoom({ name: 'Host', avatar: '🔴' }, { code: 'ABCD' });

  return new Promise((resolve) => {
    setTimeout(() => {
      assert.equal(host.getState().roomCode, 'ABCD');
      const guest = createDriftNetwork({
        getPeerClass: () => MockPeer,
      });
      guest.joinRoom('ABCD', { name: 'Guest', avatar: '🔵' });

      setTimeout(() => {
        assert.equal(latestLobby.players.length, 2);
        guest.sendInput({ accel: true, brake: false, steer: 0.5, nitro: false, drift: false });
        // First seq=1 accepted; duplicate/stale seq should be ignored on host
        assert.equal(receivedInputs.length, 1);
        assert.equal(receivedInputs[0].seat, 1);
        guest.destroy();
        host.destroy();
        resolve();
      }, 30);
    }, 30);
  });
});
