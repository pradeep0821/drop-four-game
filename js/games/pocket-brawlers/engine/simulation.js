/**
 * @fileoverview Pure deterministic 60Hz combat simulation engine for Pocket Brawlers.
 * Supports rollback snapshots, FNV-1a state hashing, and full match replay.
 */

import {
  COMBO_SCALING,
  DASH_COOLDOWN,
  DASH_DURATION,
  DEFAULT_ROUND_SEC,
  FLOOR_Y,
  GRAVITY,
  INTRO_FRAMES,
  KNOCKDOWN_FRAMES,
  KO_SLOWMO_FRAMES,
  MAX_METER,
  ROUND_OVER_FRAMES,
  ROUNDS_TO_WIN,
  STAGE_LEFT,
  STAGE_RIGHT,
  TICK_RATE,
  WAKEUP_INVULN_FRAMES,
} from '../config.js';
import { getFighter } from '../characters/roster.js';
import { getMove, MOVES } from './framedata.js';
import {
  consumeBufferedAction,
  createInputBuffer,
  decodeInput,
  encodeInput,
  pushInputBuffer,
} from './input.js';
import {
  boxesOverlap,
  getActiveHitbox,
  getFighterHurtbox,
  getProjectileHitbox,
} from './hitboxes.js';

/**
 * @typedef {Object} FighterState
 * @property {1|2} player
 * @property {string} fighterId
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {1|-1} facing
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} meter
 * @property {string} state
 * @property {boolean} grounded
 * @property {boolean} crouch
 * @property {boolean} blocking
 * @property {string|null} moveId
 * @property {number} moveTimer
 * @property {number} attackId
 * @property {boolean} moveHitConnected
 * @property {number} lastHitAttackId
 * @property {number} stunTimer
 * @property {number} dashTimer
 * @property {number} dashDir
 * @property {number} dashCooldown
 * @property {number} invulnTimer
 * @property {boolean} counterActive
 * @property {boolean} armorActive
 * @property {boolean} hasSpawnedProjectile
 * @property {number} comboCount
 * @property {number} comboDamage
 * @property {number} comboTimer
 * @property {{ entries: Array<{ mask: number, rawMask: number, frame: number }>, lastMask: number }} inputBuffer
 */

/**
 * @typedef {Object} ProjectileState
 * @property {number} id
 * @property {number} attackId
 * @property {1|2} owner
 * @property {string} fighterId
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} radius
 * @property {number} life
 * @property {number} damage
 * @property {number} chipDamage
 * @property {number} knockbackX
 * @property {number} knockbackY
 * @property {number} hitstun
 * @property {number} blockstun
 * @property {number} hitstop
 * @property {number} meterGain
 */

/**
 * @typedef {Object} MatchState
 * @property {number} frame
 * @property {number} round
 * @property {'intro'|'fighting'|'ko'|'round_over'|'match_over'} phase
 * @property {number} phaseTimer
 * @property {number} roundTimer
 * @property {number} roundSeconds
 * @property {string} arenaId
 * @property {number} seed
 * @property {number} rngState
 * @property {boolean} trainingMode
 * @property {number} hitstop
 * @property {number} koSlowMo
 * @property {number} p1Rounds
 * @property {number} p2Rounds
 * @property {1|2|'draw'|null} winner
 * @property {1|2|'draw'|null} roundWinner
 * @property {FighterState} p1
 * @property {FighterState} p2
 * @property {ProjectileState[]} projectiles
 * @property {Array<Object>} events
 * @property {number} nextAttackId
 * @property {number} nextProjectileId
 */

const P1_SPAWN_X = 280;
const P2_SPAWN_X = 680;

/**
 * Creates an initial fighter state for a round.
 * @param {1|2} player
 * @param {string} fighterId
 * @param {number} [preservedMeter=0]
 * @returns {FighterState}
 */
function createFighterState(player, fighterId, preservedMeter = 0) {
  const cfg = getFighter(fighterId);
  return {
    player,
    fighterId: cfg.id,
    x: player === 1 ? P1_SPAWN_X : P2_SPAWN_X,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    facing: player === 1 ? 1 : -1,
    hp: cfg.hp,
    maxHp: cfg.hp,
    meter: preservedMeter,
    state: 'idle',
    grounded: true,
    crouch: false,
    blocking: false,
    moveId: null,
    moveTimer: 0,
    attackId: 0,
    moveHitConnected: false,
    lastHitAttackId: 0,
    stunTimer: 0,
    dashTimer: 0,
    dashDir: 0,
    dashCooldown: 0,
    invulnTimer: 0,
    counterActive: false,
    armorActive: false,
    hasSpawnedProjectile: false,
    comboCount: 0,
    comboDamage: 0,
    comboTimer: 0,
    inputBuffer: createInputBuffer(),
  };
}

/**
 * Creates a fresh deterministic match state.
 * @param {Object} [options]
 * @param {string} [options.p1FighterId='volt']
 * @param {string} [options.p2FighterId='bront']
 * @param {string} [options.arenaId='neon-dojo']
 * @param {number} [options.roundSeconds=60]
 * @param {number} [options.seed=1337]
 * @param {boolean} [options.trainingMode=false]
 * @returns {MatchState}
 */
