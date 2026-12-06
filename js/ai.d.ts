/**
 * Pure, zero-dependency Drop Four AI module.
 * Supports 'easy', 'medium', and 'hard' difficulties for 2-4 players.
 */
/**
 * Chooses a column for the current player (`state.turn`) using the requested difficulty.
 * @param {object} state - Current Drop Four game state
 * @param {'easy'|'medium'|'hard'} [difficulty='medium'] - AI difficulty
 * @returns {number|null} Valid column index, or null if no legal moves
 */
export declare function chooseAIMove(state: object, difficulty?: 'easy' | 'medium' | 'hard'): number | null;
