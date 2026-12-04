/**
 * @fileoverview Deterministic, non-cheating AI opponent controller and Arcade Ladder
 * definitions for Pocket Brawlers.
 *
 * The AI observes only the opponent's visible state (`phase`, `x`, `y`, `moveId`,
 * `moveTimer`, `grounded`, `fighterId`) delayed through a difficulty-scaled reaction
 * buffer, and never inspects raw player inputs.
 */

import { FLOOR_Y, MAX_METER, STAGE_LEFT, STAGE_RIGHT } from '../config.js';
import { FIGHTERS, getFighter } from '../characters/roster.js';
import { getMove } from '../engine/framedata.js';
import { EMPTY_INPUT } from '../engine/input.js';

/**
 * @typedef {'easy'|'medium'|'hard'} AIDifficulty
 */

/**
 * @typedef {Object} DifficultyProfile
 * @property {number} reactionFrames Delay in frames before reacting to opponent state.
 * @property {number} blockChance Probability [0..1] to block incoming close attacks.
 * @property {number} dashChance Probability [0..1] to dash when closing distance.
 * @property {number} specialChance Probability [0..1] to use special attacks.
 * @property {number} punishChance Probability [0..1] to punish whiffed recovery frames.
 * @property {number} antiAirChance Probability [0..1] to anti-air jumping opponents.
 * @property {number} comboChance Probability [0..1] to chain light -> heavy -> special.
 * @property {number} ultChance Probability [0..1] to activate ultimate at full meter.
 * @property {number} idlePauseChance Probability [0..1] to hesitate briefly on decision ticks.
 * @property {number} decisionInterval Frames between neutral spacing/attack decisions.
 */

/** @type {Record<AIDifficulty, DifficultyProfile>} */
const DIFFICULTY_PROFILES = Object.freeze({
  easy: {
    reactionFrames: 18,
    blockChance: 0.15,
    dashChance: 0.05,
    specialChance: 0.12,
    punishChance: 0.1,
    antiAirChance: 0.1,
    comboChance: 0.08,
    ultChance: 0.15,
    idlePauseChance: 0.35,
    decisionInterval: 14,
  },
  medium: {
    reactionFrames: 10,
    blockChance: 0.52,
    dashChance: 0.42,
    specialChance: 0.45,
    punishChance: 0.48,
    antiAirChance: 0.45,
    comboChance: 0.5,
    ultChance: 0.6,
    idlePauseChance: 0.14,
    decisionInterval: 8,
  },
  hard: {
    reactionFrames: 5,
    blockChance: 0.84,
    dashChance: 0.72,
    specialChance: 0.68,
    punishChance: 0.9,
    antiAirChance: 0.88,
    comboChance: 0.92,
    ultChance: 0.95,
    idlePauseChance: 0.02,
    decisionInterval: 4,
  },
});

const ARENA_ROTATION = ['neon-rooftop', 'sunken-temple', 'iron-foundry'];

const RIVAL_BY_FIGHTER = Object.freeze({
  volt: 'nyx',
  nyx: 'volt',
  bront: 'sola',
  sola: 'bront',
});

/**
 * Deterministic Mulberry32 PRNG factory.
 * @param {number} seed
 * @returns {function(): number}
 */
function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Extracts only publicly visible opponent state for the reaction queue.
 * Never reads raw player inputs.
 * @param {Object} opp
 * @returns {Object}
 */
function captureVisibleState(opp) {
  return {
    phase: opp.state || 'idle',
    x: opp.x,
    y: opp.y,
    grounded: Boolean(opp.grounded),
    moveId: opp.moveId || null,
    moveTimer: opp.moveTimer || 0,
    fighterId: opp.fighterId || 'volt',
    facing: opp.facing || 1,
  };
}

/**
 * Checks whether an observed opponent attack is currently in recovery frames.
 * @param {Object} obs
 * @returns {boolean}
 */
