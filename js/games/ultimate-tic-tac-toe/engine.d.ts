/**
 * Pure Ultimate Tic Tac Toe game engine & AI (Node-compatible ES module).
 */
export declare const WIN_LINES: number[][];
/**
 * Create a fresh Ultimate Tic Tac Toe game state.
 */
export declare function createGame(): {
    boards: any[][];
    macro: any[];
    turn: string;
    activeBoard: null;
    winner: null;
    winLine: null;
    moves: never[];
};
/**
 * Deep-clone a game state.
 */
export declare function cloneGame(state: any): {
    boards: any;
    macro: any;
    turn: any;
    activeBoard: any;
    winner: any;
    winLine: any;
    moves: any;
};
/**
 * Find a 3-in-a-row winning line for a given player on a 9-cell array.
 * Returns the [a, b, c] indices or null.
 */
export declare function findWinLine(cells: any, player: any): number[] | null;
/**
 * Return all valid { board, cell } moves for the current state.
 */
export declare function getValidMoves(state: any): {
    board: any;
    cell: number;
}[];
/**
 * Validate and apply a move to `state` in place.
 * Returns true if the move was valid and applied, false otherwise.
 */
export declare function playMove(state: any, boardIdx: any, cellIdx: any): boolean;
/**
 * Choose an AI move for `state` at the given difficulty ('easy' | 'medium' | 'hard').
 * Returns { board, cell } or null if no valid moves exist.
 */
export declare function chooseAIMove(state: any, difficulty?: string): any;
