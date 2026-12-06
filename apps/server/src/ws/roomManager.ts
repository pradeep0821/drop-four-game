import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { newGame as dfNewGame, playMove as dfPlayMove } from '@arcade/drop-four';
import {
  createGame as mmCreateGame,
  flipCard as mmFlipCard,
  getPublicState as mmGetPublicState,
  resolveMismatch as mmResolveMismatch,
} from '@arcade/memory-match';
import {
  createGame as utttCreateGame,
  playMove as utttPlayMove,
} from '@arcade/ultimate-tic-tac-toe';
import type { ArcadeRepository } from '../repositories/arcade-repository.js';
import type { SessionSigningConfig } from '../security/session.js';

export const SUPPORTED_GAME_IDS = ['drop-four', 'memory-match', 'ultimate-tic-tac-toe'] as const;
export type SupportedGameId = (typeof SUPPORTED_GAME_IDS)[number];

export function isSupportedGameId(gameId: unknown): gameId is SupportedGameId {
  return typeof gameId === 'string' && (SUPPORTED_GAME_IDS as readonly string[]).includes(gameId);
}

export interface WsSocketLike {
  readyState: number;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
}

export interface RoomSeat {
  seat: number;
  userId: string;
  name: string;
  avatar: string;
  connected: boolean;
  socket: WsSocketLike | null;
  lastSeq: number;
  lastChatAt: number;
  msgCountWindowStart: number;
  msgCountInWindow: number;
  graceTimer: ReturnType<typeof setTimeout> | null;
  activeJti: string;
}

export interface RoomState {
  roomCode: string;
  matchId: string;
  gameId: SupportedGameId;
  hostUserId: string;
  maxPlayers: number;
  epoch: number;
  status: 'waiting' | 'in_game' | 'finished' | 'closed';
  seats: RoomSeat[];
  engineState: unknown;
  movesLog: unknown[];
  seenRequestIds: string[];
  seenRequestIdSet: Set<string>;
  createdAtMs: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  maxGraceTimer: ReturnType<typeof setTimeout> | null;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LEN = 6;
export const MAX_ACTIVE_ROOMS = 500;
export const MAX_ROOMS_PER_USER = 2;
export const SEAT_GRACE_MS = 60_000;
export const MAX_SIMULTANEOUS_GRACE_MS = 90_000;
export const BLACKLIST_TTL_MS = 120_000;
export const FAILED_JOIN_WINDOW_MS = 60_000;
export const MAX_FAILED_JOINS_PER_WINDOW = 10;
export const MAX_SEEN_REQUEST_IDS = 100;
export const MAX_MSGS_PER_SEC = 15;
export const CHAT_RATE_LIMIT_MS = 1000;
export const IDLE_ROOM_TTL_MS = 30 * 60_000;
export const FINISHED_ROOM_TTL_MS = 15 * 60_000;

export class RoomManager {
  private readonly rooms = new Map<string, RoomState>();
  private readonly blacklistedCodes = new Map<string, number>();
  private readonly failedJoinsByKey = new Map<string, number[]>();
  private isShuttingDown = false;

  constructor(
    private readonly repo: ArcadeRepository,
    private readonly signing: SessionSigningConfig,
  ) {}

  isBlacklisted(roomCode: string, now = Date.now()): boolean {
    const exp = this.blacklistedCodes.get(roomCode);
    if (exp === undefined) return false;
    if (exp <= now) {
      this.blacklistedCodes.delete(roomCode);
      return false;
    }
    return true;
  }

  blacklistRoomCode(roomCode: string, ttlMs = BLACKLIST_TTL_MS): void {
    this.blacklistedCodes.set(roomCode, Date.now() + ttlMs);
  }

  generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 32; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LEN; i++) {
        code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code) && !this.isBlacklisted(code)) {
        return code;
      }
    }
    throw new Error('ROOM_CODE_EXHAUSTED');
  }

  private recordFailedJoin(userId: string, ip: string): boolean {
    const now = Date.now();
    for (const key of [`u:${userId}`, `ip:${ip}`]) {
      const list = (this.failedJoinsByKey.get(key) ?? []).filter(
        (ts) => now - ts < FAILED_JOIN_WINDOW_MS,
      );
      list.push(now);
      this.failedJoinsByKey.set(key, list);
      if (list.length > MAX_FAILED_JOINS_PER_WINDOW) {
        return true;
      }
    }
    return false;
  }

  private isJoinRateLimited(userId: string, ip: string): boolean {
    const now = Date.now();
    for (const key of [`u:${userId}`, `ip:${ip}`]) {
      const list = (this.failedJoinsByKey.get(key) ?? []).filter(
        (ts) => now - ts < FAILED_JOIN_WINDOW_MS,
      );
      this.failedJoinsByKey.set(key, list);
      if (list.length >= MAX_FAILED_JOINS_PER_WINDOW) {
        return true;
      }
    }
    return false;
  }

  signReconnectToken(payload: {
    roomCode: string;
    seat: number;
    userId: string;
    epoch: number;
    jti: string;
  }): string {
    const body = Buffer.from(
      JSON.stringify({ ...payload, exp: Date.now() + BLACKLIST_TTL_MS }),
    ).toString('base64url');
    const sig = createHmac('sha256', this.signing.currentSecret)
      .update(`${this.signing.currentKid}.${body}`)
      .digest('base64url');
    return `${this.signing.currentKid}.${body}.${sig}`;
  }

  verifyReconnectToken(token: string): {
    roomCode: string;
    seat: number;
    userId: string;
    epoch: number;
    jti: string;
    exp: number;
  } | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [kid, body, providedSig] = parts;
    let secret: string | undefined;
    if (kid === this.signing.currentKid) {
      secret = this.signing.currentSecret;
    } else if (
      this.signing.previousSecret &&
      (!this.signing.previousKid || kid === this.signing.previousKid)
    ) {
      secret = this.signing.previousSecret;
    }
    if (!secret) return null;

    const expectedSig = createHmac('sha256', secret)
      .update(`${kid}.${body}`)
      .digest('base64url');
    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    try {
      const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (
        typeof decoded?.roomCode === 'string' &&
        typeof decoded?.seat === 'number' &&
        typeof decoded?.userId === 'string' &&
        typeof decoded?.epoch === 'number' &&
        typeof decoded?.jti === 'string' &&
        typeof decoded?.exp === 'number' &&
        decoded.exp > Date.now()
      ) {
        return decoded;
      }
      return null;
    } catch {
      return null;
    }
  }

  private createEngineState(gameId: SupportedGameId, playerCount: number): unknown {
    if (gameId === 'drop-four') return dfNewGame(playerCount);
    if (gameId === 'memory-match') return mmCreateGame({ mode: 'online', difficulty: 'medium' });
    return utttCreateGame();
  }

  publicStateForBroadcast(room: RoomState): unknown {
    if (room.gameId === 'memory-match') {
      return mmGetPublicState(room.engineState as Parameters<typeof mmGetPublicState>[0]);
    }
    return room.engineState;
  }

  private scheduleIdleTimer(room: RoomState, ttlMs: number): void {
    if (room.idleTimer) clearTimeout(room.idleTimer);
    room.idleTimer = setTimeout(() => {
      if (this.rooms.get(room.roomCode) === room) {
        this.closeRoom(room.roomCode, 'ROOM_IDLE_TIMEOUT');
      }
    }, ttlMs);
  }

  createRoom(opts: {
    gameId: SupportedGameId;
    userId: string;
    name: string;
    avatar: string;
    socket: WsSocketLike;
    playerCount?: number;
  }): { ok: true; room: RoomState; reconnectToken: string } | { ok: false; code: string; message: string } {
    if (this.isShuttingDown) {
      return { ok: false, code: 'ROOM_EXPIRED_OR_RESTARTED', message: 'Server is shutting down' };
    }
    if (!isSupportedGameId(opts.gameId)) {
      return { ok: false, code: 'UNSUPPORTED_GAME', message: 'Unsupported gameId' };
    }
    if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
      return { ok: false, code: 'SERVER_CAPACITY_REACHED', message: 'Max active rooms reached' };
    }
    let userRooms = 0;
    for (const r of this.rooms.values()) {
      if (r.hostUserId === opts.userId && r.status !== 'closed') userRooms++;
    }
    if (userRooms >= MAX_ROOMS_PER_USER) {
      return { ok: false, code: 'TOO_MANY_ROOMS', message: 'Too many active rooms for session' };
    }

    const roomCode = this.generateUniqueRoomCode();
    const maxPlayers = opts.gameId === 'drop-four' ? Math.min(4, Math.max(2, opts.playerCount ?? 2)) : 2;
    const jti = randomBytes(12).toString('hex');
    const seat0: RoomSeat = {
      seat: 0,
      userId: opts.userId,
      name: opts.name,
      avatar: opts.avatar,
      connected: true,
      socket: opts.socket,
      lastSeq: -1,
      lastChatAt: 0,
      msgCountWindowStart: Date.now(),
      msgCountInWindow: 0,
      graceTimer: null,
      activeJti: jti,
    };

    const room: RoomState = {
      roomCode,
      matchId: randomUUID(),
      gameId: opts.gameId,
      hostUserId: opts.userId,
      maxPlayers,
      epoch: 1,
      status: 'waiting',
      seats: [seat0],
      engineState: this.createEngineState(opts.gameId, maxPlayers),
      movesLog: [],
      seenRequestIds: [],
      seenRequestIdSet: new Set(),
      createdAtMs: Date.now(),
      idleTimer: null,
      maxGraceTimer: null,
    };

    this.rooms.set(roomCode, room);
    this.scheduleIdleTimer(room, IDLE_ROOM_TTL_MS);
    const reconnectToken = this.signReconnectToken({
      roomCode,
      seat: 0,
      userId: opts.userId,
      epoch: room.epoch,
      jti,
    });
    return { ok: true, room, reconnectToken };
  }

  joinRoom(opts: {
    roomCode: string;
    userId: string;
    ip: string;
    name: string;
    avatar: string;
    socket: WsSocketLike;
  }): { ok: true; room: RoomState; seat: number; reconnectToken: string } | { ok: false; code: string; message: string } {
    const code = opts.roomCode.trim().toUpperCase();
    if (this.isJoinRateLimited(opts.userId, opts.ip)) {
      return { ok: false, code: 'JOIN_RATE_LIMITED', message: 'Too many failed join attempts' };
    }
    if (this.isBlacklisted(code)) {
      this.recordFailedJoin(opts.userId, opts.ip);
      return { ok: false, code: 'ROOM_EXPIRED_OR_RESTARTED', message: 'Room expired or closed' };
    }
    const room = this.rooms.get(code);
    if (!room || room.status === 'closed') {
      this.recordFailedJoin(opts.userId, opts.ip);
      return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Room not found' };
    }

    const existingSeat = room.seats.find((s) => s.userId === opts.userId);
    if (existingSeat) {
      if (existingSeat.connected) {
        return { ok: false, code: 'ALREADY_IN_ROOM', message: 'User already active in room' };
      }
      // Rebind disconnected seat
      if (existingSeat.graceTimer) {
        clearTimeout(existingSeat.graceTimer);
        existingSeat.graceTimer = null;
      }
      existingSeat.connected = true;
      existingSeat.socket = opts.socket;
      existingSeat.activeJti = randomBytes(12).toString('hex');
      room.epoch++;
      const reconnectToken = this.signReconnectToken({
        roomCode: room.roomCode,
        seat: existingSeat.seat,
        userId: opts.userId,
        epoch: room.epoch,
        jti: existingSeat.activeJti,
      });
      return { ok: true, room, seat: existingSeat.seat, reconnectToken };
    }

    if (room.seats.length >= room.maxPlayers) {
      this.recordFailedJoin(opts.userId, opts.ip);
      return { ok: false, code: 'ROOM_FULL', message: 'Room is full' };
    }

    const seatNum = room.seats.length;
    const jti = randomBytes(12).toString('hex');
    const newSeat: RoomSeat = {
      seat: seatNum,
      userId: opts.userId,
      name: opts.name,
      avatar: opts.avatar,
      connected: true,
      socket: opts.socket,
      lastSeq: -1,
      lastChatAt: 0,
      msgCountWindowStart: Date.now(),
      msgCountInWindow: 0,
      graceTimer: null,
      activeJti: jti,
    };
    room.seats.push(newSeat);
    if (room.seats.length === room.maxPlayers && room.status === 'waiting') {
      room.status = 'in_game';
    }
    this.scheduleIdleTimer(room, IDLE_ROOM_TTL_MS);
    const reconnectToken = this.signReconnectToken({
      roomCode: room.roomCode,
      seat: seatNum,
      userId: opts.userId,
      epoch: room.epoch,
      jti,
    });
    return { ok: true, room, seat: seatNum, reconnectToken };
  }

  reconnectSeat(opts: {
    roomCode: string;
    reconnectToken: string;
    authenticatedUserId: string;
    socket: WsSocketLike;
  }): { ok: true; room: RoomState; seat: number; reconnectToken: string } | { ok: false; code: string; message: string } {
    const code = opts.roomCode.trim().toUpperCase();
    if (this.isBlacklisted(code)) {
      return { ok: false, code: 'ROOM_EXPIRED_OR_RESTARTED', message: 'Room expired or closed' };
    }
    const room = this.rooms.get(code);
    if (!room || room.status === 'closed') {
      return { ok: false, code: 'ROOM_EXPIRED_OR_RESTARTED', message: 'Room no longer exists' };
    }
    const verified = this.verifyReconnectToken(opts.reconnectToken);
    if (
      !verified ||
      verified.roomCode !== code ||
      verified.userId !== opts.authenticatedUserId ||
      verified.epoch !== room.epoch
    ) {
      return { ok: false, code: 'INVALID_RECONNECT_TOKEN', message: 'Invalid or expired reconnect token' };
    }
    const seat = room.seats.find((s) => s.seat === verified.seat && s.userId === opts.authenticatedUserId);
    if (!seat || seat.activeJti !== verified.jti) {
      return { ok: false, code: 'RECONNECT_TOKEN_REPLAYED', message: 'Reconnect token already used or invalidated' };
    }

    if (seat.graceTimer) {
      clearTimeout(seat.graceTimer);
      seat.graceTimer = null;
    }
    if (room.maxGraceTimer && room.seats.every((s) => s.connected || s.seat === seat.seat)) {
      clearTimeout(room.maxGraceTimer);
      room.maxGraceTimer = null;
    }

    seat.connected = true;
    seat.socket = opts.socket;
    seat.activeJti = randomBytes(12).toString('hex');
    room.epoch++;
    this.scheduleIdleTimer(
      room,
      room.status === 'finished' ? FINISHED_ROOM_TTL_MS : IDLE_ROOM_TTL_MS,
    );

    const nextToken = this.signReconnectToken({
      roomCode: room.roomCode,
      seat: seat.seat,
      userId: seat.userId,
      epoch: room.epoch,
      jti: seat.activeJti,
    });
    return { ok: true, room, seat: seat.seat, reconnectToken: nextToken };
  }

  handleDisconnect(roomCode: string, userId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room || room.status === 'closed') return;
    const seat = room.seats.find((s) => s.userId === userId);
    if (!seat) return;

    seat.connected = false;
    seat.socket = null;
    if (seat.graceTimer) clearTimeout(seat.graceTimer);
    seat.graceTimer = setTimeout(() => {
      this.closeRoom(room.roomCode, 'GRACE_EXPIRED');
    }, SEAT_GRACE_MS);

    if (!room.maxGraceTimer && room.seats.every((s) => !s.connected)) {
      room.maxGraceTimer = setTimeout(() => {
        this.closeRoom(room.roomCode, 'ALL_DISCONNECTED');
      }, MAX_SIMULTANEOUS_GRACE_MS);
    }
  }

  checkRateLimitAndDedup(seat: RoomSeat, room: RoomState, seq?: number, requestId?: string): string | null {
    const now = Date.now();
    if (now - seat.msgCountWindowStart >= 1000) {
      seat.msgCountWindowStart = now;
      seat.msgCountInWindow = 0;
    }
    seat.msgCountInWindow++;
    if (seat.msgCountInWindow > MAX_MSGS_PER_SEC) {
      return 'RATE_LIMITED';
    }
    if (typeof seq === 'number' && seq <= seat.lastSeq) {
      return 'OUT_OF_ORDER_SEQ';
    }
    if (requestId && room.seenRequestIdSet.has(requestId)) {
      return 'DUPLICATE_REQUEST';
    }
    return null;
  }

  recordSeqAndRequestId(seat: RoomSeat, room: RoomState, seq?: number, requestId?: string): void {
    if (typeof seq === 'number' && seq > seat.lastSeq) {
      seat.lastSeq = seq;
    }
    if (requestId && !room.seenRequestIdSet.has(requestId)) {
      room.seenRequestIdSet.add(requestId);
      room.seenRequestIds.push(requestId);
      if (room.seenRequestIds.length > MAX_SEEN_REQUEST_IDS) {
        const oldest = room.seenRequestIds.shift();
        if (oldest) room.seenRequestIdSet.delete(oldest);
      }
    }
  }

  async applyMove(
    room: RoomState,
    seatIdx: number,
    move: { col?: number; boardIdx?: number; cellIdx?: number; cardIdx?: number },
  ): Promise<{ ok: true; settled?: { matchId: string; winnerSeat: number | null; xpAwarded: Record<string, number> } } | { ok: false; code: string; message: string }> {
    if (room.status !== 'in_game') {
      return { ok: false, code: 'GAME_NOT_ACTIVE', message: 'Match is not active' };
    }

    let over = false;
    let winnerSeat: number | null = null;

    if (room.gameId === 'drop-four') {
      const s = room.engineState as { turn: number; over: boolean; draw: boolean; win: number[] | null; g: number[] };
      if (s.turn !== seatIdx) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Not your turn' };
      if (typeof move.col !== 'number' || !dfPlayMove(s, move.col)) {
        return { ok: false, code: 'INVALID_MOVE', message: 'Invalid Drop Four column' };
      }
      room.movesLog.push({ seat: seatIdx, col: move.col });
      if (s.over) {
        over = true;
        winnerSeat = s.win ? s.g[s.win[0]] : null;
      }
    } else if (room.gameId === 'ultimate-tic-tac-toe') {
      const s = room.engineState as { turn: 'X' | 'O'; winner: 'X' | 'O' | 'D' | null };
      const expectedSeat = s.turn === 'X' ? 0 : 1;
      if (expectedSeat !== seatIdx) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Not your turn' };
      if (
        typeof move.boardIdx !== 'number' ||
        typeof move.cellIdx !== 'number' ||
        !utttPlayMove(s as Parameters<typeof utttPlayMove>[0], move.boardIdx, move.cellIdx)
      ) {
        return { ok: false, code: 'INVALID_MOVE', message: 'Invalid UTTT move' };
      }
      room.movesLog.push({ seat: seatIdx, boardIdx: move.boardIdx, cellIdx: move.cellIdx });
      if (s.winner !== null) {
        over = true;
        winnerSeat = s.winner === 'D' ? null : s.winner === 'X' ? 0 : 1;
      }
    } else if (room.gameId === 'memory-match') {
      const s = room.engineState as { turn: number; over: boolean; winner: number | null; flipped: number[] };
      if (s.flipped.length >= 2) mmResolveMismatch(s as Parameters<typeof mmResolveMismatch>[0]);
      if (s.turn !== seatIdx) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Not your turn' };
      if (typeof move.cardIdx !== 'number') {
        return { ok: false, code: 'INVALID_MOVE', message: 'cardIdx required' };
      }
      const res = mmFlipCard(s as Parameters<typeof mmFlipCard>[0], move.cardIdx);
      if (!res.flipped) {
        return { ok: false, code: 'INVALID_MOVE', message: 'Invalid card flip' };
      }
      room.movesLog.push({ seat: seatIdx, cardIdx: move.cardIdx });
      if (res.over) {
        over = true;
        winnerSeat = s.winner;
      }
    }

    if (over) {
      room.status = 'finished';
      this.scheduleIdleTimer(room, FINISHED_ROOM_TTL_MS);
      const xpAwarded: Record<string, number> = {};
      const participants = room.seats.map((s) => {
        const result: 'win' | 'loss' | 'draw' =
          winnerSeat === null ? 'draw' : s.seat === winnerSeat ? 'win' : 'loss';
        const xpEarned = result === 'win' ? 30 : result === 'draw' ? 15 : 10;
        xpAwarded[s.userId] = xpEarned;
        return { userId: s.userId, seat: s.seat, result, xpEarned };
      });
      await this.repo.settleCompletedMatch({
        matchId: room.matchId,
        gameId: room.gameId,
        mode: 'online',
        playerCount: room.seats.length,
        winnerSeat,
        movesJson: room.movesLog,
        durationMs: Date.now() - room.createdAtMs,
        participants,
      });
      return { ok: true, settled: { matchId: room.matchId, winnerSeat, xpAwarded } };
    }

    this.scheduleIdleTimer(room, IDLE_ROOM_TTL_MS);
    return { ok: true };
  }

  closeRoom(roomCode: string, reason: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    room.status = 'closed';
    if (room.idleTimer) clearTimeout(room.idleTimer);
    if (room.maxGraceTimer) clearTimeout(room.maxGraceTimer);
    for (const s of room.seats) {
      if (s.graceTimer) clearTimeout(s.graceTimer);
      if (s.socket && s.socket.readyState === 1) {
        try {
          s.socket.send(JSON.stringify({ type: 'error', code: reason, message: 'Room closed' }));
          s.socket.close(1001, reason);
        } catch {
          // Ignore socket close errors
        }
      }
    }
    this.rooms.delete(roomCode);
    this.blacklistRoomCode(roomCode);
  }

  shutdown(): void {
    this.isShuttingDown = true;
    for (const code of Array.from(this.rooms.keys())) {
      this.closeRoom(code, 'ROOM_EXPIRED_OR_RESTARTED');
    }
    this.rooms.clear();
  }

  getRoom(roomCode: string): RoomState | undefined {
    return this.rooms.get(roomCode);
  }
}
