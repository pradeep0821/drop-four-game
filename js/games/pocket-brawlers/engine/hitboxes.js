/**
 * @fileoverview Hurtbox, active hitbox, and AABB collision helpers for Pocket Brawlers.
 */

/**
 * @typedef {Object} Box
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 */

/**
 * Computes a fighter's current hurtbox in world coordinates.
 * Shrinks vertically when crouching or performing crouching attacks.
 * @param {{ x: number, y: number, facing: number, state: string, crouch?: boolean, moveId?: string|null }} fighter
 * @param {{ hurtboxWidth?: number, hurtboxHeight?: number }} [rosterStats]
 * @returns {Box}
 */
export function getFighterHurtbox(fighter, rosterStats = {}) {
  const baseWidth = rosterStats.hurtboxWidth ?? 52;
  const baseHeight = rosterStats.hurtboxHeight ?? 112;

  const isCrouching =
    Boolean(fighter.crouch) ||
    fighter.state === 'crouch' ||
    fighter.moveId === 'crouchLight' ||
    fighter.moveId === 'crouchHeavy';

  const height = isCrouching ? Math.round(baseHeight * 0.64) : baseHeight;
  const width = baseWidth;

  return {
    x: fighter.x - width / 2,
    y: fighter.y - height,
    width,
    height,
  };
}

/**
 * Computes the active attack hitbox for a fighter if their current move is in active frames.
 * Automatically flips horizontally based on `fighter.facing` (`1` = right, `-1` = left).
 * @param {{ x: number, y: number, facing: number, state: string, moveTimer: number }} fighter
 * @param {{ startup: number, active: number, hitbox?: { offsetX: number, offsetY: number, width: number, height: number } }|null|undefined} move
 * @returns {Box|null}
 */
export function getActiveHitbox(fighter, move) {
  if (!move || !move.hitbox) return null;
  if (fighter.state !== 'attack') return null;

  const t = fighter.moveTimer;
  if (t < move.startup || t >= move.startup + move.active) {
    return null;
  }

  const { offsetX, offsetY, width, height } = move.hitbox;
  const boxX =
    fighter.facing >= 0
      ? fighter.x + offsetX
      : fighter.x - offsetX - width;

  return {
    x: boxX,
    y: fighter.y + offsetY,
    width,
    height,
  };
}

/**
 * Computes the AABB hitbox for a circular projectile.
 * @param {{ x: number, y: number, radius: number }} proj
 * @returns {Box}
 */
export function getProjectileHitbox(proj) {
  const r = proj.radius;
  return {
    x: proj.x - r,
    y: proj.y - r,
    width: r * 2,
    height: r * 2,
  };
}

/**
 * Axis-Aligned Bounding Box (AABB) overlap test.
 * @param {Box|null|undefined} a
 * @param {Box|null|undefined} b
 * @returns {boolean}
 */
export function boxesOverlap(a, b) {
  if (!a || !b) return false;
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
