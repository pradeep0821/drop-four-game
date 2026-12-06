/**
 * Pure, zero-dependency Daily Tactical Puzzle generator and solver for Drop Four (7x6).
 */
/**
 * Returns 'YYYY-MM-DD' in UTC for the given Date.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export declare function getUTCDateString(date?: Date): string;
/**
 * Generates a deterministic, solver-verified 7x6 daily tactical puzzle for `dateStr`.
 * @param {string} [dateStr=getUTCDateString()] - UTC date string 'YYYY-MM-DD'
 * @returns {object} Daily puzzle object
 */
export declare function getDailyPuzzle(dateStr?: string): object;
/**
 * Formats a clean shareable text summary with an emoji board grid and streak.
 * @param {object} puzzle - Daily puzzle object from `getDailyPuzzle`
 * @param {object} result
 * @param {boolean} result.solved
 * @param {number} result.attempts
 * @param {number} result.movesUsed
 * @param {number} result.streak
 * @returns {string}
 */
export declare function formatDailyShareText(puzzle: object, { solved, attempts, movesUsed, streak }: {
    solved: boolean;
    attempts: number;
    movesUsed: number;
    streak: number;
}): string;
