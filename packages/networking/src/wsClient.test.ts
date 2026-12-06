import { describe, it, expect } from 'vitest';
import { createWsRoomClient, type WsSocketClientLike } from './wsClient.js';

function makeMockWsClass() {
  const sent: Array<Record<string, unknown>> = [];
  let instance: WsSocketClientLike & {
    triggerOpen: () => void;
    triggerMessage: (payload: Record<string, unknown>) => void;
  };

  class MockWebSocket implements WsSocketClientLike {
    readyState = 1;
    onopen: ((ev: unknown) => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;

    constructor(public readonly url: string) {
      instance = this;
      queueMicrotask(() => this.onopen?.({}));
    }

    send(data: string): void {
      sent.push(JSON.parse(data) as Record<string, unknown>);
    }

    close(code?: number, reason?: string): void {
      this.readyState = 3;
      this.onclose?.({ code, reason });
    }

    triggerOpen(): void {
      this.onopen?.({});
    }

    triggerMessage(payload: Record<string, unknown>): void {
      this.onmessage?.({ data: JSON.stringify(payload) });
    }
  }

  return {
    MockWebSocket,
    sent,
    getInstance: () => instance,
  };
}

describe('createWsRoomClient (Step 6.3)', () => {
  it('connects, creates/joins rooms, sends monotonic seq moves, and handles welcome/state/ack/match_settled', async () => {
    const mock = makeMockWsClass();
    const events: string[] = [];

    const client = createWsRoomClient({
      wsBaseUrl: 'ws://localhost:3000',
      gameId: 'drop-four',
      WebSocketClass: mock.MockWebSocket,
      onWelcome: (m) => events.push(`welcome:${m.roomCode}:${m.seat}`),
      onAck: (seq) => events.push(`ack:${seq}`),
      onState: () => events.push('state'),
      onMatchSettled: (m) => events.push(`settled:${m.matchId}:${m.winnerSeat}`),
    });

    await client.connect();
    client.createRoom(2);
    expect(mock.sent[0].type).toBe('create_room');
    expect(mock.sent[0].gameId).toBe('drop-four');

    mock.getInstance().triggerMessage({
      type: 'welcome',
      seat: 0,
      roomCode: 'ABCD23',
      epoch: 1,
      reconnectToken: 'tok-1',
      players: [],
      state: {},
    });
    expect(client.getSession().roomCode).toBe('ABCD23');

    const s1 = client.sendMove({ col: 3 });
    const s2 = client.sendMove({ col: 4 });
    expect(s1).toBe(1);
    expect(s2).toBe(2);
    expect(mock.sent[1].seq).toBe(1);
    expect(mock.sent[2].seq).toBe(2);

    mock.getInstance().triggerMessage({ type: 'ack', seq: 1 });
    mock.getInstance().triggerMessage({ type: 'state', state: {} });
    mock.getInstance().triggerMessage({
      type: 'match_settled',
      matchId: 'm-1',
      winnerSeat: 0,
      xpAwarded: { u1: 30 },
    });

    expect(events).toEqual(['welcome:ABCD23:0', 'ack:1', 'state', 'settled:m-1:0']);
    client.close();
  });

  it('supports reconnect with reconnectToken and updates session epoch', async () => {
    const mock = makeMockWsClass();
    let reconnectedEpoch = 0;

    const client = createWsRoomClient({
      wsBaseUrl: 'wss://arcade.example.com/',
      gameId: 'memory-match',
      WebSocketClass: mock.MockWebSocket,
      onReconnected: (m) => {
        reconnectedEpoch = m.epoch;
      },
    });

    await client.connect();
    client.reconnect('abcd23', 'tok-1');
    expect(mock.sent[0].type).toBe('reconnect');
    expect(mock.sent[0].roomCode).toBe('ABCD23');
    expect(mock.sent[0].reconnectToken).toBe('tok-1');

    mock.getInstance().triggerMessage({
      type: 'reconnected',
      roomCode: 'ABCD23',
      seat: 1,
      epoch: 2,
      reconnectToken: 'tok-2',
      players: [],
      state: {},
    });
    expect(reconnectedEpoch).toBe(2);
    expect(client.getSession().reconnectToken).toBe('tok-2');
    client.close();
  });

  it('handles close during connection, close after connection, repeated close, and replaced socket callbacks safely', async () => {
    const sockets: Array<WsSocketClientLike & { triggerOpen: () => void; triggerMessage: (p: Record<string, unknown>) => void }> = [];
    const states: string[] = [];

    class ManualWs implements WsSocketClientLike {
      readyState = 0;
      onopen: ((ev: unknown) => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      constructor(public readonly url: string) {
        sockets.push(this);
      }
      send(): void {}
      close(code?: number, reason?: string): void {
        this.readyState = 3;
        this.onclose?.({ code, reason });
      }
      triggerOpen(): void {
        this.readyState = 1;
        this.onopen?.({});
      }
      triggerMessage(p: Record<string, unknown>): void {
        this.onmessage?.({ data: JSON.stringify(p) });
      }
    }

    const client = createWsRoomClient({
      wsBaseUrl: 'ws://localhost:3000',
      gameId: 'ultimate-tic-tac-toe',
      WebSocketClass: ManualWs,
      onState: () => states.push('state'),
      onClose: () => states.push('close'),
    });

    // 1. Close during pending connection
    const pending = client.connect();
    client.close();
    await expect(pending).rejects.toThrow('WS_CLOSED_BY_CLIENT');
    // Repeated close is a safe no-op
    client.close();
    expect(sockets[0].onopen).toBeNull();
    expect(sockets[0].onmessage).toBeNull();

    // 2. Replaced socket cannot invoke stale callbacks
    const p2 = client.connect();
    const firstSocket = sockets[1];
    const p3 = client.connect();
    await expect(p2).rejects.toThrow('WS_CONNECTION_REPLACED');
    firstSocket.triggerOpen();
    firstSocket.triggerMessage({ type: 'state', state: {} });
    expect(states).toEqual([]);

    // 3. Close after connection
    sockets[2].triggerOpen();
    await p3;
    client.close();
    client.close();
    expect(sockets[2].readyState).toBe(3);
  });
});
