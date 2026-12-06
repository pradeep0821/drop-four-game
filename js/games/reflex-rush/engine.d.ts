/**
 * Pure, Node-compatible game logic for Reflex Rush.
 * Zero DOM dependencies so it can be unit-tested directly in Node.
 */
export declare const TOTAL_ROUNDS = 5;
export declare const MIN_VALID_MS = 60;
export declare const MAX_VALID_MS = 5000;
export declare const MIN_DELAY_MS = 1300;
export declare const MAX_DELAY_MS = 4200;
/**
 * Returns 'YYYY-MM-DD' in UTC for the given Date.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export declare function getUTCDateString(date?: Date): string;
/**
 * Computes 1-based puzzle number since 2026-01-01 UTC.
 * @param {string} dateStr
 * @returns {number}
 */
export declare function getDailyPuzzleNumber(dateStr: string): number;
/**
 * Checks whether a measured reaction time (ms) is within realistic human bounds.
 * Rejects superhuman <60ms taps and stale >5000ms responses.
 * @param {number} ms
 * @returns {boolean}
 */
export declare function isValidReactionMs(ms: number): boolean;
/**
 * Returns a rating label for an average reaction time in ms.
 * @param {number | null} avgMs
 * @returns {string}
 */
export declare function getRatingLabel(avgMs: number | null): string;
/**
 * Returns a deterministic UTC daily 5-round delay configuration.
 * Everyone playing on the same UTC date receives the exact same delay sequence.
 * @param {string} [dateStr]
 * @returns {{ dateStr: string, puzzleNumber: number, totalRounds: number, delays: number[] }}
 */
export declare function getDailyReflexConfig(dateStr?: string): {
    dateStr: string;
    puzzleNumber: number;
    totalRounds: number;
    delays: number[];
};
/**
 * Generates a randomized wait delay in ms for Practice or Duel rounds.
 * @param {() => number} [rng=Math.random]
 * @returns {number}
 */
export declare function getRandomRoundDelay(rng?: () => number): number;
/**
 * Computes summary statistics from an array of reaction rounds.
 * Accepts numbers (valid ms), or objects like `{ ms, falseStart, falseStarts }`,
 * and an optional `extraFalseStarts` count.
 *
 * @param {Array<number | { ms?: number, reactionMs?: number, falseStart?: boolean, falseStarts?: number }>} rounds
 * @param {number} [extraFalseStarts=0]
 * @returns {{ bestMs: number | null, avgMs: number | null, score: number, ratingLabel: string, falseStarts: number }}
 */
export declare function calculateStats(rounds?: Array<number | {
    ms?: number;
    reactionMs?: number;
    falseStart?: boolean;
    falseStarts?: number;
}>, extraFalseStarts?: number): {
    bestMs: number | null;
    avgMs: number | null;
    score: number;
    ratingLabel: string;
    falseStarts: number;
};
/**
 * Compares two players' 5-round stats for 2-Player Pass-and-Play Duel.
 * Lower average reaction time wins; ties break by bestMs, then fewer falseStarts.
 * @param {{ avgMs: number | null, bestMs: number | null, falseStarts: number }} p1
 * @param {{ avgMs: number | null, bestMs: number | null, falseStarts: number }} p2
 * @returns {{ winner: 0 | 1 | 2, reason: string }}
 */
export declare function compareDuelPlayers(p1: {
    avgMs: number | null;
    bestMs: number | null;
    falseStarts: number;
}, p2: {
    avgMs: number | null;
    bestMs: number | null;
    falseStarts: number;
}): {
    winner: 0 | 1 | 2;
    reason: string;
};
/**
 * Formats a clean shareable text summary for Reflex Rush.
 * @param {object} params
 * @param {number | null} params.bestMs
 * @param {number | null} params.avgMs
 * @param {number} params.score
 * @param {boolean} [params.isDaily=false]
 * @param {string} [params.dateStr]
 * @param {number} [params.streak=0]
 * @param {string} [params.ratingLabel]
 * @param {number} [params.falseStarts=0]
 * @returns {string}
 */
export declare function formatShareText({ bestMs, avgMs, score, isDaily, dateStr, streak, ratingLabel, falseStarts }?: {
    bestMs: number | null;
    avgMs: number | null;
    score: number;
    isDaily?: boolean;
    dateStr?: string;
    streak?: number;
    ratingLabel?: string;
    falseStarts?: number;
}): string;
