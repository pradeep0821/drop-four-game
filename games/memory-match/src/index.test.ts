// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { LEGACY_KEYS, deleteAllData } from '@arcade/storage';
import {
  createGame,
  createMemoryMatchTransport,
  flipCard,
  getDailyMemoryPuzzle,
  getPublicState,
  mount,
  readMemoryMatchStorage,
  resolveMismatch,
} from './index';

describe('@arcade/memory-match migrated module', () => {
  beforeEach(() => {
    deleteAllData();
  });

  it('preserves deck creation, hidden-symbol stripping in getPublicState, and daily puzzle parity', () => {
    const g = createGame({ mode: 'solo', theme: 'emoji', difficulty: 'easy', seed: 'mm-seed' });
    const pub = getPublicState(g);
    expect(pub.cards.every((c: { symbol?: string | null }) => c.symbol === null)).toBe(true);

    const first = flipCard(g, 0);
    expect(first.flipped).toBe(true);
    const secondIdx = g.cards.findIndex((c: { symbol: string }, idx: number) => idx > 0 && c.symbol !== g.cards[0].symbol);
    flipCard(g, secondIdx);
    resolveMismatch(g);
    expect(g.flipped).toEqual([]);

    const d1 = getDailyMemoryPuzzle('2026-12-05');
    const d2 = getDailyMemoryPuzzle('2026-12-05');
    expect(d1.seed).toBe(d2.seed);
  });

  it('migrates mm_* legacy keys to v2, handles corrupted JSON, and survives mount/unmount', () => {
    localStorage.setItem(LEGACY_KEYS.MEMORY_MATCH_BEST, JSON.stringify({ easy: { moves: 9 } }));
    localStorage.setItem(LEGACY_KEYS.MEMORY_MATCH_MUTED, 'true');

    const loaded = readMemoryMatchStorage();
    expect(loaded.bestRecords.easy).toEqual({ moves: 9 });
    expect(loaded.muted).toBe(true);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const h = mount(host, {});
    expect(host.children.length).toBeGreaterThan(0);
    h.destroy();
    host.remove();
    expect(readMemoryMatchStorage().bestRecords.easy).toEqual({ moves: 9 });

    deleteAllData();
    localStorage.setItem(LEGACY_KEYS.MEMORY_MATCH_BEST, '{corrupt');
    expect(readMemoryMatchStorage().bestRecords).toEqual({});
  });

  it('creates df-mem- room transport via mocked @arcade/networking', () => {
    class MockPeer {
      id: string;
      destroyed = false;
      constructor(id?: string) { this.id = id ?? 'auto'; }
      on() {}
      destroy() { this.destroyed = true; }
    }
    const transport = createMemoryMatchTransport({
      getPeerClass: () => MockPeer as unknown as typeof import('peerjs').Peer,
    });
    const peer = transport.createPeer('MEM123') as unknown as MockPeer;
    expect(peer.id).toBe('df-mem-MEM123');
    transport.destroy();
    expect(peer.destroyed).toBe(true);
  });
});
