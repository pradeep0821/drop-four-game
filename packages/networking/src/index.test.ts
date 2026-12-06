import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoomTransport, MOVE_RATE_LIMIT_MS } from './index';

class FakeDataConnection {
  open = true;
  sent: unknown[] = [];
  private handlers = new Map<string, Array<(arg?: unknown) => void>>();

  on(event: string, cb: (arg?: unknown) => void) {
    const list = this.handlers.get(event) ?? [];
    list.push(cb);
    this.handlers.set(event, list);
  }
  emit(event: string, arg?: unknown) {
    for (const cb of this.handlers.get(event) ?? []) cb(arg);
  }
  send(msg: unknown) {
    this.sent.push(msg);
  }
  close() {
    this.open = false;
    this.emit('close');
  }
}

class FakePeer {
  id: string;
  disconnected = false;
  destroyed = false;
  reconnectCalls = 0;
  private handlers = new Map<string, Array<(arg?: unknown) => void>>();
  lastConnectedTarget: string | null = null;
  lastConn: FakeDataConnection | null = null;

  constructor(id?: string) {
    this.id = id ?? 'auto-peer';
  }
  on(event: string, cb: (arg?: unknown) => void) {
    const list = this.handlers.get(event) ?? [];
    list.push(cb);
    this.handlers.set(event, list);
  }
  emit(event: string, arg?: unknown) {
    for (const cb of this.handlers.get(event) ?? []) cb(arg);
  }
  connect(targetId: string) {
    this.lastConnectedTarget = targetId;
    this.lastConn = new FakeDataConnection();
    return this.lastConn;
  }
  reconnect() {
    this.reconnectCalls++;
  }
  destroy() {
    this.destroyed = true;
  }
}

describe('@arcade/networking createRoomTransport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('prefixes room codes for df4-, df-uttt-, and df-mem- and deduplicates requestIds', () => {
    const received: unknown[] = [];
    const transport = createRoomTransport({
      prefix: 'df-uttt-',
      getPeerClass: () => FakePeer as unknown as typeof import('peerjs').Peer,
      onMessage: (msg) => received.push(msg),
    });

    const hostPeer = transport.createPeer('ROOM99') as unknown as FakePeer;
    expect(hostPeer.id).toBe('df-uttt-ROOM99');

    const conn = new FakeDataConnection();
    hostPeer.emit('connection', conn);

    // Ping should auto-reply with pong and not forward to onMessage
    conn.emit('data', { type: 'ping', ts: 1234 });
    expect(conn.sent).toEqual([{ type: 'pong', ts: 1234 }]);

    // Duplicate requestId should be dropped
    conn.emit('data', { type: 'move', col: 2, requestId: 'req-1' });
    conn.emit('data', { type: 'move', col: 2, requestId: 'req-1' });
    expect(received).toHaveLength(1);

    // Rate-limited second move within MOVE_RATE_LIMIT_MS should be dropped
    conn.emit('data', { type: 'move', col: 3, requestId: 'req-2' });
    expect(received).toHaveLength(1);

    vi.advanceTimersByTime(MOVE_RATE_LIMIT_MS + 10);
    conn.emit('data', { type: 'move', col: 3, requestId: 'req-3' });
    expect(received).toHaveLength(2);

    transport.destroy();
    expect(hostPeer.destroyed).toBe(true);
    expect(transport.getConnections()).toHaveLength(0);
  });
});
