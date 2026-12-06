/**
 * Pure, zero-dependency Memory Match Duel game engine.
 * Node-compatible ES module for unit testing and browser use.
 */
export declare const THEMES: {
    emoji: {
        id: string;
        label: string;
        icon: string;
        symbols: string[];
    };
    animals: {
        id: string;
        label: string;
        icon: string;
        symbols: string[];
    };
    food: {
        id: string;
        label: string;
        icon: string;
        symbols: string[];
    };
    space: {
        id: string;
        label: string;
        icon: string;
        symbols: string[];
    };
    nature: {
        id: string;
        label: string;
        icon: string;
        symbols: string[];
    };
};
export declare const THEME_IDS: string[];
export declare const DIFFICULTIES: {
    easy: {
        id: string;
        label: string;
        cols: number;
        rows: number;
        pairs: number;
    };
    medium: {
        id: string;
        label: string;
        cols: number;
        rows: number;
        pairs: number;
    };
    hard: {
        id: string;
        label: string;
        cols: number;
        rows: number;
        pairs: number;
    };
};
export declare const DIFFICULTY_IDS: string[];
/**
 * Returns 'YYYY-MM-DD' in UTC for the given Date.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export declare function getUTCDateString(date?: Date): string;
/**
 * Creates a shuffled deck of card objects `{ id, symbol, matched }`.
 * Deterministic when `seed` is provided.
 * @param {{ theme?: string, difficulty?: string, seed?: string|number|null }} [options]
 * @returns {Array<{ id: number, symbol: string, matched: boolean }>}
 */
export declare function createDeck({ theme, difficulty, seed }?: {
    theme?: string;
    difficulty?: string;
    seed?: string | number | null;
}): Array<{
    id: number;
    symbol: string;
    matched: boolean;
}>;
/**
 * Initializes a new Memory Match Duel game state.
 * @param {{ mode?: string, theme?: string, difficulty?: string, seed?: string|number|null }} [options]
 */
export declare function createGame({ mode, theme, difficulty, seed }?: {
    mode?: string;
    theme?: string;
    difficulty?: string;
    seed?: string | number | null;
}): {
    mode: string;
    theme: string;
    difficulty: string;
    cols: any;
    rows: any;
    totalPairs: any;
    cards: {
        id: number;
        symbol: string;
        matched: boolean;
    }[];
    flipped: never[];
    matchedIds: never[];
    turn: number;
    scores: number[];
    streaks: number[];
    moves: number;
    lastMatch: null;
    over: boolean;
    winner: null;
};
/**
 * Attempts to flip a card at `index`.
 * Validates that the game is active, card is face-down, unmatched, and `< 2` cards are currently flipped.
 * @param {ReturnType<typeof createGame>} state
 * @param {number} index
 * @returns {{ flipped: boolean, pairResolved: boolean, matched: boolean, over: boolean }}
 */
export declare function flipCard(state: ReturnType<typeof createGame>, index: number): {
    flipped: boolean;
    pairResolved: boolean;
    matched: boolean;
    over: boolean;
};
/**
 * Flips a non-matching pair back face-down and advances the turn in 2-player modes.
 * @param {ReturnType<typeof createGame>} state
 * @returns {{ resolved: boolean, turn: number }}
 */
export declare function resolveMismatch(state: ReturnType<typeof createGame>): {
    resolved: boolean;
    turn: number;
};
/**
 * CRITICAL SECURITY RULE:
 * Strips `symbol` (replacing with `null`) from all unflipped & unmatched cards
 * so the host NEVER sends hidden card symbols to the guest client over PeerJS.
 * @param {ReturnType<typeof createGame>} state
 */
export declare function getPublicState(state: ReturnType<typeof createGame>): {
    mode: string;
    theme: string;
    difficulty: string;
    cols: any;
    rows: any;
    totalPairs: any;
    cards: {
        id: number;
        symbol: string | null;
        matched: boolean;
    }[];
    flipped: never[];
    matchedIds: never[];
    turn: number;
    scores: number[];
    streaks: number[];
    moves: number;
    lastMatch: {
        indices: any[];
        symbol: any;
        player: any;
    } | null;
    over: boolean;
    winner: null;
};
/**
 * Returns the deterministic UTC Daily Memory Puzzle configuration for `dateStr` ('YYYY-MM-DD').
 * @param {string} [dateStr]
 */
export declare function getDailyMemoryPuzzle(dateStr?: string): {
    dateStr: string;
    puzzleNumber: number;
    theme: string;
    difficulty: string;
    seed: string;
};
