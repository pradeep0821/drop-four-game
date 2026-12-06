import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// @ts-expect-error -- ws has no @types/ws installed
import WebSocket from 'ws';
import { buildApp } from '../app.js';
import { parseEnv } from '../config/env.js';
import { InMemoryArcadeRepository } from '../repositories/arcade-repository.js';
import {
  FINISHED_ROOM_TTL_MS,
  IDLE_ROOM_TTL_MS,
  MAX_MSGS_PER_SEC,
  MAX_SIMULTANEOUS_GRACE_MS,
  RoomManager,
  type SupportedGameId,
  type WsSocketLike,
} from './roomManager.js';

function makeFakeSocket(): WsSocketLike & { sent: unknown[]; closed: boolean; closeCode?: number } {
  const sent: unknown[] = [];
  return {
    readyState: 1,
    sent,
    closed: false,
    send(data: string) {
      sent.push(JSON.parse(data));
    },
    close(code?: number) {
      this.readyState = 3;
      this.closed = true;
      this.closeCode = code;
    },
  };
}

describe('Step 6.2 Authoritative WS Rooms & Atomic Settlement', () => {
  const signing = {
    currentKid: 'v1',
    currentSecret: 'test-ws-secret-must-be-at-least-32-chars!!',
  };
  let repo: InMemoryArcadeRepository;
  let manager: RoomManager;

  beforeEach(() => {
    repo = new InMemoryArcadeRepository();
    manager = new RoomManager(repo, signing);
  });

  afterEach(() => {
    manager.shutdown();
    vi.useRealTimers();
  });

  it('keeps ENABLE_WS_MULTIPLAYER=false by default while REST endpoints remain active', async () => {
    expect(parseEnv({}).ENABLE_WS_MULTIPLAYER).toBe(false);
    const app = await buildApp({
      env: { NODE_ENV: 'test', DATABASE_URL: undefined },
      logger: false,
    });
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);
    await app.close();
  });

  it('prevents room-code collisions, blacklists closed rooms, and enforces failed-join limits', async () => {
    const p1 = await repo.createGuestWithRecovery({ username: 'Host' });
    const p2 = await repo.createGuestWithRecovery({ username: 'Guest2' });
    const s1 = makeFakeSocket();
    const s2 = makeFakeSocket();

    const created = manager.createRoom({
      gameId: 'drop-four',
      userId: p1.profile.id,
      name: 'Host',
      avatar: 'red',
      socket: s1,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const code = created.room.roomCode;
    manager.closeRoom(code, 'ROOM_EXPIRED_OR_RESTARTED');
    expect(manager.isBlacklisted(code)).toBe(true);

    // Joining blacklisted code is rejected
    const joinBlacklisted = manager.joinRoom({
      roomCode: code,
      userId: p2.profile.id,
      ip: '203.0.113.10',
      name: 'Guest2',
      avatar: 'blue',
      socket: s2,
    });
    expect(joinBlacklisted.ok).toBe(false);
    if (!joinBlacklisted.ok) {
      expect(joinBlacklisted.code).toBe('ROOM_EXPIRED_OR_RESTARTED');
    }

    // Exceeding failed-join limit triggers JOIN_RATE_LIMITED
    for (let i = 0; i < 10; i++) {
      manager.joinRoom({
        roomCode: 'ZZZZZZ',
        userId: p2.profile.id,
        ip: '203.0.113.10',
        name: 'Guest2',
        avatar: 'blue',
        socket: s2,
      });
    }
    const limited = manager.joinRoom({
      roomCode: 'ZZZZZZ',
      userId: p2.profile.id,
      ip: '203.0.113.10',
      name: 'Guest2',
      avatar: 'blue',
      socket: s2,
    });
    expect(limited.ok).toBe(false);
    if (!limited.ok) {
      expect(limited.code).toBe('JOIN_RATE_LIMITED');
    }
  });

  it('enforces full rooms, duplicate joins, single-use reconnectToken replay protection, and expiry', async () => {
    vi.useFakeTimers();
    const p1 = await repo.createGuestWithRecovery({ username: 'P1' });
    const p2 = await repo.createGuestWithRecovery({ username: 'P2' });
    const p3 = await repo.createGuestWithRecovery({ username: 'P3' });
    const s1 = makeFakeSocket();
    const s2 = makeFakeSocket();
    const s3 = makeFakeSocket();

    const created = manager.createRoom({
      gameId: 'ultimate-tic-tac-toe',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: s1,
    });
    if (!created.ok) throw new Error('Expected room');
    const code = created.room.roomCode;

    // Duplicate active join rejected
    const dup = manager.joinRoom({
      roomCode: code,
      userId: p1.profile.id,
      ip: '10.0.0.1',
      name: 'P1',
      avatar: 'red',
      socket: s1,
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe('ALREADY_IN_ROOM');

    const joined = manager.joinRoom({
      roomCode: code,
      userId: p2.profile.id,
      ip: '10.0.0.2',
      name: 'P2',
      avatar: 'blue',
      socket: s2,
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    // Full room rejected
    const full = manager.joinRoom({
      roomCode: code,
      userId: p3.profile.id,
      ip: '10.0.0.3',
      name: 'P3',
      avatar: 'green',
      socket: s3,
    });
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.code).toBe('ROOM_FULL');

    // Disconnect p2, reconnect once -> succeeds; replay same token -> rejected
    manager.handleDisconnect(code, p2.profile.id);
    const s2New = makeFakeSocket();
    const reconn = manager.reconnectSeat({
      roomCode: code,
      reconnectToken: joined.reconnectToken,
      authenticatedUserId: p2.profile.id,
      socket: s2New,
    });
    expect(reconn.ok).toBe(true);

    const replay = manager.reconnectSeat({
      roomCode: code,
      reconnectToken: joined.reconnectToken,
      authenticatedUserId: p2.profile.id,
      socket: makeFakeSocket(),
    });
    expect(replay.ok).toBe(false);

    // Grace expiry closes & blacklists room
    manager.handleDisconnect(code, p2.profile.id);
    vi.advanceTimersByTime(61_000);
    expect(manager.getRoom(code)).toBeUndefined();
    expect(manager.isBlacklisted(code)).toBe(true);
  });

  it('enforces monotonic seq, requestId dedup, rate limits, and memory-match hidden symbols', async () => {
    const p1 = await repo.createGuestWithRecovery({ username: 'P1' });
    const p2 = await repo.createGuestWithRecovery({ username: 'P2' });
    const s1 = makeFakeSocket();
    const s2 = makeFakeSocket();

    const created = manager.createRoom({
      gameId: 'memory-match',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: s1,
    });
    if (!created.ok) throw new Error('Expected room');
    manager.joinRoom({
      roomCode: created.room.roomCode,
      userId: p2.profile.id,
      ip: '10.0.0.2',
      name: 'P2',
      avatar: 'blue',
      socket: s2,
    });

    const pub = manager.publicStateForBroadcast(created.room) as { cards: Array<{ symbol: string | null }> };
    expect(pub.cards.every((c) => c.symbol === null)).toBe(true);

    const seat0 = created.room.seats[0];
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 1, 'r1')).toBeNull();
    manager.recordSeqAndRequestId(seat0, created.room, 1, 'r1');
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 1, 'r2')).toBe('OUT_OF_ORDER_SEQ');
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 2, 'r1')).toBe('DUPLICATE_REQUEST');

    // Rejected check without recordSeqAndRequestId does not poison seq/requestId
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 2, 'r2')).toBeNull();
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 2, 'r2')).toBeNull();
    manager.recordSeqAndRequestId(seat0, created.room, 2, 'r2');
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 2, 'r3')).toBe('OUT_OF_ORDER_SEQ');

    for (let i = 0; i < MAX_MSGS_PER_SEC; i++) {
      manager.checkRateLimitAndDedup(seat0, created.room, 10 + i);
    }
    expect(manager.checkRateLimitAndDedup(seat0, created.room, 999)).toBe('RATE_LIMITED');
  });

  it('settles concurrent duplicate matchIds idempotently and preserves graceful shutdown without partial XP', async () => {
    const p1 = await repo.createGuestWithRecovery({ username: 'Winner' });
    const p2 = await repo.createGuestWithRecovery({ username: 'Loser' });

    const [r1, r2] = await Promise.all([
      repo.settleCompletedMatch({
        matchId: '11111111-1111-4111-8111-111111111111',
        gameId: 'drop-four',
        mode: 'online',
        playerCount: 2,
        winnerSeat: 0,
        durationMs: 12000,
        participants: [
          { userId: p1.profile.id, seat: 0, result: 'win', xpEarned: 30 },
          { userId: p2.profile.id, seat: 1, result: 'loss', xpEarned: 10 },
        ],
      }),
      repo.settleCompletedMatch({
        matchId: '11111111-1111-4111-8111-111111111111',
        gameId: 'drop-four',
        mode: 'online',
        playerCount: 2,
        winnerSeat: 0,
        durationMs: 12000,
        participants: [
          { userId: p1.profile.id, seat: 0, result: 'win', xpEarned: 30 },
          { userId: p2.profile.id, seat: 1, result: 'loss', xpEarned: 10 },
        ],
      }),
    ]);

    expect([r1.settled, r2.settled].filter(Boolean)).toHaveLength(1);
    expect((await repo.getProfileById(p1.profile.id))?.xp).toBe(30);

    // Graceful shutdown closes active rooms without settling unfinished matches
    const s1 = makeFakeSocket();
    const created = manager.createRoom({
      gameId: 'drop-four',
      userId: p1.profile.id,
      name: 'Winner',
      avatar: 'red',
      socket: s1,
    });
    if (!created.ok) throw new Error('Expected room');
    manager.shutdown();
    expect(s1.closed).toBe(true);
    expect(s1.closeCode).toBe(1001);
    expect((await repo.getProfileById(p1.profile.id))?.xp).toBe(30);
  });

  it('rejects unsupported gameIds and cleans up idle and simultaneous-disconnect rooms', async () => {
    vi.useFakeTimers();
    const p1 = await repo.createGuestWithRecovery({ username: 'P1' });
    const p2 = await repo.createGuestWithRecovery({ username: 'P2' });

    const bad = manager.createRoom({
      gameId: 'unknown-game' as SupportedGameId,
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: makeFakeSocket(),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe('UNSUPPORTED_GAME');

    // Idle room TTL
    const idleRoom = manager.createRoom({
      gameId: 'drop-four',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: makeFakeSocket(),
    });
    if (!idleRoom.ok) throw new Error('Expected room');
    vi.advanceTimersByTime(IDLE_ROOM_TTL_MS + 1000);
    expect(manager.getRoom(idleRoom.room.roomCode)).toBeUndefined();
    expect(manager.isBlacklisted(idleRoom.room.roomCode)).toBe(true);

    // Simultaneous disconnect 90s expiry
    const r2 = manager.createRoom({
      gameId: 'drop-four',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: makeFakeSocket(),
    });
    if (!r2.ok) throw new Error('Expected room');
    manager.joinRoom({
      roomCode: r2.room.roomCode,
      userId: p2.profile.id,
      ip: '10.0.0.2',
      name: 'P2',
      avatar: 'blue',
      socket: makeFakeSocket(),
    });
    manager.handleDisconnect(r2.room.roomCode, p1.profile.id);
    manager.handleDisconnect(r2.room.roomCode, p2.profile.id);
    vi.advanceTimersByTime(MAX_SIMULTANEOUS_GRACE_MS + 1000);
    expect(manager.getRoom(r2.room.roomCode)).toBeUndefined();
  });

  it('settles authoritative Drop Four, Memory Match, and Ultimate Tic Tac Toe matches and sweeps finished rooms', async () => {
    vi.useFakeTimers();
    const p1 = await repo.createGuestWithRecovery({ username: 'P1' });
    const p2 = await repo.createGuestWithRecovery({ username: 'P2' });

    // 1. Drop Four vertical win for seat 0
    const df = manager.createRoom({
      gameId: 'drop-four',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: makeFakeSocket(),
    });
    if (!df.ok) throw new Error('Expected DF room');
    manager.joinRoom({
      roomCode: df.room.roomCode,
      userId: p2.profile.id,
      ip: '10.0.0.2',
      name: 'P2',
      avatar: 'blue',
      socket: makeFakeSocket(),
    });
    for (let i = 0; i < 3; i++) {
      expect((await manager.applyMove(df.room, 0, { col: 0 })).ok).toBe(true);
      expect((await manager.applyMove(df.room, 1, { col: 1 })).ok).toBe(true);
    }
    const dfWin = await manager.applyMove(df.room, 0, { col: 0 });
    expect(dfWin.ok).toBe(true);
    if (dfWin.ok) {
      expect(dfWin.settled?.winnerSeat).toBe(0);
    }
    vi.advanceTimersByTime(FINISHED_ROOM_TTL_MS + 1000);
    expect(manager.getRoom(df.room.roomCode)).toBeUndefined();

    // 2. Memory Match Duel completion
    const mm = manager.createRoom({
      gameId: 'memory-match',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: makeFakeSocket(),
    });
    if (!mm.ok) throw new Error('Expected MM room');
    manager.joinRoom({
      roomCode: mm.room.roomCode,
      userId: p2.profile.id,
      ip: '10.0.0.2',
      name: 'P2',
      avatar: 'blue',
      socket: makeFakeSocket(),
    });
    const mmState = mm.room.engineState as {
      turn: number;
      over: boolean;
      cards: Array<{ symbol: string; matched: boolean }>;
    };
    while (!mmState.over) {
      const turn = mmState.turn;
      const bySymbol = new Map<string, number[]>();
      mmState.cards.forEach((c, idx) => {
        if (!c.matched) {
          const list = bySymbol.get(c.symbol) ?? [];
          list.push(idx);
          bySymbol.set(c.symbol, list);
        }
      });
      const pair = Array.from(bySymbol.values()).find((arr) => arr.length >= 2);
      if (!pair) break;
      await manager.applyMove(mm.room, turn, { cardIdx: pair[0] });
      const res = await manager.applyMove(mm.room, turn, { cardIdx: pair[1] });
      if (mmState.over && res.ok) {
        expect(res.settled).toBeDefined();
      }
    }
    expect(mmState.over).toBe(true);

    // 3. Ultimate Tic Tac Toe authoritative move + turn enforcement
    const uttt = manager.createRoom({
      gameId: 'ultimate-tic-tac-toe',
      userId: p1.profile.id,
      name: 'P1',
      avatar: 'red',
      socket: makeFakeSocket(),
    });
    if (!uttt.ok) throw new Error('Expected UTTT room');
    manager.joinRoom({
      roomCode: uttt.room.roomCode,
      userId: p2.profile.id,
      ip: '10.0.0.2',
      name: 'P2',
      avatar: 'blue',
      socket: makeFakeSocket(),
    });
    const utttState = uttt.room.engineState as { turn: 'X' | 'O' };
    const activeSeat = utttState.turn === 'X' ? 0 : 1;
    const wrongSeat = activeSeat === 0 ? 1 : 0;
    const wrongTurn = await manager.applyMove(uttt.room, wrongSeat, { boardIdx: 0, cellIdx: 0 });
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.code).toBe('NOT_YOUR_TURN');
    const validTurn = await manager.applyMove(uttt.room, activeSeat, { boardIdx: 0, cellIdx: 4 });
    expect(validTurn.ok).toBe(true);
  });

  it('enforces real WS upgrade Origin, arcade_sid auth, 16KB maxPayload, and chat rate limiting', async () => {
    const app = await buildApp({
      env: {
        NODE_ENV: 'test',
        DATABASE_URL: undefined,
        ENABLE_WS_MULTIPLAYER: true,
        CORS_ORIGIN: 'http://localhost:5173',
      },
      logger: false,
    });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const wsBase = address.replace('http://', 'ws://');

    try {
      // 1. Untrusted Origin rejected
      await new Promise<void>((resolve) => {
        const ws = new WebSocket(`${wsBase}/ws/rooms/drop-four`, {
          headers: { origin: 'https://evil.example.com' },
        });
        ws.on('close', (code: number) => {
          expect(code).toBe(1008);
          resolve();
        });
      });

      // 2. Missing / invalid arcade_sid rejected
      await new Promise<void>((resolve) => {
        const ws = new WebSocket(`${wsBase}/ws/rooms/drop-four`, {
          headers: { origin: 'http://localhost:5173', cookie: 'arcade_sid=invalid.token' },
        });
        ws.on('close', (code: number) => {
          expect(code).toBe(1008);
          resolve();
        });
      });

      // Obtain valid guest session cookie via REST
      const guestRes = await app.inject({
        method: 'POST',
        url: '/api/v1/guest/session',
        payload: { username: 'WsTester' },
      });
      expect([200, 201]).toContain(guestRes.statusCode);
      const setCookie = guestRes.headers['set-cookie'];
      const cookieHeader = Array.isArray(setCookie) ? setCookie[0].split(';')[0] : String(setCookie).split(';')[0];

      // 3. Oversized payload (> 16 KB) rejected
      await new Promise<void>((resolve) => {
        const ws = new WebSocket(`${wsBase}/ws/rooms/drop-four`, {
          headers: { origin: 'http://localhost:5173', cookie: cookieHeader },
        });
        ws.on('open', () => {
          ws.send('x'.repeat(20 * 1024));
        });
        ws.on('close', (code: number) => {
          expect(code).toBe(1009);
          resolve();
        });
      });

      // 4. Chat rate limiting (1 msg/sec)
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`${wsBase}/ws/rooms/drop-four`, {
          headers: { origin: 'http://localhost:5173', cookie: cookieHeader },
        });
        const msgs: Array<{ type: string; code?: string }> = [];
        ws.on('message', (data: Buffer) => {
          const parsed = JSON.parse(data.toString());
          msgs.push(parsed);
          if (parsed.type === 'welcome') {
            ws.send(JSON.stringify({ type: 'chat', message: { id: 'c1', sender: 'WsTester', text: 'hi 1', timestamp: Date.now() } }));
            ws.send(JSON.stringify({ type: 'chat', message: { id: 'c2', sender: 'WsTester', text: 'hi 2', timestamp: Date.now() } }));
          } else if (parsed.type === 'error' && parsed.code === 'CHAT_RATE_LIMITED') {
            ws.close();
            resolve();
          } else if (parsed.type === 'error') {
            ws.close();
            reject(new Error(`Unexpected WS error: ${JSON.stringify(parsed)}`));
          }
        });
        ws.on('error', reject);
        ws.on('open', () => {
          ws.send(JSON.stringify({ type: 'create_room', gameId: 'drop-four' }));
        });
      });
    } finally {
      await app.close();
    }
  });
});