export function createMatchState({
  p1FighterId = 'volt',
  p2FighterId = 'bront',
  arenaId = 'neon-dojo',
  roundSeconds = DEFAULT_ROUND_SEC,
  seed = 1337,
  trainingMode = false,
} = {}) {
  return {
    frame: 0,
    round: 1,
    phase: trainingMode ? 'fighting' : 'intro',
    phaseTimer: trainingMode ? 0 : INTRO_FRAMES,
    roundTimer: roundSeconds * TICK_RATE,
    roundSeconds,
    arenaId,
    seed,
    rngState: seed >>> 0,
    trainingMode,
    hitstop: 0,
    koSlowMo: 0,
    p1Rounds: 0,
    p2Rounds: 0,
    winner: null,
    roundWinner: null,
    p1: createFighterState(1, p1FighterId, trainingMode ? MAX_METER : 0),
    p2: createFighterState(2, p2FighterId, trainingMode ? MAX_METER : 0),
    projectiles: [],
    events: [],
    nextAttackId: 1,
    nextProjectileId: 1,
  };
}

/**
 * Deep-clones a fighter state deterministically.
 * @param {FighterState} f
 * @returns {FighterState}
 */
function cloneFighter(f) {
  return {
    ...f,
    inputBuffer: {
      lastMask: f.inputBuffer.lastMask,
      entries: f.inputBuffer.entries.map((e) => ({ ...e })),
    },
  };
}

/**
 * Creates an isolated deep snapshot of a MatchState for rollback or saving.
 * @param {MatchState} state
 * @returns {MatchState}
 */
export function createSnapshot(state) {
  return {
    ...state,
    p1: cloneFighter(state.p1),
    p2: cloneFighter(state.p2),
    projectiles: state.projectiles.map((p) => ({ ...p })),
    events: state.events.map((ev) => ({ ...ev })),
  };
}

/**
 * Restores a MatchState from a snapshot (returns an isolated clone).
 * @param {MatchState} snap
 * @returns {MatchState}
 */
export function restoreSnapshot(snap) {
  return createSnapshot(snap);
}

/**
 * Clamps a number between min and max.
 * @param {number} val
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

/**
 * Checks if a fighter is holding back relative to their facing direction.
 * @param {FighterState} f
 * @param {import('./input.js').InputState} inp
 * @returns {boolean}
 */
function isHoldingBack(f, inp) {
  return (f.facing === 1 && inp.left && !inp.right) || (f.facing === -1 && inp.right && !inp.left);
}

/**
 * Checks if the opponent poses an active threat (attacking or has a projectile).
 * @param {MatchState} state
 * @param {FighterState} opponent
 * @returns {boolean}
 */
function hasIncomingThreat(state, opponent) {
  if (opponent.state === 'attack') return true;
  return state.projectiles.some((p) => p.owner === opponent.player);
}

/**
 * Starts an attack move on a fighter.
 * @param {MatchState} state
 * @param {FighterState} f
 * @param {string} moveId
 */
function startMove(state, f, moveId) {
  const move = getMove(f.fighterId, moveId);
  if (!move) return;

  if (move.meterCost > 0) {
    if (f.meter < move.meterCost) return;
    f.meter -= move.meterCost;
  }

  f.state = 'attack';
  f.moveId = moveId;
  f.moveTimer = 0;
  f.attackId = state.nextAttackId++;
  f.moveHitConnected = false;
  f.hasSpawnedProjectile = false;
  f.counterActive = false;
  f.armorActive = Boolean(move.armor);
  f.crouch = moveId === 'crouchLight' || moveId === 'crouchHeavy';

  if (f.grounded) {
    f.vx = 0;
  }

  if (moveId === 'special') {
    state.events.push({ type: 'special', player: f.player, fighterId: f.fighterId, x: f.x, y: f.y });
  } else if (moveId === 'ultimate') {
    state.events.push({ type: 'ult', player: f.player, fighterId: f.fighterId, x: f.x, y: f.y });
  }
}

/**
 * Maps a buffered action string to a concrete moveId for the fighter.
 * @param {string} action
 * @param {FighterState} f
 * @param {import('./input.js').InputState} inp
 * @returns {string|null}
 */
function mapActionToMoveId(action, f, inp) {
  if (action === 'ult') return 'ultimate';
  if (action === 'throw') return f.grounded ? 'throw' : null;
  if (action === 'special') return f.grounded ? 'special' : null;
  if (action === 'heavy') {
    if (!f.grounded) return 'airAttack';
    return inp.down ? 'crouchHeavy' : 'heavy';
  }
  if (action === 'light') {
    if (!f.grounded) return 'airAttack';
    return inp.down ? 'crouchLight' : 'light';
  }
  return null;
}

/**
 * Checks whether a move can be cancelled into a buffered action.
 * @param {MatchState} state
 * @param {FighterState} f
 * @param {import('./input.js').InputState} inp
 * @param {import('./framedata.js').MoveDef} currentMove
 * @returns {boolean}
 */
