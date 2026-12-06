export type WsSupportedGameId = 'drop-four' | 'memory-match' | 'ultimate-tic-tac-toe';

export interface WsSocketClientLike {
  readyState: number;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface WsRoomClientOptions {
  wsBaseUrl: string;
  gameId: WsSupportedGameId;
  WebSocketClass?: new (url: string) => WsSocketClientLike;
  onWelcome?: (msg: {
    seat: number;
    roomCode: string;
    epoch: number;
    reconnectToken: string;
    players: unknown[];
    state: unknown;
  }) => void;
  onReconnected?: (msg: {
    seat: number;
    roomCode: string;
    epoch: number;
    reconnectToken: string;
    players: unknown[];
    state: unknown;
  }) => void;
  onState?: (msg: { state: unknown; players?: unknown[] }) => void;
  onAck?: (seq: number) => void;
  onChat?: (message: unknown) => void;
  onMatchSettled?: (msg: { matchId: string; winnerSeat: number | null; xpAwarded: Record<string, number> }) => void;
  onError?: (err: { code: string; message: string }) => void;
  onClose?: (code?: number, reason?: string) => void;
}

export interface WsRoomClient {
  connect: () => Promise<void>;
  createRoom: (playerCount?: number) => void;
  joinRoom: (roomCode: string) => void;
  reconnect: (roomCode: string, reconnectToken: string) => void;
  sendMove: (move: { col?: number; boardIdx?: number; cellIdx?: number; cardIdx?: number }) => number;
  sendChat: (message: { id: string; sender: string; text: string; timestamp: number }) => void;
  ping: () => void;
  getSession: () => { roomCode: string | null; seat: number | null; epoch: number; reconnectToken: string | null };
  close: () => void;
}

export function createWsRoomClient(options: WsRoomClientOptions): WsRoomClient {
  const WsCtor = options.WebSocketClass ?? (WebSocket as unknown as new (url: string) => WsSocketClientLike);
  let socket: WsSocketClientLike | null = null;
  let roomCode: string | null = null;
  let seat: number | null = null;
  let epoch = 0;
  let reconnectToken: string | null = null;
  let nextSeq = 1;
  let reqCounter = 0;
  let closedByUser = false;

  let pendingReject: ((err: Error) => void) | null = null;

  function detachSocket(ws: WsSocketClientLike | null): void {
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
  }

  function sendJson(payload: Record<string, unknown>): void {
    if (!socket || socket.readyState !== 1) {
      throw new Error('WS_NOT_CONNECTED');
    }
    socket.send(JSON.stringify(payload));
  }

  function nextRequestId(): string {
    reqCounter += 1;
    return `req-${Date.now()}-${reqCounter}`;
  }

  function handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'welcome') {
      roomCode = String(msg.roomCode ?? '');
      seat = Number(msg.seat ?? 0);
      epoch = Number(msg.epoch ?? 1);
      reconnectToken = typeof msg.reconnectToken === 'string' ? msg.reconnectToken : null;
      options.onWelcome?.({
        seat,
        roomCode,
        epoch,
        reconnectToken: reconnectToken ?? '',
        players: Array.isArray(msg.players) ? msg.players : [],
        state: msg.state,
      });
    } else if (msg.type === 'reconnected') {
      roomCode = String(msg.roomCode ?? '');
      seat = Number(msg.seat ?? 0);
      epoch = Number(msg.epoch ?? 1);
      reconnectToken = typeof msg.reconnectToken === 'string' ? msg.reconnectToken : null;
      options.onReconnected?.({
        seat,
        roomCode,
        epoch,
        reconnectToken: reconnectToken ?? '',
        players: Array.isArray(msg.players) ? msg.players : [],
        state: msg.state,
      });
    } else if (msg.type === 'state') {
      options.onState?.({
        state: msg.state,
        players: Array.isArray(msg.players) ? msg.players : undefined,
      });
    } else if (msg.type === 'ack' && typeof msg.seq === 'number') {
      options.onAck?.(msg.seq);
    } else if (msg.type === 'chat') {
      options.onChat?.(msg.message);
    } else if (msg.type === 'match_settled') {
      options.onMatchSettled?.({
        matchId: String(msg.matchId ?? ''),
        winnerSeat: typeof msg.winnerSeat === 'number' ? msg.winnerSeat : null,
        xpAwarded: (msg.xpAwarded as Record<string, number>) ?? {},
      });
    } else if (msg.type === 'error') {
      options.onError?.({
        code: String(msg.code ?? 'WS_ERROR'),
        message: String(msg.message ?? 'WebSocket error'),
      });
    }
  }

  return {
    connect(): Promise<void> {
      closedByUser = false;
      if (socket) {
        const prev = socket;
        socket = null;
        detachSocket(prev);
        try {
          prev.close(1000, 'Replaced by new connection');
        } catch {
          // Ignore close errors on replaced socket
        }
      }
      if (pendingReject) {
        pendingReject(new Error('WS_CONNECTION_REPLACED'));
        pendingReject = null;
      }

      const base = options.wsBaseUrl.replace(/\/+$/, '');
      const url = `${base}/ws/rooms/${options.gameId}`;
      return new Promise((resolve, reject) => {
        const ws = new WsCtor(url);
        socket = ws;
        let settled = false;
        pendingReject = (err: Error) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        };

        ws.onopen = () => {
          if (socket !== ws) return;
          if (!settled) {
            settled = true;
            pendingReject = null;
            resolve();
          }
        };
        ws.onmessage = (ev) => {
          if (socket !== ws) return;
          handleMessage(ev.data);
        };
        ws.onerror = (err) => {
          if (socket !== ws) return;
          if (!settled) {
            settled = true;
            pendingReject = null;
            reject(err);
          }
        };
        ws.onclose = (ev) => {
          if (socket !== ws) return;
          socket = null;
          detachSocket(ws);
          options.onClose?.(ev.code, ev.reason);
          if (!closedByUser && !settled) {
            settled = true;
            pendingReject = null;
            reject(new Error(`WS_CLOSED_${ev.code ?? 1006}`));
          }
        };
      });
    },

    createRoom(playerCount?: number): void {
      sendJson({
        type: 'create_room',
        gameId: options.gameId,
        ...(typeof playerCount === 'number' ? { playerCount } : {}),
        requestId: nextRequestId(),
      });
    },

    joinRoom(code: string): void {
      sendJson({
        type: 'join_room',
        roomCode: code.trim().toUpperCase(),
        requestId: nextRequestId(),
      });
    },

    reconnect(code: string, token: string): void {
      sendJson({
        type: 'reconnect',
        roomCode: code.trim().toUpperCase(),
        reconnectToken: token,
        requestId: nextRequestId(),
      });
    },

    sendMove(move: { col?: number; boardIdx?: number; cellIdx?: number; cardIdx?: number }): number {
      const seq = nextSeq++;
      sendJson({
        type: 'move',
        ...move,
        seq,
        requestId: nextRequestId(),
      });
      return seq;
    },

    sendChat(message: { id: string; sender: string; text: string; timestamp: number }): void {
      sendJson({
        type: 'chat',
        message: {
          ...message,
          gameId: options.gameId,
        },
        requestId: nextRequestId(),
      });
    },

    ping(): void {
      sendJson({ type: 'ping', ts: Date.now() });
    },

    getSession() {
      return { roomCode, seat, epoch, reconnectToken };
    },

    close(): void {
      closedByUser = true;
      const prev = socket;
      socket = null;
      detachSocket(prev);
      if (pendingReject) {
        pendingReject(new Error('WS_CLOSED_BY_CLIENT'));
        pendingReject = null;
      }
      if (prev) {
        try {
          prev.close(1000, 'Client closed');
        } catch {
          // Ignore close errors
        }
      }
    },
  };
}
