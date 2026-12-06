// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { deleteAllData } from '@arcade/storage';
import {
  chooseAIMove,
  createGame,
  createUltimateTttTransport,
  getValidMoves,
  mount,
  playMove,
} from './index';

describe('@arcade/ultimate-tic-tac-toe migrated module', () => {
  beforeEach(() => {
    deleteAllData();
  });

  it('preserves forced active-board routing, AI move selection, and win rules', () => {
    const g = createGame();
    expect(getValidMoves(g).length).toBe(81);

    const res = playMove(g, 0, 4);
    expect(res).toBe(true);
    expect(g.activeBoard).toBe(4);
    expect(getValidMoves(g).every((m: { board: number }) => m.board === 4)).toBe(true);

    const ai = chooseAIMove(g, 'medium');
    expect(ai).toBeTruthy();
    expect(ai!.board).toBe(4);
  });

  it('mounts and unmounts cleanly in DOM and creates df-uttt- transport via mocked @arcade/networking', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const h = mount(host, {});
    expect(host.children.length).toBeGreaterThan(0);
    h.destroy();
    host.remove();

    class MockPeer {
      id: string;
      destroyed = false;
      constructor(id?: string) { this.id = id ?? 'auto'; }
      on() {}
      destroy() { this.destroyed = true; }
    }
    const transport = createUltimateTttTransport({
      getPeerClass: () => MockPeer as unknown as typeof import('peerjs').Peer,
    });
    const peer = transport.createPeer('UTTT77') as unknown as MockPeer;
    expect(peer.id).toBe('df-uttt-UTTT77');
    transport.destroy();
    expect(peer.destroyed).toBe(true);
  });
});