function tryCancelMove(state, f, inp, currentMove) {
  if (!f.moveHitConnected || !currentMove.cancelsTo || currentMove.cancelsTo.length === 0) {
    return false;
  }

  const allowedActions = [];
  if (currentMove.cancelsTo.includes('ultimate') && f.meter >= MAX_METER) {
    allowedActions.push('ult');
  }
  if (currentMove.cancelsTo.includes('special')) {
    allowedActions.push('special');
  }
  if (
    currentMove.cancelsTo.includes('heavy') ||
    currentMove.cancelsTo.includes('crouchHeavy')
  ) {
    allowedActions.push('heavy');
  }
  if (
    currentMove.cancelsTo.includes('light') ||
    currentMove.cancelsTo.includes('crouchLight')
  ) {
    allowedActions.push('light');
  }

  if (allowedActions.length === 0) return false;

  const action = consumeBufferedAction(f.inputBuffer, state.frame, allowedActions);
  if (!action) return false;

  const nextMoveId = mapActionToMoveId(action, f, inp);
  if (!nextMoveId || !currentMove.cancelsTo.includes(nextMoveId)) {
    return false;
  }

  startMove(state, f, nextMoveId);
  return true;
}

/**
 * Updates a single fighter's state machine, actions, and movement for one tick.
 * @param {MatchState} state
 * @param {FighterState} f
 * @param {FighterState} opp
 * @param {import('./input.js').InputState} inp
 * @param {boolean} allowControl
 */