function isInRecovery(obs) {
  if (obs.phase !== 'attack' || !obs.moveId) return false;
  const move = getMove(obs.fighterId, obs.moveId);
  if (!move) return false;
  return obs.moveTimer > move.startup + move.active;
}

/**
 * Checks whether an observed opponent attack is in startup or active frames.
 * @param {Object} obs
 * @returns {boolean}
 */
function isThreateningAttack(obs) {
  if (obs.phase !== 'attack' || !obs.moveId) return false;
  const move = getMove(obs.fighterId, obs.moveId);
  if (!move) return true;
  return obs.moveTimer <= move.startup + move.active + 2;
}

/**
 * Creates a deterministic AI controller for a given difficulty and seed.
 * @param {AIDifficulty} [difficulty='medium']
 * @param {number} [seed=1337]
 * @returns {{ difficulty: AIDifficulty, reactionFrames: number, decideInput: function(Object, 1|2): Object, reset: function(): void }}
 */
export function createAIController(difficulty = 'medium', seed = 1337) {
  const normalizedDiff = DIFFICULTY_PROFILES[difficulty] ? difficulty : 'medium';
  const profile = DIFFICULTY_PROFILES[normalizedDiff];
  const rng = createRng(seed);

  /** @type {Array<Object>} */
  const observationQueue = [];
  let lastActionFrame = -100;
  let lastButtonPressed = '';
  let blockHoldFrames = 0;
  let walkDirHold = 0;
  let walkHoldFrames = 0;

  /**
   * Returns a fresh neutral input object.
   * @returns {Object}
   */
  function neutral() {
    return { ...EMPTY_INPUT };
  }

  /**
   * Emits an attack button only if it wasn't held on the previous frame,
   * ensuring edge-triggered input buffers register cleanly.
   * @param {Object} out
   * @param {'light'|'heavy'|'special'|'dash'|'ult'} btn
   */
  function pressButton(out, btn) {
    if (lastButtonPressed === btn) {
      lastButtonPressed = '';
      return;
    }
    out[btn] = true;
    lastButtonPressed = btn;
  }

  /**
   * Resets internal AI reaction memory between rounds/matches.
   */
  function reset() {
    observationQueue.length = 0;
    lastActionFrame = -100;
    lastButtonPressed = '';
    blockHoldFrames = 0;
    walkDirHold = 0;
    walkHoldFrames = 0;
  }

  /**
   * Computes the AI's input for the current simulation frame.
   * @param {Object} state MatchState from simulation.js
   * @param {1|2} [aiSeat=2] Seat controlled by the AI
   * @returns {{ left: boolean, right: boolean, up: boolean, down: boolean, light: boolean, heavy: boolean, special: boolean, block: boolean, dash: boolean, ult: boolean }}
   */
  function decideInput(state, aiSeat = 2) {
    if (!state || state.phase !== 'fighting') {
      lastButtonPressed = '';
      return neutral();
    }

    const self = aiSeat === 1 ? state.p1 : state.p2;
    const opp = aiSeat === 1 ? state.p2 : state.p1;
    if (!self || !opp) {
      return neutral();
    }

    // Push current visible opponent snapshot into the reaction delay buffer.
    observationQueue.push(captureVisibleState(opp));
    if (observationQueue.length > profile.reactionFrames + 1) {
      observationQueue.shift();
    }

    const obs =
      observationQueue.length > profile.reactionFrames
        ? observationQueue[0]
        : observationQueue[0];

    const out = neutral();
    const frame = state.frame || 0;
    const dx = obs.x - self.x;
    const dist = Math.abs(dx);
    const dirToOpp = dx >= 0 ? 1 : -1;
    const moveToward = () => {
      if (dirToOpp > 0) out.right = true;
      else out.left = true;
    };
    const moveAway = () => {
      if (dirToOpp > 0) out.left = true;
      else out.right = true;
    };

    // 1. Combo chaining on hit: light -> heavy -> special (-> ult on Hard).
    if (self.state === 'attack' && self.moveHitConnected) {
      if (rng() < profile.comboChance) {
        if (self.moveId === 'light' || self.moveId === 'crouchLight') {
          pressButton(out, 'heavy');
          return out;
        }
        if (self.moveId === 'heavy' || self.moveId === 'crouchHeavy') {
          pressButton(out, 'special');
          return out;
        }
        if (
          normalizedDiff === 'hard' &&
          self.moveId === 'special' &&
          self.meter >= MAX_METER &&
          dist < 160
        ) {
          pressButton(out, 'ult');
          return out;
        }
      }
      lastButtonPressed = '';
      return out;
    }

    // Release button for 1 frame if we just pressed one last frame.
    if (lastButtonPressed !== '') {
      lastButtonPressed = '';
      return out;
    }

    // 2. Continue active block hold if blocking an incoming attack.
    if (blockHoldFrames > 0) {
      blockHoldFrames--;
      out.block = true;
      return out;
    }

    // 3. Defensive reaction to visible opponent attacks or incoming projectiles.
    const incomingProjectile = Array.isArray(state.projectiles)
      ? state.projectiles.some(
          (p) =>
            p.owner !== aiSeat &&
            Math.abs(p.x - self.x) < 170 &&
            Math.sign(p.vx) === Math.sign(self.x - p.x)
        )
      : false;

    if (
      (isThreateningAttack(obs) && dist < 145) ||
      incomingProjectile
    ) {
      if (rng() < profile.blockChance) {
        blockHoldFrames = normalizedDiff === 'hard' ? 10 : 8;
        out.block = true;
        return out;
      }
    }

    // 4. Anti-air jumping opponents (especially on Hard/Medium).
    const oppAirborne = !obs.grounded || obs.y < FLOOR_Y - 14;
    if (oppAirborne && dist < 130 && frame - lastActionFrame >= profile.decisionInterval) {
      if (rng() < profile.antiAirChance) {
        lastActionFrame = frame;
        if (self.fighterId === 'sola' || normalizedDiff === 'hard') {
          out.down = true;
          pressButton(out, 'heavy');
        } else {
          pressButton(out, 'heavy');
        }
        return out;
      }
    }

    // 5. Punish whiffed/recovery frames on opponent attacks.
    if (isInRecovery(obs) && dist < 155 && frame - lastActionFrame >= profile.decisionInterval) {
      if (rng() < profile.punishChance) {
        lastActionFrame = frame;
        if (self.meter >= MAX_METER && dist < 140 && rng() < profile.ultChance) {
          pressButton(out, 'ult');
          return out;
        }
        if (dist <= 92) {
          pressButton(out, 'light');
          return out;
        }
        if (dist <= 130) {
          pressButton(out, 'heavy');
          return out;
        }
        if (self.dashCooldown === 0 && rng() < profile.dashChance) {
          moveToward();
          pressButton(out, 'dash');
          return out;
        }
      }
    }

    // 6. Ultimate usage at full meter when in range.
    if (
      self.meter >= MAX_METER &&
      dist < 145 &&
      obs.phase !== 'knockdown' &&
      frame - lastActionFrame >= profile.decisionInterval
    ) {
      if (rng() < profile.ultChance * 0.5) {
        lastActionFrame = frame;
        pressButton(out, 'ult');
        return out;
      }
    }

    // 7. Neutral spacing & offensive decisions.
    if (frame - lastActionFrame >= profile.decisionInterval) {
      lastActionFrame = frame;

      if (rng() < profile.idlePauseChance) {
        walkDirHold = 0;
        walkHoldFrames = 0;
        return out;
      }

      // Close range: mix light, heavy, low sweep, throw, or special.
      if (dist <= 86) {
        const roll = rng();
        if (normalizedDiff === 'hard' && obs.phase === 'blockstun' && roll < 0.22) {
          out.light = true;
          out.heavy = true;
          lastButtonPressed = 'heavy';
          return out;
        }
        if (roll < 0.45) {
          pressButton(out, 'light');
          return out;
        }
        if (roll < 0.72) {
          pressButton(out, 'heavy');
          return out;
        }
        if (roll < 0.86 && normalizedDiff !== 'easy') {
          out.down = true;
          pressButton(out, 'heavy');
          return out;
        }
        if (rng() < profile.specialChance) {
          pressButton(out, 'special');
          return out;
        }
      } else if (dist <= 135) {
        // Mid range: poke with heavy or special, or step in.
        const roll = rng();
        if (roll < 0.36) {
          pressButton(out, 'heavy');
          return out;
        }
        if (roll < 0.36 + profile.specialChance * 0.6) {
          pressButton(out, 'special');
          return out;
        }
        walkDirHold = dirToOpp;
        walkHoldFrames = 8;
      } else {
        // Far range: dash in, throw projectile/special, or walk forward.
        if (self.dashCooldown === 0 && rng() < profile.dashChance) {
          moveToward();
          pressButton(out, 'dash');
          return out;
        }
        if (
          (self.fighterId === 'sola' || self.fighterId === 'volt') &&
          rng() < profile.specialChance * 0.55
        ) {
          pressButton(out, 'special');
          return out;
        }
        walkDirHold = dirToOpp;
        walkHoldFrames = 12;
      }
    }

    // 8. Maintain smooth walking between decision ticks, respecting stage corners.
    if (walkHoldFrames > 0) {
      walkHoldFrames--;
      const nearLeft = self.x <= STAGE_LEFT + 30;
      const nearRight = self.x >= STAGE_RIGHT - 30;
      if (walkDirHold > 0 && !nearRight) {
        out.right = true;
      } else if (walkDirHold < 0 && !nearLeft) {
        out.left = true;
      } else if (dist > 110) {
        moveToward();
      } else if (dist < 50) {
        moveAway();
      }
    } else if (dist > 120) {
      moveToward();
    }

    return out;
  }

  return {
    difficulty: normalizedDiff,
    reactionFrames: profile.reactionFrames,
    decideInput,
    reset,
  };
}

