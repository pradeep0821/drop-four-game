/**
 * @fileoverview Deterministic UTC Daily Duel generator, objective checker, and
 * share-text formatter for Pocket Brawlers.
 */

import { FIGHTERS } from '../characters/roster.js';

const DAILY_ARENAS = ['neon-rooftop', 'sunken-temple', 'iron-foundry'];

/**
 * @typedef {Object} DailyObjectiveDef
 * @property {string} id
 * @property {string} label
 */

/** @type {DailyObjectiveDef[]} */
const DAILY_OBJECTIVES = [
  { id: 'combo_3', label: 'Win with a 3+ hit combo' },
  { id: 'high_hp', label: 'Win with >=50% HP' },
  { id: 'special_finish', label: 'Win using a Special finish' },
  { id: 'defeat_rival', label: 'Defeat the Daily Rival' },
];

const DAILY_TITLES = [
  'Midnight Blitz',
  'Reactor Showdown',
  'Abyssal Gauntlet',
  'Foundry Clash',
  'Solar Circuit',
  'Shadow Protocol',
  'Apex Trial',
];

/**
 * Computes a deterministic 32-bit FNV-1a hash from a string.
 * @param {string} str
 * @returns {number}
 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Returns the UTC date string in `YYYY-MM-DD` format.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function getUTCDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * @typedef {Object} DailyDuelConfig
 * @property {string} dateStr
 * @property {number} seed
 * @property {string} opponentId
 * @property {string} arenaId
 * @property {'medium'|'hard'} difficulty
 * @property {string} objectiveId
 * @property {string} objective
 * @property {string} title
 */

/**
 * Generates the deterministic UTC Daily Duel configuration for a given date string.
 * @param {string} [dateStr=getUTCDateString()]
 * @returns {DailyDuelConfig}
 */
export function getDailyDuelConfig(dateStr = getUTCDateString()) {
  const normalizedDate = typeof dateStr === 'string' && dateStr.trim() ? dateStr.trim() : getUTCDateString();
  const seed = hashString(`pocket-brawlers-daily:${normalizedDate}`);

  const opponent = FIGHTERS[seed % FIGHTERS.length];
  const arenaId = DAILY_ARENAS[(seed >>> 4) % DAILY_ARENAS.length];
  const difficulty = ((seed >>> 8) % 2) === 0 ? 'medium' : 'hard';
  const objDef = DAILY_OBJECTIVES[(seed >>> 12) % DAILY_OBJECTIVES.length];
  const titlePrefix = DAILY_TITLES[(seed >>> 16) % DAILY_TITLES.length];

  return {
    dateStr: normalizedDate,
    seed,
    opponentId: opponent.id,
    arenaId,
    difficulty,
    objectiveId: objDef.id,
    objective: objDef.label,
    title: `Daily Duel: ${titlePrefix}`,
  };
}

/**
 * Evaluates whether the player satisfied the Daily Duel objective.
 * @param {string} objectiveId Objective ID or label
 * @param {Object} matchSummary
 * @param {boolean} [matchSummary.won]
 * @param {number} [matchSummary.bestCombo]
 * @param {number} [matchSummary.hpPercent] 0..100
 * @param {number} [matchSummary.remainingHp]
 * @param {number} [matchSummary.maxHp]
 * @param {string|null} [matchSummary.finishingMove]
 * @param {boolean} [matchSummary.specialFinish]
 * @returns {boolean}
 */
export function checkDailyObjective(objectiveId, matchSummary) {
  if (!matchSummary || !matchSummary.won) {
    return false;
  }

  const key = String(objectiveId || '').toLowerCase();

  if (key === 'combo_3' || key.includes('3+ hit combo')) {
    return (matchSummary.bestCombo || 0) >= 3;
  }

  if (key === 'high_hp' || key.includes('50% hp')) {
    if (typeof matchSummary.hpPercent === 'number') {
      return matchSummary.hpPercent >= 50;
    }
    if (
      typeof matchSummary.remainingHp === 'number' &&
      typeof matchSummary.maxHp === 'number' &&
      matchSummary.maxHp > 0
    ) {
      return matchSummary.remainingHp / matchSummary.maxHp >= 0.5;
    }
    return false;
  }

  if (key === 'special_finish' || key.includes('special finish')) {
    return (
      matchSummary.specialFinish === true ||
      matchSummary.finishingMove === 'special' ||
      matchSummary.finishingMove === 'ultimate'
    );
  }

  if (key === 'defeat_rival' || key.includes('defeat the daily rival')) {
    return true;
  }

  return false;
}

/**
 * Formats a shareable summary string for a completed Daily Duel.
 * @param {Object} params
 * @param {string} params.dateStr
 * @param {string} params.fighterName
 * @param {string} params.opponentName
 * @param {boolean} params.won
 * @param {boolean} params.objectiveMet
 * @param {number} [params.bestCombo=0]
 * @returns {string}
 */
export function formatDailyShareText({
  dateStr,
  fighterName,
  opponentName,
  won,
  objectiveMet,
  bestCombo = 0,
}) {
  const resultBadge = won ? 'VICTORY' : 'DEFEAT';
  const objBadge = objectiveMet ? 'Objective Cleared' : 'Objective Missed';
  const combo = Math.max(0, Math.floor(bestCombo || 0));

  return [
    `Pocket Brawlers Daily Duel (${dateStr})`,
    `${fighterName} vs ${opponentName} — ${resultBadge}`,
    `Bonus: ${objBadge} | Best Combo: ${combo} hits`,
  ].join('\n');
}