function updateFighter(state, f, opp, inp, allowControl) {
  const cfg = getFighter(f.fighterId);

  if (f.dashCooldown > 0) f.dashCooldown--;
  if (f.invulnTimer > 0) f.invulnTimer--;

  // Combo decay when opponent recovers
  if (f.comboCount > 0) {
    if (opp.state !== 'hitstun' && opp.state !== 'knockdown') {
      f.comboCount = 0;
      f.comboDamage = 0;
      f.comboTimer = 0;
    } else {
      f.comboTimer++;
    }
  }

  if (f.state === 'ko' || f.state === 'victory') {
    f.vx *= 0.85;
    if (Math.abs(f.vx) < 0.1) f.vx = 0;
    f.blocking = false;
    return;
  }

  // Hitstun / Blockstun
  if (f.state === 'hitstun' || f.state === 'blockstun') {
    f.blocking = f.state === 'blockstun';
    f.vx *= f.grounded ? 0.82 : 0.96;
    f.stunTimer--;
    if (f.stunTimer <= 0) {
      f.state = f.grounded ? 'idle' : 'jump';
      f.blocking = false;
    }
    return;
  }

  // Knockdown -> Wakeup invulnerability
  if (f.state === 'knockdown') {
    f.blocking = false;
    f.vx *= 0.85;
    if (f.grounded) {
      f.stunTimer--;
      if (f.stunTimer <= 0) {
        f.state = 'wakeup';
        f.invulnTimer = WAKEUP_INVULN_FRAMES;
        f.crouch = false;
      }
    }
    return;
  }

  if (f.state === 'wakeup') {
    f.vx = 0;
    f.blocking = false;
    if (f.invulnTimer <= WAKEUP_INVULN_FRAMES - 6) {
      f.state = 'idle';
    }
    return;
  }

  // Dash state
  if (f.state === 'dash') {
    f.blocking = false;
    f.crouch = false;
    f.vx = f.dashDir * cfg.dashSpeed;
    f.dashTimer--;

    // Allow dash cancel into attack after frame 4
    if (allowControl && f.dashTimer <= DASH_DURATION - 4) {
      const action = consumeBufferedAction(f.inputBuffer, state.frame, [
        'ult',
        'throw',
        'special',
        'heavy',
        'light',
      ]);
      if (action) {
        const moveId = mapActionToMoveId(action, f, inp);
        if (moveId) {
          startMove(state, f, moveId);
          return;
        }
      }
    }

    if (f.dashTimer <= 0) {
      f.vx = 0;
      f.state = 'idle';
    }
    return;
  }

  // Attack state
  if (f.state === 'attack') {
    f.blocking = false;
    const move = getMove(f.fighterId, f.moveId);
    if (!move) {
      f.state = f.grounded ? 'idle' : 'jump';
      f.moveId = null;
      return;
    }

    // Check cancel window before advancing
    if (allowControl && tryCancelMove(state, f, inp, move)) {
      return;
    }

    // Character-specific special kinematics & flags
    if (f.fighterId === 'volt' && f.moveId === 'special') {
      if (f.moveTimer >= move.startup && f.moveTimer < move.startup + move.active) {
        f.vx = f.facing * 9.5;
      } else {
        f.vx *= 0.75;
      }
    } else if (f.grounded) {
      f.vx *= 0.75;
    }

    f.armorActive = Boolean(move.armor) && f.moveTimer < move.startup + move.active;
    f.counterActive =
      Boolean(move.counter) &&
      f.moveTimer >= move.startup &&
      f.moveTimer < move.startup + move.active;

    // Spawn projectile on startup completion
    if (move.projectile && !f.hasSpawnedProjectile && f.moveTimer >= move.startup) {
      f.hasSpawnedProjectile = true;
      state.projectiles.push({
        id: state.nextProjectileId++,
        attackId: state.nextAttackId++,
        owner: f.player,
        fighterId: f.fighterId,
        x: f.x + f.facing * 44,
        y: f.y - 76,
        vx: f.facing * move.projectile.speed,
        radius: move.projectile.radius,
        life: move.projectile.life,
        damage: move.damage,
        chipDamage: move.chipDamage,
        knockbackX: move.knockbackX,
        knockbackY: move.knockbackY,
        hitstun: move.hitstun,
        blockstun: move.blockstun,
        hitstop: move.hitstop,
        meterGain: move.meterGain,
      });
    }

    f.moveTimer++;
    const totalFrames = move.startup + move.active + move.recovery;
    if (f.moveTimer >= totalFrames) {
      f.moveId = null;
      f.moveTimer = 0;
      f.counterActive = false;
      f.armorActive = false;
      f.crouch = false;
      f.state = f.grounded ? 'idle' : 'jump';
    }
    return;
  }

  // Neutral / Walk / Crouch / Jump
  if (!allowControl) {
    f.vx = 0;
    f.blocking = false;
    return;
  }

  // Auto-face opponent when grounded in neutral states
  if (f.grounded && opp.x !== f.x) {
    f.facing = opp.x >= f.x ? 1 : -1;
  }

  // Check buffered actions
  const action = consumeBufferedAction(f.inputBuffer, state.frame);
  if (action) {
    if (action === 'ult' && f.grounded && f.meter >= MAX_METER) {
      startMove(state, f, 'ultimate');
      return;
    }
    if (action === 'throw' && f.grounded) {
      startMove(state, f, 'throw');
      return;
    }
    if (action === 'special' && f.grounded) {
      startMove(state, f, 'special');
      return;
    }
    if (action === 'heavy') {
      const moveId = !f.grounded ? 'airAttack' : inp.down ? 'crouchHeavy' : 'heavy';
      startMove(state, f, moveId);
      return;
    }
    if (action === 'light') {
      const moveId = !f.grounded ? 'airAttack' : inp.down ? 'crouchLight' : 'light';
      startMove(state, f, moveId);
      return;
    }
    if (action === 'dash' && f.grounded && f.dashCooldown === 0) {
      const dir = inp.left && !inp.right ? -1 : inp.right && !inp.left ? 1 : f.facing;
      f.state = 'dash';
      f.dashDir = dir;
      f.dashTimer = DASH_DURATION;
      f.dashCooldown = DASH_COOLDOWN;
      f.crouch = false;
      f.blocking = false;
      state.events.push({ type: 'dash', player: f.player, dir, x: f.x, y: f.y });
      return;
    }
    if (action === 'up' && f.grounded) {
      f.vy = cfg.jumpVel;
      f.grounded = false;
      f.crouch = false;
      f.blocking = false;
      f.state = 'jump';
      if (inp.left && !inp.right) f.vx = -cfg.walkSpeed * 0.95;
      else if (inp.right && !inp.left) f.vx = cfg.walkSpeed * 0.95;
      else f.vx = 0;
      state.events.push({ type: 'jump', player: f.player, x: f.x, y: f.y });
      return;
    }
  }

  // Grounded movement & blocking
  if (f.grounded) {
    const manualBlock = inp.block;
    const autoBackBlock = isHoldingBack(f, inp) && hasIncomingThreat(state, opp);
    f.blocking = manualBlock || autoBackBlock;

    if (inp.down) {
      f.crouch = true;
      f.vx = 0;
      f.state = 'crouch';
    } else if (manualBlock) {
      f.crouch = false;
      f.vx = 0;
      f.state = 'idle';
    } else if (inp.left && !inp.right) {
      f.crouch = false;
      f.vx = -cfg.walkSpeed;
      f.state = 'walk';
    } else if (inp.right && !inp.left) {
      f.crouch = false;
      f.vx = cfg.walkSpeed;
      f.state = 'walk';
    } else {
      f.crouch = false;
      f.vx = 0;
      f.state = 'idle';
    }
  }
}

/**
 * Integrates fighter velocity, gravity, floor landing, and stage bounds.
 * @param {FighterState} f
 */
function integratePhysics(f) {
  const cfg = getFighter(f.fighterId);
  const halfW = cfg.hurtboxWidth / 2;

  f.x += f.vx;

  if (!f.grounded) {
    f.vy += GRAVITY * cfg.weight;
    f.y += f.vy;
    if (f.y >= FLOOR_Y) {
      f.y = FLOOR_Y;
      f.vy = 0;
      f.grounded = true;
      if (f.state === 'jump') {
        f.state = 'idle';
        f.vx = 0;
      } else if (f.state === 'attack' && f.moveId === 'airAttack') {
        f.state = 'idle';
        f.moveId = null;
        f.moveTimer = 0;
        f.vx = 0;
      }
    }
  }

  f.x = clamp(f.x, STAGE_LEFT + halfW, STAGE_RIGHT - halfW);
}

