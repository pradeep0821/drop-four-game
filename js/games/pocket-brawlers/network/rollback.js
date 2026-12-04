/**
 * @fileoverview Bounded 8-frame GGPO-style rollback & resimulation engine for Pocket Brawlers.
 * Uses deterministic snapshots, 2-frame input redundancy, and FNV-1a desync detection.
 */

import {
  createSnapshot,
  hashState,
  restoreSnapshot,
  step,
} from '../engine/simulation.js';
import { encodeInput } from '../engine/input.js';

const DEFAULT_MAX_ROLLBACK = 8;
const DEFAULT_INPUT_DELAY = 1;
const HISTORY_MARGIN = 16;

/**
 * Creates a bounded rollback manager for a 2-player Pocket Brawlers match.
 *
 * @param {Object} config
 * @param {import('../engine/simulation.js').MatchState} config.initialState - Initial MatchState (typically frame 0).
 * @param {1|2} config.localSeat - Local player seat (`1` for P1, `2` for P2).
 * @param {number} [config.maxRollback=8] - Maximum rollback window in frames.
 * @param {number} [config.inputDelay=1] - Local input delay in frames.
 * @returns {Object} Rollback manager API.
 */
export function createRollbackManager({
  initialState,
  localSeat,
  maxRollback = DEFAULT_MAX_ROLLBACK,
  inputDelay = DEFAULT_INPUT_DELAY,
}) {
  if (!initialState) {
    throw new Error('initialState is required for createRollbackManager');
  }
  const seat = localSeat === 2 ? 2 : 1;
  const maxRb = Math.max(1, maxRollback | 0);
  const delay = Math.max(0, inputDelay | 0);

  let state = createSnapshot(initialState);

  /** @type {Map<number, import('../engine/simulation.js').MatchState>} */
  const snapshots = new Map();
  /** @type {Map<number, number>} */
  const stateHashes = new Map();
  /** @type {Map<number, number>} */
  const localInputs = new Map();
  /** @type {Map<number, number>} */
  const remoteInputs = new Map();
  /** @type {Map<number, number>} */
  const predictedRemoteInputs = new Map();
  /** @type {Map<number, number>} */
  const pendingRemoteHashes = new Map();

  let lastConfirmedRemoteMask = 0;

  const diagnostics = {
    rollbacks: 0,
    maxRollbackUsed: 0,
    desyncDetected: false,
    lastRemoteFrame: -1,
    confirmedFrame: state.frame - 1,
  };

  snapshots.set(state.frame, createSnapshot(state));
  stateHashes.set(state.frame, hashState(state));

  /**
   * Resolves the remote input for frame `f`, or predicts by repeating the
   * most recent confirmed remote input (defaulting to `0`).
   * @param {number} f
   * @returns {number}
   */
  function getRemoteOrPredictedInput(f) {
    if (remoteInputs.has(f)) {
      return remoteInputs.get(f);
    }
    const floor = Math.max(0, f - maxRb - HISTORY_MARGIN);
    for (let k = f - 1; k >= floor; k--) {
      if (remoteInputs.has(k)) {
        return remoteInputs.get(k);
      }
    }
    return lastConfirmedRemoteMask;
  }

  /**
   * Verifies any pending remote state hashes whose inputs are fully confirmed.
   */
  function verifyPendingHashes() {
    for (const [hf, remoteHash] of pendingRemoteHashes.entries()) {
      if (stateHashes.has(hf) && diagnostics.confirmedFrame >= hf - 1) {
        if (stateHashes.get(hf) !== remoteHash) {
          diagnostics.desyncDetected = true;
        }
        pendingRemoteHashes.delete(hf);
      }
    }
  }

  /**
   * Prunes old snapshots and input maps beyond the rollback retention window.
   * @param {number} currentFrame
   */
  function pruneHistory(currentFrame) {
    const minKeep = currentFrame - maxRb - HISTORY_MARGIN;
    if (minKeep <= 0) return;

    for (const k of snapshots.keys()) {
      if (k < minKeep) snapshots.delete(k);
    }
    for (const k of stateHashes.keys()) {
      if (k < minKeep) stateHashes.delete(k);
    }
    for (const k of localInputs.keys()) {
      if (k < minKeep) localInputs.delete(k);
    }
    for (const k of remoteInputs.keys()) {
      if (k < minKeep) remoteInputs.delete(k);
    }
    for (const k of predictedRemoteInputs.keys()) {
      if (k < minKeep) predictedRemoteInputs.delete(k);
    }
    for (const k of pendingRemoteHashes.keys()) {
      if (k < minKeep) pendingRemoteHashes.delete(k);
    }
  }

  /**
   * Records local input at `frame + inputDelay`, predicts any missing remote input,
   * steps the deterministic simulation by 1 frame, and stores the snapshot & hash.
   *
   * @param {Partial<import('../engine/input.js').InputState>|number|null} localInput
   * @returns {{
   *   frame: number,
   *   state: import('../engine/simulation.js').MatchState,
   *   localFrame: number,
   *   localMask: number,
   *   redundancy: [number, number],
   *   hash: number
   * }}
   */
  function advanceLocalFrame(localInput) {
    const currentFrame = state.frame;
    const localMask = encodeInput(localInput);
    const targetFrame = currentFrame + delay;

    localInputs.set(targetFrame, localMask);

    const stepLocalMask = localInputs.get(currentFrame) ?? 0;
    const stepRemoteMask = getRemoteOrPredictedInput(currentFrame);
    predictedRemoteInputs.set(currentFrame, stepRemoteMask);

    const p1 = seat === 1 ? stepLocalMask : stepRemoteMask;
    const p2 = seat === 1 ? stepRemoteMask : stepLocalMask;

    state = step(state, p1, p2);
    snapshots.set(state.frame, createSnapshot(state));

    const hash = hashState(state);
    stateHashes.set(state.frame, hash);

    verifyPendingHashes();
    pruneHistory(state.frame);

    const prev1 = localInputs.get(targetFrame - 1) ?? 0;
    const prev2 = localInputs.get(targetFrame - 2) ?? 0;

    return {
      frame: state.frame,
      state,
      localFrame: targetFrame,
      localMask,
      redundancy: [prev1, prev2],
      hash,
    };
  }

  /**
   * Applies incoming remote input (including 2-frame redundancy), detects mispredictions,
   * rolls back up to `maxRollback` frames, restores the snapshot, and resimulates
   * up to the current frame.
   *
   * @param {number} remoteFrame - Frame index of `mask`.
   * @param {number} mask - 10-bit input mask for `remoteFrame`.
   * @param {number[]} [redundancyMasks=[]] - Optional `[maskAt(remoteFrame-1), maskAt(remoteFrame-2)]`.
   * @param {number|null} [remoteHash=null] - Optional state hash at `remoteFrame` for desync detection.
   * @returns {{ rolledBack: boolean, rollbackDepth: number, diagnostics: Object }}
   */
  function receiveRemoteInput(
    remoteFrame,
    mask,
    redundancyMasks = [],
    remoteHash = null
  ) {
    /** @type {Array<[number, number]>} */
    const incoming = [];
    if (Array.isArray(redundancyMasks)) {
      if (redundancyMasks.length >= 2 && redundancyMasks[1] !== undefined && redundancyMasks[1] !== null) {
        incoming.push([remoteFrame - 2, redundancyMasks[1]]);
      }
      if (redundancyMasks.length >= 1 && redundancyMasks[0] !== undefined && redundancyMasks[0] !== null) {
        incoming.push([remoteFrame - 1, redundancyMasks[0]]);
      }
    }
    incoming.push([remoteFrame, mask]);

    let earliestMispredictedFrame = Infinity;

    for (const [f, rawMask] of incoming) {
      if (typeof f !== 'number' || f < 0) continue;
      if (remoteInputs.has(f)) continue;

      const cleanMask = encodeInput(rawMask);
      remoteInputs.set(f, cleanMask);

      if (f >= diagnostics.lastRemoteFrame) {
        diagnostics.lastRemoteFrame = f;
        lastConfirmedRemoteMask = cleanMask;
      }

      while (remoteInputs.has(diagnostics.confirmedFrame + 1)) {
        diagnostics.confirmedFrame++;
      }

      if (
        f < state.frame &&
        predictedRemoteInputs.has(f) &&
        predictedRemoteInputs.get(f) !== cleanMask
      ) {
        if (f < earliestMispredictedFrame) {
          earliestMispredictedFrame = f;
        }
      }
    }

    if (typeof remoteHash === 'number') {
      pendingRemoteHashes.set(remoteFrame, remoteHash >>> 0);
    }

    let rollbackDepth = 0;
    let rolledBack = false;

    if (earliestMispredictedFrame !== Infinity) {
      const currentFrame = state.frame;
      const minRollbackFrame = Math.max(0, currentFrame - maxRb);
      const rollbackFrom = Math.max(earliestMispredictedFrame, minRollbackFrame);

      if (snapshots.has(rollbackFrom)) {
        let simState = restoreSnapshot(snapshots.get(rollbackFrom));
        rollbackDepth = currentFrame - rollbackFrom;
        rolledBack = rollbackDepth > 0;

        if (rolledBack) {
          diagnostics.rollbacks++;
          if (rollbackDepth > diagnostics.maxRollbackUsed) {
            diagnostics.maxRollbackUsed = rollbackDepth;
          }
        }

        for (let f = rollbackFrom; f < currentFrame; f++) {
          const lMask = localInputs.get(f) ?? 0;
          const rMask = getRemoteOrPredictedInput(f);
          predictedRemoteInputs.set(f, rMask);

          const p1 = seat === 1 ? lMask : rMask;
          const p2 = seat === 1 ? rMask : lMask;

          simState = step(simState, p1, p2);
          snapshots.set(simState.frame, createSnapshot(simState));
          stateHashes.set(simState.frame, hashState(simState));
        }

        state = simState;
      }
    }

    verifyPendingHashes();

    return {
      rolledBack,
      rollbackDepth,
      diagnostics: { ...diagnostics },
    };
  }

  /**
   * Returns the current MatchState.
   * @returns {import('../engine/simulation.js').MatchState}
   */
  function getState() {
    return state;
  }

  /**
   * Returns current simulation frame index.
   * @returns {number}
   */
  function getFrame() {
    return state.frame;
  }

  /**
   * Returns the deterministic FNV-1a hash for the given frame (defaults to current frame).
   * @param {number} [frame=state.frame]
   * @returns {number}
   */
  function getHash(frame = state.frame) {
    return stateHashes.get(frame) ?? hashState(state);
  }

  /**
   * Returns a copy of rollback diagnostics.
   * @returns {{ rollbacks: number, maxRollbackUsed: number, desyncDetected: boolean, lastRemoteFrame: number, confirmedFrame: number }}
   */
  function getDiagnostics() {
    return { ...diagnostics };
  }

  /**
   * Resets the rollback manager with a fresh MatchState (e.g., for a rematch).
   * @param {import('../engine/simulation.js').MatchState} nextInitialState
   */
  function reset(nextInitialState) {
    state = createSnapshot(nextInitialState);
    snapshots.clear();
    stateHashes.clear();
    localInputs.clear();
    remoteInputs.clear();
    predictedRemoteInputs.clear();
    pendingRemoteHashes.clear();
    lastConfirmedRemoteMask = 0;

    diagnostics.rollbacks = 0;
    diagnostics.maxRollbackUsed = 0;
    diagnostics.desyncDetected = false;
    diagnostics.lastRemoteFrame = -1;
    diagnostics.confirmedFrame = state.frame - 1;

    snapshots.set(state.frame, createSnapshot(state));
    stateHashes.set(state.frame, hashState(state));
  }

  return {
    advanceLocalFrame,
    receiveRemoteInput,
    getState,
    getFrame,
    getHash,
    getDiagnostics,
    reset,
  };
}
