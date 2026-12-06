/**
 * Pure, zero-dependency Drop Four game engine.
 * Works in both modern browsers and Node.js.
 */
export declare const COLORS: string[];
export declare const NAMES: string[];
/**
 * Creates a new Drop Four game state.
 * 2 players => 7x6; 3-4 players => 8x7.
 * @param {number} n - Number of players (2-4)
 * @returns {object} Initial game state
 */
export declare function newGame(n: number): object;
/**
 * Deep clones a game state object.
 * @param {object} s - Game state
 * @returns {object} Cloned game state
 */
export declare function cloneState(s: object): object;
/**
 * Returns the lowest empty row index in column `c`, or -1 if full/invalid.
 * Row 0 is the top row; row `rows - 1` is the bottom row.
 * @param {object} s - Game state
 * @param {number} c - Column index
 * @returns {number} Row index or -1
 */
export declare function getDropRow(s: object, c: number): number;
/**
 * Returns an array of playable column indices.
 * @param {object} s - Game state
 * @returns {number[]} Playable column indices
 */
export declare function getValidColumns(s: object): number[];
/**
 * Advances `s.turn` to the next active player not in `s.gone`.
 * @param {object} s - Game state
 */
export declare function advTurn(s: object): void;
/**
 * Checks horizontal, vertical, and both diagonals from `(r, c)`.
 * Returns an array of winning cell indices (length >= 4) or `null`.
 * @param {object} s - Game state
 * @param {number} r - Row index
 * @param {number} c - Column index
 * @returns {number[]|null} Winning cell indices or null
 */
export declare function checkWin(s: object, r: number, c: number): number[] | null;
/**
 * Plays a move in column `c` for the current player (`s.turn`).
 * Mutates `s` in place.
 * @param {object} s - Game state
 * @param {number} c - Column index
 * @returns {boolean} True if move was valid and applied, false otherwise
 */
export declare function playMove(s: object, c: number): boolean;
/**
 * Validates all fields, bounds, array lengths, and types of a game state.
 * @param {unknown} s - Candidate game state
 * @returns {boolean} True if valid
 */
export declare function validGameState(s: unknown): boolean;
