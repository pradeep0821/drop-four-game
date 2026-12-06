// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { LEGACY_KEYS, deleteAllData } from '@arcade/storage';
import {
  appendDropFourChat,
  appendDropFourMatchHistory,
  chooseAIMove,
  createDropFourTransport,
  getDailyPuzzle,
  newGame,
  playMove,
  readDropFourChat,
  readDropFourDailyHistory,
  recordDropFourDailyCompletion,
} from './index';

describe('@arcade/drop-four extracted module', () => {
  beforeEach(() => {
    deleteAllData();
  });

  it('preserves 2-4 player rules, AI tactical win/block, and Daily Drop determinism', () => {
    const g2 = newGame(2);
    expect(g2.cols).toBe(7);
    expect(g2.rows).toBe(6);

    const g4 = newGame(4);
    expect(g4.cols).toBe(8);
    expect(g4.rows).toBe(7);

    // AI takes immediate winning move
    playMove(g2, 0); playMove(g2, 1);
    playMove(g2, 0); playMove(g2, 1);
    playMove(g2, 0); playMove(g2, 1);
    expect(chooseAIMove(g2, 'hard')).toBe(0);

    const p1 = getDailyPuzzle('2026-12-05');
    const p2 = getDailyPuzzle('2026-12-05');
    expect(p1.board).toEqual(p2.board);
    expect(p1.bestCol).toBe(p2.bestCol);
  });

  it('preserves daily history, match history, and room chat in @arcade/storage v2', () => {
    localStorage.setItem(LEGACY_KEYS.DAILY_HISTORY, JSON.stringify({ '2026-12-04': { solved: true } }));
    expect(readDropFourDailyHistory()['2026-12-04']).toEqual({ solved: true });

    recordDropFourDailyCompletion('2026-12-05', { solved: true, movesUsed: 1 });
    expect(readDropFourDailyHistory()['2026-12-05']).toEqual({ solved: true, movesUsed: 1 });

    const matches = appendDropFourMatchHistory({ mode: 'ai', won: true, ts: 1 });
    expect(matches).toHaveLength(1);

    appendDropFourChat('ABCD', { id: 'c1', sender: 'Guest', text: 'glhf', ts: 10 });
    expect(readDropFourChat('ABCD')).toHaveLength(1);
  });

  it('creates df4- room transport via mocked @arcade/networking', () => {
    class MockPeer {
      id: string;
      destroyed = false;
      constructor(id?: string) { this.id = id ?? 'auto'; }
      on() {}
      destroy() { this.destroyed = true; }
    }
    const transport = createDropFourTransport({
      getPeerClass: () => MockPeer as unknown as typeof import('peerjs').Peer,
    });
    const peer = transport.createPeer('DF99') as unknown as MockPeer;
    expect(peer.id).toBe('df4-DF99');
    transport.destroy();
    expect(peer.destroyed).toBe(true);
  });
});
