/**
 * @fileoverview Core deterministic simulation constants for Pocket Brawlers.
 * Shared across the combat engine, frame data, hitboxes, and renderer.
 */

/** Simulation tick rate in Hz. */
export const TICK_RATE = 60;

/** Logical stage canvas width in pixels. */
export const STAGE_WIDTH = 960;

/** Logical stage canvas height in pixels. */
export const STAGE_HEIGHT = 540;

/** Left stage boundary X coordinate. */
export const STAGE_LEFT = 60;

/** Right stage boundary X coordinate. */
export const STAGE_RIGHT = 900;

/** Ground floor Y coordinate (fighter feet position). */
export const FLOOR_Y = 430;

/** Downward acceleration per tick when airborne. */
export const GRAVITY = 1.15;

/** Number of frames an action input remains buffered. */
export const INPUT_BUFFER_FRAMES = 6;

/** Default round duration in seconds. */
export const DEFAULT_ROUND_SEC = 60;

/** Number of rounds required to win a match (best-of-3). */
export const ROUNDS_TO_WIN = 2;

/** Damage scaling multipliers indexed by (comboCount - 1). */
export const COMBO_SCALING = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.35];

/** Maximum super meter value. */
export const MAX_METER = 100;

/** Duration of a dash in frames. */
export const DASH_DURATION = 14;

/** Cooldown between dashes in frames. */
export const DASH_COOLDOWN = 20;

/** Number of frames for round intro countdown. */
export const INTRO_FRAMES = 60;

/** Number of frames for KO slow-motion presentation. */
export const KO_SLOWMO_FRAMES = 45;

/** Number of frames for post-round banner before next round. */
export const ROUND_OVER_FRAMES = 90;

/** Invulnerability frames granted on wake-up from knockdown. */
export const WAKEUP_INVULN_FRAMES = 18;

/** Duration of knockdown state in frames before wake-up. */
export const KNOCKDOWN_FRAMES = 30;
