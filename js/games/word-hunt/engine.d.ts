/**
 * Word Hunt — Pure Game Engine (Node-compatible ES module).
 * Deterministic seeded puzzle generation, UTC daily puzzles,
 * straight-line selection validation, and spoiler-free sharing.
 */
export declare const WORD_THEMES: {
    Animals: string[];
    Space: string[];
    Food: string[];
    Nature: string[];
    Tech: string[];
    Ocean: string[];
    Music: string[];
    Sports: string[];
};
export declare const THEME_NAMES: string[];
export declare const DIFFICULTIES: {
    easy: {
        size: number;
        wordCount: number;
        label: string;
    };
    medium: {
        size: number;
        wordCount: number;
        label: string;
    };
    hard: {
        size: number;
        wordCount: number;
        label: string;
    };
};
/**
 * Hash any string into an unsigned 32-bit integer (FNV-1a).
 * @param {string} str
 * @returns {number}
 */
export declare function hashSeed(str: string): number;
/**
 * Create a deterministic PRNG function returning floats in [0, 1).
 * @param {string|number} seed
 * @returns {() => number}
 */
export declare function createRng(seed: string | number): () => number;
/**
 * Generate a deterministic Word Hunt puzzle.
 * @param {object} [options]
 * @param {string|number} [options.seed]
 * @param {'easy'|'medium'|'hard'} [options.difficulty='medium']
 * @param {string} [options.theme]
 * @returns {{ grid: string[], size: number, words: { word: string, cells: number[] }[], theme: string, difficulty: string, seed: string }}
 */
export declare function generatePuzzle({ seed, difficulty, theme }?: {
    seed?: string | number;
    difficulty?: 'easy' | 'medium' | 'hard';
    theme?: string;
}): {
    grid: string[];
    size: number;
    words: {
        word: string;
        cells: number[];
    }[];
    theme: string;
    difficulty: string;
    seed: string;
};
/**
 * Get today's UTC date string (YYYY-MM-DD).
 * @param {Date} [date]
 * @returns {string}
 */
export declare function getUtcDateStr(date?: Date): string;
/**
 * Generate the deterministic UTC Daily Word Hunt puzzle for a given YYYY-MM-DD date.
 * @param {string} [dateStr]
 * @returns {{ grid: string[], size: number, words: { word: string, cells: number[] }[], theme: string, difficulty: string, seed: string, dateStr: string }}
 */
export declare function getDailyWordHunt(dateStr?: string): {
    grid: string[];
    size: number;
    words: {
        word: string;
        cells: number[];
    }[];
    theme: string;
    difficulty: string;
    seed: string;
    dateStr: string;
};
/**
 * Snap a drag from startIdx to endIdx onto the nearest 8-way straight line
 * (horizontal, vertical, or 45-degree diagonal), clamped within the grid.
 * @param {number} size
 * @param {number} startIdx
 * @param {number} endIdx
 * @returns {number[]}
 */
export declare function snapLineCells(size: number, startIdx: number, endIdx: number): number[];
/**
 * Check if an array of cell indices forms an exact contiguous straight line
 * (horizontal, vertical, or diagonal) on a size x size grid.
 * @param {number} size
 * @param {number[]} cells
 * @returns {boolean}
 */
export declare function isContiguousStraightLine(size: number, cells: number[]): boolean;
/**
 * Validate a player's straight-line cell selection against remaining target words.
 * Matches forward or reverse direction.
 * @param {{ grid: string[], size: number, words: { word: string, cells: number[] }[] }} puzzle
 * @param {number[]} selectedCells
 * @param {Iterable<string>} [foundWords=[]]
 * @returns {{ valid: boolean, word: string|null, cells: number[] }}
 */
export declare function checkSelection(puzzle: {
    grid: string[];
    size: number;
    words: {
        word: string;
        cells: number[];
    }[];
}, selectedCells: number[], foundWords?: Iterable<string>): {
    valid: boolean;
    word: string | null;
    cells: number[];
};
/**
 * Format seconds as MM:SS.
 * @param {number} totalSec
 * @returns {string}
 */
export declare function formatTime(totalSec: number): string;
/**
 * Generate a spoiler-free shareable summary string (no grid letters or answers).
 * @param {{ words: any[], theme: string, difficulty: string, dateStr?: string }} puzzle
 * @param {{ timeSec?: number, score?: number, streak?: number, foundCount?: number }} [stats]
 * @returns {string}
 */
export declare function formatShareText(puzzle: {
    words: any[];
    theme: string;
    difficulty: string;
    dateStr?: string;
}, { timeSec, score, streak, foundCount }?: {
    timeSec?: number;
    score?: number;
    streak?: number;
    foundCount?: number;
}): string;
