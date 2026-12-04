/**
 * @fileoverview Interactive 7-step Training Tutorial evaluator and Training Dojo
 * formatted frame-data move list helpers for Pocket Brawlers.
 */

import { getFighter } from '../characters/roster.js';
import { getMove, MOVES } from '../engine/framedata.js';

/**
 * @typedef {Object} TutorialStep
 * @property {number} step
 * @property {string} id
 * @property {string} title
 * @property {string} instruction
 * @property {string} hint
 * @property {string} goalText
 */

/** @type {TutorialStep[]} */
export const TRAINING_TUTORIALS = Object.freeze([
  {
    step: 1,
    id: 'movement',
    title: 'Movement',
    instruction: 'Move left or right across the stage.',
    hint: 'Hold A / D or Left / Right Arrow.',
    goalText: 'Walk or dash left/right',
  },
  {
    step: 2,
    id: 'basic_attacks',
    title: 'Basic Attacks',
    instruction: 'Strike with a Light or Heavy attack.',
    hint: 'Press J (Light) or K (Heavy).',
    goalText: 'Perform a Light or Heavy attack',
  },
  {
    step: 3,
    id: 'blocking',
    title: 'Blocking',
    instruction: 'Guard against incoming strikes by blocking or holding Back.',
    hint: 'Hold S / Shift (Block) or hold Back away from your opponent.',
    goalText: 'Hold Block or Back',
  },
  {
    step: 4,
    id: 'jump_crouch',
    title: 'Jumping & Crouching',
    instruction: 'Jump into the air or crouch low to evade attacks.',
    hint: 'Press W / Up to jump or S / Down to crouch.',
    goalText: 'Jump or Crouch',
  },
  {
    step: 5,
    id: 'combos',
    title: 'Combos',
    instruction: 'Chain attacks together to land a 2+ hit combo.',
    hint: 'Press Light (J) then immediately cancel into Heavy (K) or Special (L).',
    goalText: 'Land a 2+ hit combo',
  },
  {
    step: 6,
    id: 'special',
    title: 'Special Abilities',
    instruction: 'Unleash your fighter’s signature Special ability.',
    hint: 'Press L (Special).',
    goalText: 'Use a Special move',
  },
  {
    step: 7,
    id: 'counter_throw',
    title: 'Throw & Ultimate',
    instruction: 'Break guards with a Throw or unleash an Ultimate.',
    hint: 'Press Light + Heavy together to Throw, or U when Meter is 100.',
    goalText: 'Perform a Throw or Ultimate',
  },
]);

/**
 * Evaluates whether the player (P1) has completed the given tutorial step.
 * @param {number} stepIndex 0-based index into TRAINING_TUTORIALS
 * @param {Object} state Current MatchState
 * @param {Object|null} [prevState=null] Previous MatchState
 * @param {Object|null} [input=null] Current P1 InputState
 * @returns {boolean}
 */