/**
 * Separates overlapping fighter pushboxes symmetrically.
 * @param {FighterState} p1
 * @param {FighterState} p2
 */
function resolvePushboxes(p1, p2) {
  const cfg1 = getFighter(p1.fighterId);
  const cfg2 = getFighter(p2.fighterId);
  const minDist = (cfg1.hurtboxWidth + cfg2.hurtboxWidth) * 0.5;
  const verticalDiff = Math.abs(p1.y - p2.y);

  if (verticalDiff < 88) {
    const dx = p2.x - p1.x;
    const absDx = Math.abs(dx);
    if (absDx < minDist) {
      const overlap = (minDist - absDx) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      p1.x -= dir * overlap;
      p2.x += dir * overlap;

      const hw1 = cfg1.hurtboxWidth / 2;
      const hw2 = cfg2.hurtboxWidth / 2;
      p1.x = clamp(p1.x, STAGE_LEFT + hw1, STAGE_RIGHT - hw1);
      p2.x = clamp(p2.x, STAGE_LEFT + hw2, STAGE_RIGHT - hw2);
    }
  }
}

/**
 * Resolves an attack hit against a defender.
 * @param {MatchState} state
 * @param {FighterState} attacker
 * @param {FighterState} defender
 * @param {Object} hitData
 * @param {number} hitData.attackId
 * @param {number} hitData.damage
 * @param {number} hitData.chipDamage
 * @param {number} hitData.knockbackX
 * @param {number} hitData.knockbackY
 * @param {number} hitData.hitstun
 * @param {number} hitData.blockstun
 * @param {number} hitData.hitstop
 * @param {number} hitData.meterGain
 * @param {boolean} [hitData.knockdown]
 * @param {boolean} [hitData.isThrow]
 * @param {number} [hitData.dir]
 */
function applyHit(state, attacker, defender, hitData) {
  const dir = hitData.dir ?? attacker.facing;

  // Nyx Counter trigger (cannot counter throws)
  if (defender.counterActive && !hitData.isThrow) {
    defender.counterActive = false;
    defender.state = 'idle';
    defender.moveId = null;
    defender.moveTimer = 0;
    defender.invulnTimer = 14;

    // Warp behind attacker within stage bounds
    const cfgDef = getFighter(defender.fighterId);
    const hw = cfgDef.hurtboxWidth / 2;
    defender.x = clamp(attacker.x - dir * 70, STAGE_LEFT + hw, STAGE_RIGHT - hw);
    defender.facing = attacker.x >= defender.x ? 1 : -1;

    // Counter-hit the attacker
    const counterDamage = 85;
    attacker.hp = Math.max(0, attacker.hp - counterDamage);
    attacker.state = 'hitstun';
    attacker.moveId = null;
    attacker.moveTimer = 0;
    attacker.stunTimer = 22;
    attacker.vx = dir * 8.0;
    attacker.vy = -4.0;
    attacker.grounded = false;
    defender.meter = Math.min(MAX_METER, defender.meter + 18);
    state.hitstop = Math.max(state.hitstop, 8);

    state.events.push({
      type: 'counter',
      player: defender.player,
      target: attacker.player,
      damage: counterDamage,
      x: defender.x,
      y: defender.y - 60,
    });
    return;
  }

  // Guard / Block (throws are unblockable)
  if (defender.blocking && !hitData.isThrow) {
    const chip = hitData.chipDamage || 0;
    if (chip > 0) {
      defender.hp = Math.max(1, defender.hp - chip);
    }
    defender.state = 'blockstun';
    defender.stunTimer = hitData.blockstun;
    defender.vx = dir * hitData.knockbackX * 0.55;
    attacker.meter = Math.min(MAX_METER, attacker.meter + Math.ceil(hitData.meterGain * 0.4));
    defender.meter = Math.min(MAX_METER, defender.meter + 4);
    state.hitstop = Math.max(state.hitstop, Math.max(3, Math.floor(hitData.hitstop * 0.6)));

    state.events.push({
      type: 'block',
      player: defender.player,
      attacker: attacker.player,
      damage: chip,
      x: (attacker.x + defender.x) / 2,
      y: defender.y - 64,
    });
    return;
  }

  // Armor absorb (Bront special/ult, cannot armor throws)
  if (defender.armorActive && !hitData.isThrow) {
    const absorbedDamage = Math.round(hitData.damage * 0.6);
    defender.hp = Math.max(0, defender.hp - absorbedDamage);
    defender.armorActive = false;
    state.hitstop = Math.max(state.hitstop, 5);

    state.events.push({
      type: 'armor',
      player: defender.player,
      attacker: attacker.player,
      damage: absorbedDamage,
      x: defender.x,
      y: defender.y - 70,
    });
    return;
  }

  // Clean Hit + Combo Scaling
  const inCombo = defender.state === 'hitstun' || defender.state === 'knockdown';
  if (inCombo) {
    attacker.comboCount++;
  } else {
    attacker.comboCount = 1;
    attacker.comboDamage = 0;
  }
  attacker.comboTimer = 0;

  const scaleIdx = Math.min(attacker.comboCount - 1, COMBO_SCALING.length - 1);
  const scaledDamage = Math.max(1, Math.round(hitData.damage * COMBO_SCALING[scaleIdx]));

  defender.hp = Math.max(0, defender.hp - scaledDamage);
  attacker.comboDamage += scaledDamage;

  attacker.meter = Math.min(MAX_METER, attacker.meter + hitData.meterGain);
  defender.meter = Math.min(MAX_METER, defender.meter + Math.floor(hitData.meterGain * 0.5));

  // Interrupt defender's current move
  defender.moveId = null;
  defender.moveTimer = 0;
  defender.counterActive = false;
  defender.armorActive = false;
  defender.crouch = false;
  defender.blocking = false;

  defender.vx = dir * hitData.knockbackX;
  if (hitData.knockbackY < 0) {
    defender.vy = hitData.knockbackY;
    defender.grounded = false;
  }

  if (hitData.knockdown) {
    defender.state = 'knockdown';
    defender.stunTimer = KNOCKDOWN_FRAMES;
  } else {
    defender.state = 'hitstun';
    defender.stunTimer = hitData.hitstun;
  }

  state.hitstop = Math.max(state.hitstop, hitData.hitstop);

  if (hitData.isThrow) {
    state.events.push({
      type: 'throw',
      player: attacker.player,
      target: defender.player,
      damage: scaledDamage,
      x: defender.x,
      y: defender.y - 60,
    });
  }

  state.events.push({
    type: 'hit',
    player: attacker.player,
    target: defender.player,
    damage: scaledDamage,
    combo: attacker.comboCount,
    x: defender.x,
    y: defender.y - 64,
  });
}

