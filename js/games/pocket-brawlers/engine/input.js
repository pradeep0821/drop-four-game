/**
 * @fileoverview Input encoding, decoding, and 6-frame deterministic input buffer.
 */

import { INPUT_BUFFER_FRAMES } from '../config.js';

/**
 * @typedef {Object} InputState
 * @property {boolean} left
 * @property {boolean} right
 * @property {boolean} up
 * @property {boolean} down
 * @property {boolean} light
 * @property {boolean} heavy
 * @property {boolean} special
 * @property {boolean} block
 * @property {boolean} dash
 * @property {boolean} ult
 */

/**
 * @typedef {Object} InputBufferEntry
 * @property {number} mask Newly pressed action bitmask on this frame.
 * @property {number} rawMask Full held bitmask on this frame.
 * @property {number} frame Frame index when recorded.
 */

/**
 * @typedef {Object} InputBufferState
 * @property {InputBufferEntry[]} entries
 * @property {number} lastMask
 */

/** Bit flags for the 10-bit input mask. */
export const INPUT_BITS = Object.freeze({
  left: 1 << 0,
  right: 1 << 1,
  up: 1 << 2,
  down: 1 << 3,
  light: 1 << 4,
  heavy: 1 << 5,
  special: 1 << 6,
  block: 1 << 7,
  dash: 1 << 8,
  ult: 1 << 9,
});

/** Immutable neutral input state. */
export const EMPTY_INPUT = Object.freeze({
  left: false,
  right: false,
  up: false,
  down: false,
  light: false,
  heavy: false,
  special: false,
  block: false,
  dash: false,
  ult: false,
});

/**
 * Encodes an input object into a 10-bit integer bitmask.
 * If a number is passed, returns it masked to 10 bits.
 * @param {Partial<InputState>|number|null|undefined} inp
 * @returns {number}
 */
export function encodeInput(inp) {
  if (typeof inp === 'number') {
    return inp & 0x3ff;
  }
  if (!inp) return 0;
  let mask = 0;
  if (inp.left) mask |= INPUT_BITS.left;
  if (inp.right) mask |= INPUT_BITS.right;
  if (inp.up) mask |= INPUT_BITS.up;
  if (inp.down) mask |= INPUT_BITS.down;
  if (inp.light) mask |= INPUT_BITS.light;
  if (inp.heavy) mask |= INPUT_BITS.heavy;
  if (inp.special) mask |= INPUT_BITS.special;
  if (inp.block) mask |= INPUT_BITS.block;
  if (inp.dash) mask |= INPUT_BITS.dash;
  if (inp.ult) mask |= INPUT_BITS.ult;
  return mask;
}

/**
 * Decodes a 10-bit integer bitmask into a fresh input object.
 * @param {number} mask
 * @returns {InputState}
 */
export function decodeInput(mask) {
  const m = mask & 0x3ff;
  return {
    left: (m & INPUT_BITS.left) !== 0,
    right: (m & INPUT_BITS.right) !== 0,
    up: (m & INPUT_BITS.up) !== 0,
    down: (m & INPUT_BITS.down) !== 0,
    light: (m & INPUT_BITS.light) !== 0,
    heavy: (m & INPUT_BITS.heavy) !== 0,
    special: (m & INPUT_BITS.special) !== 0,
    block: (m & INPUT_BITS.block) !== 0,
    dash: (m & INPUT_BITS.dash) !== 0,
    ult: (m & INPUT_BITS.ult) !== 0,
  };
}

/**
 * Creates a fresh deterministic input buffer state.
 * @returns {InputBufferState}
 */
export function createInputBuffer() {
  return {
    entries: [],
    lastMask: 0,
  };
}

/**
 * Records newly pressed edges for the given frame into the buffer and prunes expired entries.
 * @param {InputBufferState} buf
 * @param {number} mask
 * @param {number} frame
 * @returns {InputBufferState}
 */