/**
 * @typedef {Object} ArcadeMatchNode
 * @property {number} stageNumber 1-based stage index (1..4)
 * @property {string} opponentId Fighter ID
 * @property {string} arenaId Arena ID
 * @property {AIDifficulty} difficulty
 * @property {string} title
 * @property {boolean} isBoss
 */

/**
 * Creates a 4-match Arcade Ladder for the chosen player fighter:
 * Match 1 (Easy) -> Match 2 (Medium) -> Match 3 (Medium) -> Match 4 (Hard Rival Boss).
 * @param {string} [playerFighterId='volt']
 * @returns {ArcadeMatchNode[]}
 */
export function createArcadeLadder(playerFighterId = 'volt') {
  const player = getFighter(playerFighterId);
  const rivalId = RIVAL_BY_FIGHTER[player.id] || 'nyx';
  const others = FIGHTERS.filter((f) => f.id !== player.id).map((f) => f.id);
  const nonRivals = others.filter((id) => id !== rivalId);

  const opp1 = nonRivals[0] || others[0] || 'bront';
  const opp2 = nonRivals[1] || others[1] || 'sola';
  const opp3 = rivalId;
  const opp4 = rivalId;

  const difficulties = /** @type {AIDifficulty[]} */ (['easy', 'medium', 'medium', 'hard']);
  const opponents = [opp1, opp2, opp3, opp4];

  return opponents.map((opponentId, idx) => {
    const oppFighter = getFighter(opponentId);
    const isBoss = idx === 3;
    const arenaId = isBoss ? 'iron-foundry' : ARENA_ROTATION[idx % ARENA_ROTATION.length];
    return {
      stageNumber: idx + 1,
      opponentId,
      arenaId,
      difficulty: difficulties[idx],
      title: isBoss
        ? `Rival Boss: ${oppFighter.name}`
        : `Stage ${idx + 1}: ${oppFighter.name}`,
      isBoss,
    };
  });
}

/** Default 4-match Arcade Ladder (starting as Volt). */
export const ARCADE_LADDER = Object.freeze(createArcadeLadder('volt'));