/**
 * Checks melee hitboxes between both fighters.
 * @param {MatchState} state
 */
function resolveMeleeCollisions(state) {
  const pairs = [
    [state.p1, state.p2],
    [state.p2, state.p1],
  ];

  /** @type {Array<{ attacker: FighterState, defender: FighterState, hitData: Object }>} */
  const pendingHits = [];

  for (const [attacker, defender] of pairs) {
    if (attacker.state !== 'attack' || !attacker.moveId) continue;
    if (defender.invulnTimer > 0 || defender.state === 'knockdown' || defender.state === 'ko') {
      continue;
    }
    if (defender.lastHitAttackId === attacker.attackId) continue;

    const move = getMove(attacker.fighterId, attacker.moveId);
    if (!move || move.projectile) continue;

    // Throws only connect on grounded opponents who aren't already in hitstun/blockstun
    if (move.isThrow && (!defender.grounded || defender.state === 'hitstun' || defender.state === 'blockstun')) {
      continue;
    }

    const hitbox = getActiveHitbox(attacker, move);
    if (!hitbox) continue;

    const hurtbox = getFighterHurtbox(defender, getFighter(defender.fighterId));
    if (boxesOverlap(hitbox, hurtbox)) {
      pendingHits.push({
        attacker,
        defender,
        hitData: {
          attackId: attacker.attackId,
          damage: move.damage,
          chipDamage: move.chipDamage,
          knockbackX: move.knockbackX,
          knockbackY: move.knockbackY,
          hitstun: move.hitstun,
          blockstun: move.blockstun,
          hitstop: move.hitstop,
          meterGain: move.meterGain,
          knockdown: Boolean(move.knockdown),
          isThrow: Boolean(move.isThrow),
          dir: attacker.facing,
        },
      });
    }
  }

  for (const { attacker, defender, hitData } of pendingHits) {
    defender.lastHitAttackId = hitData.attackId;
    attacker.moveHitConnected = true;
    applyHit(state, attacker, defender, hitData);
  }
}

/**
 * Updates active projectiles, checks projectile clashes, and resolves hits.
 * @param {MatchState} state
 */
function updateProjectiles(state) {
  for (const p of state.projectiles) {
    p.x += p.vx;
    p.life--;
  }

  // Projectile vs projectile clash
  const destroyed = new Set();
  for (let i = 0; i < state.projectiles.length; i++) {
    for (let j = i + 1; j < state.projectiles.length; j++) {
      const a = state.projectiles[i];
      const b = state.projectiles[j];
      if (a.owner === b.owner) continue;
      if (boxesOverlap(getProjectileHitbox(a), getProjectileHitbox(b))) {
        destroyed.add(a.id);
        destroyed.add(b.id);
      }
    }
  }

  // Projectile vs fighter hurtbox
  for (const p of state.projectiles) {
    if (destroyed.has(p.id)) continue;
    if (p.life <= 0 || p.x < STAGE_LEFT - 40 || p.x > STAGE_RIGHT + 40) {
      destroyed.add(p.id);
      continue;
    }

    const attacker = p.owner === 1 ? state.p1 : state.p2;
    const defender = p.owner === 1 ? state.p2 : state.p1;

    if (
      defender.invulnTimer > 0 ||
      defender.state === 'knockdown' ||
      defender.state === 'ko' ||
      defender.lastHitAttackId === p.attackId
    ) {
      continue;
    }

    const hurtbox = getFighterHurtbox(defender, getFighter(defender.fighterId));
    if (boxesOverlap(getProjectileHitbox(p), hurtbox)) {
      defender.lastHitAttackId = p.attackId;
      destroyed.add(p.id);
      applyHit(state, attacker, defender, {
        attackId: p.attackId,
        damage: p.damage,
        chipDamage: p.chipDamage,
        knockbackX: p.knockbackX,
        knockbackY: p.knockbackY,
        hitstun: p.hitstun,
        blockstun: p.blockstun,
        hitstop: p.hitstop,
        meterGain: p.meterGain,
        knockdown: false,
        isThrow: false,
        dir: p.vx >= 0 ? 1 : -1,
      });
    }
  }

  if (destroyed.size > 0) {
    state.projectiles = state.projectiles.filter((p) => !destroyed.has(p.id));
  }
}

