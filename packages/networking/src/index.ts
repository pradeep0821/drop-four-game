import peerjsPkg, { type DataConnection } from 'peerjs';
import type { Peer as PeerType } from 'peerjs';

type Peer = PeerType;
const Peer = (peerjsPkg as unknown as { Peer: typeof PeerType }).Peer ?? (peerjsPkg as unknown as typeof PeerType);

export const MAX_SEEN_REQUEST_IDS = 100;
export const MOVE_RATE_LIMIT_MS = 120;
export const HEARTBEAT_INTERVAL_MS = 3000;

export type PeerConstructor = typeof Peer;

export interface TransportMessage {
  type: string;
  requestId?: string;
  ts?: number;
  [key: string]: unknown;
}

export interface RoomTransportOptions {
  prefix?: string;
  getPeerClass?: () => PeerConstructor;
  onOpen?: (peerId: string) => void;
  onConnection?: (conn: DataConnection) => void;
  onMessage?: (message: TransportMessage, conn: DataConnection) => void;
  onClose?: (conn: DataConnection) => void;
  onError?: (error: unknown) => void;
  onDisconnected?: () => void;
}

export interface RoomTransport {
  readonly prefix: string;
  createPeer: (roomCode?: string) => Peer;
  connect: (roomCode: string) => DataConnection;
  send: (conn: DataConnection, message: TransportMessage) => boolean;
  broadcast: (message: TransportMessage) => void;
  getConnections: () => readonly DataConnection[];
  getPeer: () => Peer | null;
  destroy: () => void;
}

/**
 * Creates a PeerJS room transport with requestId deduplication,
 * 120ms move rate limiting, 3s heartbeat pings, visibilitychange reconnect,
 * and deterministic cleanup via destroy().
 */
export function createRoomTransport(options: RoomTransportOptions = {}): RoomTransport {
  const prefix = options.prefix ?? 'df4-';
  const getPeerClass = options.getPeerClass ?? (() => Peer);

  let peer: Peer | null = null;
  let destroyed = false;
  let lastMoveSentAt = 0;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  const connections = new Set<DataConnection>();
  const seenRequestIds: string[] = [];
  const seenRequestIdSet = new Set<string>();
  const lastMoveReceivedAt = new WeakMap<DataConnection, number>();

  function trackRequestId(requestId: string): boolean {
    if (seenRequestIdSet.has(requestId)) {
      return false;
    }
    seenRequestIdSet.add(requestId);
    seenRequestIds.push(requestId);
    if (seenRequestIds.length > MAX_SEEN_REQUEST_IDS) {
      const oldest = seenRequestIds.shift();
      if (oldest !== undefined) {
        seenRequestIdSet.delete(oldest);
      }
    }
    return true;
  }

  function startHeartbeat(): void {
    if (heartbeatTimer !== null) return;
    heartbeatTimer = setInterval(() => {
      if (destroyed) return;
      const now = Date.now();
      for (const conn of connections) {
        if (conn.open) {
          try {
            conn.send({ type: 'ping', ts: now });
          } catch (err) {
            options.onError?.(err);
          }
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  function stopHeartbeat(): void {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function attachConnection(conn: DataConnection): void {
    connections.add(conn);
    startHeartbeat();

    conn.on('data', (raw: unknown) => {
      if (destroyed || !raw || typeof raw !== 'object') return;
      const msg = raw as TransportMessage;
      if (typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        if (conn.open) {
          try {
            conn.send({ type: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : Date.now() });
          } catch {
            // Ignore transient send errors
          }
        }
        return;
      }

      if (msg.type === 'pong') {
        return;
      }

      if (typeof msg.requestId === 'string' && msg.requestId.length > 0) {
        if (!trackRequestId(msg.requestId)) {
          return;
        }
      }

      if (msg.type === 'move') {
        const now = Date.now();
        const prev = lastMoveReceivedAt.get(conn) ?? 0;
        if (now - prev < MOVE_RATE_LIMIT_MS) {
          return;
        }
        lastMoveReceivedAt.set(conn, now);
      }

      options.onMessage?.(msg, conn);
    });

    conn.on('close', () => {
      connections.delete(conn);
      if (connections.size === 0) {
        stopHeartbeat();
      }
      options.onClose?.(conn);
    });

    conn.on('error', (err: unknown) => {
      options.onError?.(err);
    });
  }

  const handleVisibilityChange = (): void => {
    if (destroyed || typeof document === 'undefined') return;
    if (document.visibilityState === 'visible' && peer && peer.disconnected && !peer.destroyed) {
      try {
        peer.reconnect();
      } catch (err) {
        options.onError?.(err);
      }
    }
  };

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  function createPeer(roomCode?: string): Peer {
    if (destroyed) {
      throw new Error('Cannot create Peer on a destroyed RoomTransport');
    }
    const PeerCtor = getPeerClass();
    const peerId = roomCode ? `${prefix}${roomCode}` : undefined;
    const instance = peerId ? new PeerCtor(peerId) : new PeerCtor();
    peer = instance;

    instance.on('open', (id: string) => {
      if (!destroyed) {
        options.onOpen?.(id);
      }
    });

    instance.on('connection', (conn: DataConnection) => {
      if (destroyed) {
        conn.close();
        return;
      }
      attachConnection(conn);
      options.onConnection?.(conn);
    });

    instance.on('disconnected', () => {
      if (!destroyed) {
        options.onDisconnected?.();
      }
    });

    instance.on('error', (err: unknown) => {
      if (!destroyed) {
        options.onError?.(err);
      }
    });

    return instance;
  }

  function connect(roomCode: string): DataConnection {
    if (destroyed) {
      throw new Error('Cannot connect on a destroyed RoomTransport');
    }
    if (!peer) {
      createPeer();
    }
    const targetId = roomCode.startsWith(prefix) ? roomCode : `${prefix}${roomCode}`;
    const conn = peer!.connect(targetId, { reliable: true });
    attachConnection(conn);
    return conn;
  }

  function send(conn: DataConnection, message: TransportMessage): boolean {
    if (destroyed || !conn.open) return false;
    if (message.type === 'move') {
      const now = Date.now();
      if (now - lastMoveSentAt < MOVE_RATE_LIMIT_MS) {
        return false;
      }
      lastMoveSentAt = now;
    }
    try {
      conn.send(message);
      return true;
    } catch (err) {
      options.onError?.(err);
      return false;
    }
  }

  function broadcast(message: TransportMessage): void {
    if (destroyed) return;
    for (const conn of connections) {
      send(conn, message);
    }
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    stopHeartbeat();

    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }

    for (const conn of connections) {
      try {
        conn.close();
      } catch {
        // Ignore close errors during teardown
      }
    }
    connections.clear();
    seenRequestIds.length = 0;
    seenRequestIdSet.clear();

    if (peer) {
      try {
        peer.destroy();
      } catch {
        // Ignore destroy errors during teardown
      }
      peer = null;
    }
  }

  return {
    prefix,
    createPeer,
    connect,
    send,
    broadcast,
    getConnections: () => Array.from(connections),
    getPeer: () => peer,
    destroy,
  };
}

export * from './wsClient.js';