export function evaluateTutorialStep(stepIndex, state, prevState = null, input = null) {
  if (stepIndex < 0 || stepIndex >= TRAINING_TUTORIALS.length) {
    return false;
  }
  const p1 = state?.p1;
  const p2 = state?.p2;
  if (!p1) return false;

  switch (stepIndex) {
    case 0: {
      // 1. Movement (left / right)
      if (input && (input.left || input.right)) return true;
      if (p1.state === 'walk' || p1.state === 'dash') return true;
      if (prevState?.p1 && Math.abs(p1.x - prevState.p1.x) >= 2) return true;
      return false;
    }

    case 1: {
      // 2. Basic Attacks (light / heavy)
      if (input && (input.light || input.heavy)) return true;
      if (
        p1.state === 'attack' &&
        (p1.moveId === 'light' ||
          p1.moveId === 'heavy' ||
          p1.moveId === 'crouchLight' ||
          p1.moveId === 'crouchHeavy')
      ) {
        return true;
      }
      return false;
    }

    case 2: {
      // 3. Blocking (block or hold Back)
      if (p1.blocking || p1.state === 'blockstun') return true;
      if (input?.block) return true;
      const holdingBack =
        input && ((p1.facing === 1 && input.left) || (p1.facing === -1 && input.right));
      return Boolean(holdingBack);
    }

    case 3: {
      // 4. Jumping & Crouching (up / down)
      if (input && (input.up || input.down)) return true;
      if (!p1.grounded || p1.state === 'jump' || p1.crouch || p1.state === 'crouch') {
        return true;
      }
      return false;
    }

    case 4: {
      // 5. Combos (land 2+ hit combo)
      if ((p2?.comboCount || 0) >= 2 || (p1.comboCount || 0) >= 2) return true;
      if (Array.isArray(state?.events)) {
        return state.events.some((ev) => ev && ev.type === 'hit' && (ev.combo || 0) >= 2);
      }
      return false;
    }

    case 5: {
      // 6. Special Abilities (special)
      if (input?.special) return true;
      return p1.state === 'attack' && p1.moveId === 'special';
    }

    case 6: {
      // 7. Counter / Throw (throw or ult)
      if (input && (input.ult || (input.light && input.heavy))) return true;
      return p1.state === 'attack' && (p1.moveId === 'throw' || p1.moveId === 'ultimate');
    }

    default:
      return false;
  }
}

/**
 * Canonical display order and input labels for the Training Dojo frame-data view.
 */
const MOVE_DISPLAY_ORDER = [
  { id: 'light', input: 'Light' },
  { id: 'heavy', input: 'Heavy' },
  { id: 'crouchLight', input: 'Down + Light' },
  { id: 'crouchHeavy', input: 'Down + Heavy' },
  { id: 'airAttack', input: 'Air + Attack' },
  { id: 'special', input: 'Special' },
  { id: 'throw', input: 'Light + Heavy' },
  { id: 'ultimate', input: 'Ultimate (100% Meter)' },
];

/**
 * @typedef {Object} FormattedMoveEntry
 * @property {string} id
 * @property {string} input
 * @property {string} name
 * @property {number} startup
 * @property {number} active
 * @property {number} recovery
 * @property {number} totalFrames
 * @property {number} damage
 * @property {number} chipDamage
 * @property {number} meterCost
 * @property {string[]} cancelsTo
 * @property {string} properties
 * @property {string} description
 */

/**
 * Returns a formatted move list with startup/active/recovery/damage frame data
 * for the Training Dojo frame-data view.
 * @param {string} fighterId
 * @returns {FormattedMoveEntry[]}
 */
export function getMoveListForFighter(fighterId) {
  const fighter = getFighter(fighterId);
  const fighterMoves = MOVES[fighter.id] || MOVES.volt;
  const rosterDescByName = new Map(
    (fighter.moveList || []).map((entry) => [entry.name, entry.description])
  );

  const result = [];
  for (const spec of MOVE_DISPLAY_ORDER) {
    const move = getMove(fighter.id, spec.id) || fighterMoves[spec.id];
    if (!move) continue;

    const tags = [];
    if (move.isThrow) tags.push('Unblockable Throw');
    if (move.armor) tags.push('Armor');
    if (move.counter) tags.push('Counter');
    if (move.projectile) tags.push('Projectile');
    if (move.knockdown) tags.push('Knockdown');
    if (Array.isArray(move.cancelsTo) && move.cancelsTo.length > 0) {
      tags.push(`Cancels: ${move.cancelsTo.join(', ')}`);
    }

    result.push({
      id: move.id,
      input: spec.input,
      name: move.name,
      startup: move.startup,
      active: move.active,
      recovery: move.recovery,
      totalFrames: move.startup + move.active + move.recovery,
      damage: move.damage,
      chipDamage: move.chipDamage,
      meterCost: move.meterCost,
      cancelsTo: [...(move.cancelsTo || [])],
      properties: tags.join(' • ') || 'Standard',
      description: rosterDescByName.get(move.name) || `${move.name} (${move.damage} DMG)`,
    });
  }

  return result;
}