/**
 * Resets fighters for the start of a new round while preserving meter and round scores.
 * @param {MatchState} state
 */
function resetForNextRound(state) {
  const p1Meter = state.p1.meter;
  const p2Meter = state.p2.meter;
  const p1Id = state.p1.fighterId;
  const p2Id = state.p2.fighterId;

  state.round++;
  state.phase = 'intro';
  state.phaseTimer = INTRO_FRAMES;
  state.roundTimer = state.roundSeconds * TICK_RATE;
  state.hitstop = 0;
  state.koSlowMo = 0;
  state.roundWinner = null;
  state.projectiles = [];
  state.p1 = createFighterState(1, p1Id, p1Meter);
  state.p2 = createFighterState(2, p2Id, p2Meter);
}

/**
 * Triggers round-end accounting and checks for match victory.
 * @param {MatchState} state
 * @param {1|2|'draw'} roundWinner
 */
function finishRound(state, roundWinner) {
  state.roundWinner = roundWinner;
  if (roundWinner === 1) {
    state.p1Rounds++;
    if (state.p1.state !== 'ko') state.p1.state = 'victory';
  } else if (roundWinner === 2) {
    state.p2Rounds++;
    if (state.p2.state !== 'ko') state.p2.state = 'victory';
  }

  state.events.push({
    type: 'round_end',
    round: state.round,
    winner: roundWinner,
    p1Rounds: state.p1Rounds,
    p2Rounds: state.p2Rounds,
  });

  if (state.p1Rounds >= ROUNDS_TO_WIN) {
    state.phase = 'match_over';
    state.winner = 1;
  } else if (state.p2Rounds >= ROUNDS_TO_WIN) {
    state.phase = 'match_over';
    state.winner = 2;
  } else {
    state.phase = 'round_over';
    state.phaseTimer = ROUND_OVER_FRAMES;
  }
}

/**
 * Advances the simulation by exactly 1 deterministic tick (1/60s).
 * Pure function: does not mutate the input `state`.
 * @param {MatchState} state
 * @param {Partial<import('./input.js').InputState>|number|null} [p1Input]
 * @param {Partial<import('./input.js').InputState>|number|null} [p2Input]
 * @returns {MatchState}
 */
export function step(state, p1Input = null, p2Input = null) {
  const next = createSnapshot(state);
  next.events = [];
  next.frame++;

  const p1Mask = encodeInput(p1Input);
  const p2Mask = encodeInput(p2Input);
  const p1Inp = decodeInput(p1Mask);
  const p2Inp = decodeInput(p2Mask);

  pushInputBuffer(next.p1.inputBuffer, p1Mask, next.frame);
  pushInputBuffer(next.p2.inputBuffer, p2Mask, next.frame);

  if (next.phase === 'match_over') {
    return next;
  }

  if (next.phase === 'intro') {
    next.phaseTimer--;
    if (next.phaseTimer <= 0) {
      next.phase = 'fighting';
      next.events.push({ type: 'round_start', round: next.round });
    }
    return next;
  }

  if (next.phase === 'round_over') {
    next.phaseTimer--;
    if (next.phaseTimer <= 0) {
      resetForNextRound(next);
    }
    return next;
  }

  if (next.phase === 'ko') {
    next.koSlowMo = Math.max(0, next.koSlowMo - 1);
    next.phaseTimer--;

    // Advance physics at 1/3 speed during KO slow-motion
    if (next.phaseTimer % 3 === 0) {
      integratePhysics(next.p1);
      integratePhysics(next.p2);
    }

    if (next.phaseTimer <= 0) {
      const winner =
        next.p1.hp <= 0 && next.p2.hp <= 0
          ? 'draw'
          : next.p1.hp <= 0
            ? 2
            : 1;
      finishRound(next, winner);
    }
    return next;
  }

  // Phase === 'fighting'
  if (next.hitstop > 0) {
    next.hitstop--;
    return next;
  }

  if (!next.trainingMode) {
    next.roundTimer = Math.max(0, next.roundTimer - 1);
    if (next.roundTimer === 0) {
      const p1Ratio = next.p1.hp / next.p1.maxHp;
      const p2Ratio = next.p2.hp / next.p2.maxHp;
      const timeWinner =
        Math.abs(p1Ratio - p2Ratio) < 1e-6 ? 'draw' : p1Ratio > p2Ratio ? 1 : 2;
      finishRound(next, timeWinner);
      return next;
    }
  }

  updateFighter(next, next.p1, next.p2, p1Inp, true);
  updateFighter(next, next.p2, next.p1, p2Inp, true);

  integratePhysics(next.p1);
  integratePhysics(next.p2);
  resolvePushboxes(next.p1, next.p2);

  resolveMeleeCollisions(next);
  updateProjectiles(next);

  // KO / Training refill check
  if (next.p1.hp <= 0 || next.p2.hp <= 0) {
    if (next.trainingMode) {
      if (next.p1.hp <= 0) next.p1.hp = next.p1.maxHp;
      if (next.p2.hp <= 0) next.p2.hp = next.p2.maxHp;
    } else {
      if (next.p1.hp <= 0) {
        next.p1.hp = 0;
        next.p1.state = 'ko';
      }
      if (next.p2.hp <= 0) {
        next.p2.hp = 0;
        next.p2.state = 'ko';
      }
      next.phase = 'ko';
      next.koSlowMo = KO_SLOWMO_FRAMES;
      next.phaseTimer = KO_SLOWMO_FRAMES;
      next.events.push({
        type: 'ko',
        round: next.round,
        winner:
          next.p1.hp <= 0 && next.p2.hp <= 0 ? 'draw' : next.p1.hp <= 0 ? 2 : 1,
      });
    }
  }

  return next;
}