export function pushInputBuffer(buf, mask, frame) {
  const cleanMask = mask & 0x3ff;
  const pressed = cleanMask & ~buf.lastMask;
  buf.lastMask = cleanMask;

  // Prune entries older than INPUT_BUFFER_FRAMES
  const minFrame = frame - INPUT_BUFFER_FRAMES;
  while (buf.entries.length > 0 && buf.entries[0].frame < minFrame) {
    buf.entries.shift();
  }

  // Only buffer edge-triggered action/jump presses
  const actionBits =
    INPUT_BITS.ult |
    INPUT_BITS.special |
    INPUT_BITS.heavy |
    INPUT_BITS.light |
    INPUT_BITS.dash |
    INPUT_BITS.up;

  const pressedActions = pressed & actionBits;
  if (pressedActions !== 0) {
    buf.entries.push({
      mask: pressedActions,
      rawMask: cleanMask,
      frame,
    });
  }

  return buf;
}

/**
 * Consumes the highest-priority buffered action within the 6-frame window.
 * @param {InputBufferState} buf
 * @param {number} frame
 * @param {string[]|null} [allowedActions] Optional filter of allowed action names.
 * @returns {'ult'|'throw'|'special'|'heavy'|'light'|'dash'|'up'|null}
 */
export function consumeBufferedAction(buf, frame, allowedActions = null) {
  const minFrame = frame - INPUT_BUFFER_FRAMES;

  for (let i = buf.entries.length - 1; i >= 0; i--) {
    const entry = buf.entries[i];
    if (entry.frame < minFrame) break;
    if (entry.mask === 0) continue;

    // Throw: simultaneous light + heavy press (or both held while one was just pressed)
    const hasThrow =
      (entry.mask & INPUT_BITS.light) !== 0 &&
      (entry.mask & INPUT_BITS.heavy) !== 0;
    const heldThrow =
      ((entry.mask & (INPUT_BITS.light | INPUT_BITS.heavy)) !== 0) &&
      ((entry.rawMask & (INPUT_BITS.light | INPUT_BITS.heavy)) ===
        (INPUT_BITS.light | INPUT_BITS.heavy));

    if ((hasThrow || heldThrow) && (!allowedActions || allowedActions.includes('throw'))) {
      entry.mask &= ~(INPUT_BITS.light | INPUT_BITS.heavy);
      return 'throw';
    }

    /** @type {Array<[number, 'ult'|'special'|'heavy'|'light'|'dash'|'up']>} */
    const priority = [
      [INPUT_BITS.ult, 'ult'],
      [INPUT_BITS.special, 'special'],
      [INPUT_BITS.heavy, 'heavy'],
      [INPUT_BITS.light, 'light'],
      [INPUT_BITS.dash, 'dash'],
      [INPUT_BITS.up, 'up'],
    ];

    for (const [bit, action] of priority) {
      if ((entry.mask & bit) !== 0) {
        if (allowedActions && !allowedActions.includes(action)) {
          continue;
        }
        entry.mask &= ~bit;
        return action;
      }
    }
  }

  return null;
}

/**
 * Object-oriented wrapper around the deterministic input buffer helpers.
 */
export class InputBuffer {
  constructor() {
    /** @type {InputBufferState} */
    this.state = createInputBuffer();
  }

  /**
   * @param {number|Partial<InputState>} inputOrMask
   * @param {number} frame
   */
  push(inputOrMask, frame) {
    const mask = encodeInput(inputOrMask);
    pushInputBuffer(this.state, mask, frame);
  }

  /**
   * @param {number} frame
   * @param {string[]|null} [allowedActions]
   * @returns {string|null}
   */
  consume(frame, allowedActions = null) {
    return consumeBufferedAction(this.state, frame, allowedActions);
  }

  /** @returns {InputBuffer} */
  clone() {
    const copy = new InputBuffer();
    copy.state = {
      lastMask: this.state.lastMask,
      entries: this.state.entries.map((e) => ({ ...e })),
    };
    return copy;
  }
}