/**
 * Hashes an integer or string into an FNV-1a 32-bit accumulator.
 * @param {number} h
 * @param {number} val
 * @returns {number}
 */
function fnvInt(h, val) {
  const v = Math.round(val * 100) | 0;
  h ^= v & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (v >>> 8) & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (v >>> 16) & 0xff;
  h = Math.imul(h, 0x01000193);
  h ^= (v >>> 24) & 0xff;
  return Math.imul(h, 0x01000193);
}

/**
 * Hashes a string into an FNV-1a 32-bit accumulator.
 * @param {number} h
 * @param {string|null|undefined} str
 * @returns {number}
 */
function fnvStr(h, str) {
  if (!str) return fnvInt(h, 0);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return h;
}

/**
 * Computes a deterministic FNV-1a 32-bit hash of the match state's combat fields.
 * Used to verify lockstep/rollback determinism and replay integrity.
 * @param {MatchState} state
 * @returns {number} Unsigned 32-bit integer hash.
 */
export function hashState(state) {
  let h = 0x811c9dc5;

  h = fnvInt(h, state.frame);
  h = fnvInt(h, state.round);
  h = fnvStr(h, state.phase);
  h = fnvInt(h, state.phaseTimer);
  h = fnvInt(h, state.roundTimer);
  h = fnvInt(h, state.hitstop);
  h = fnvInt(h, state.koSlowMo);
  h = fnvInt(h, state.p1Rounds);
  h = fnvInt(h, state.p2Rounds);

  for (const f of [state.p1, state.p2]) {
    h = fnvStr(h, f.fighterId);
    h = fnvInt(h, f.x);
    h = fnvInt(h, f.y);
    h = fnvInt(h, f.vx);
    h = fnvInt(h, f.vy);
    h = fnvInt(h, f.facing);
    h = fnvInt(h, f.hp);
    h = fnvInt(h, f.meter);
    h = fnvStr(h, f.state);
    h = fnvInt(h, f.grounded ? 1 : 0);
    h = fnvInt(h, f.crouch ? 1 : 0);
    h = fnvInt(h, f.blocking ? 1 : 0);
    h = fnvStr(h, f.moveId);
    h = fnvInt(h, f.moveTimer);
    h = fnvInt(h, f.stunTimer);
    h = fnvInt(h, f.dashTimer);
    h = fnvInt(h, f.invulnTimer);
    h = fnvInt(h, f.comboCount);
  }

  h = fnvInt(h, state.projectiles.length);
  for (const p of state.projectiles) {
    h = fnvInt(h, p.id);
    h = fnvInt(h, p.owner);
    h = fnvInt(h, p.x);
    h = fnvInt(h, p.y);
    h = fnvInt(h, p.vx);
    h = fnvInt(h, p.life);
  }

  return h >>> 0;
}

/**
 * Replays a complete or partial match deterministically from an initial config and input log.
 * @param {Object} initialConfig
 * @param {Array<{ p1: Partial<import('./input.js').InputState>|number, p2: Partial<import('./input.js').InputState>|number }>} inputLog
 * @returns {MatchState}
 */
export function replayMatch(initialConfig, inputLog) {
  let state = createMatchState(initialConfig);
  for (let i = 0; i < inputLog.length; i++) {
    const entry = inputLog[i];
    state = step(state, entry?.p1 ?? 0, entry?.p2 ?? 0);
  }
  return state;
}
