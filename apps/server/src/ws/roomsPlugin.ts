import type { FastifyPluginAsync } from 'fastify';
import { RoomMessageSchema } from '@arcade/protocol';
import type { EnvConfig } from '../config/env.js';
import type { ArcadeRepository } from '../repositories/arcade-repository.js';
import {
  SESSION_COOKIE_NAME,
  isAllowedOrigin,
  parseCookies,
  verifySessionToken,
  type SessionSigningConfig,
} from '../security/session.js';
import {
  CHAT_RATE_LIMIT_MS,
  RoomManager,
  isSupportedGameId,
  type SupportedGameId,
  type WsSocketLike,
} from './roomManager.js';

export function createRoomsPlugin(
  repo: ArcadeRepository,
  env: EnvConfig,
  signing: SessionSigningConfig,
  manager: RoomManager,
): FastifyPluginAsync {
  return async (fastify) => {
    fastify.get('/ws/rooms/:gameId', { websocket: true }, async (socket, request) => {
      const origin = request.headers.origin;
      const fetchSite = request.headers['sec-fetch-site'] as string | undefined;
      if (!isAllowedOrigin(origin, fetchSite, env.CORS_ORIGIN)) {
        socket.send(JSON.stringify({ type: 'error', code: 'FORBIDDEN_ORIGIN', message: 'Untrusted origin' }));
        socket.close(1008, 'Untrusted origin');
        return;
      }

      const cookies = parseCookies(request.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      const verified = rawToken ? verifySessionToken(rawToken, signing) : null;
      const activeSession = verified ? await repo.findActiveSession(verified.sessionId) : null;
      if (!activeSession) {
        socket.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Valid guest session cookie required' }));
        socket.close(1008, 'Unauthorized');
        return;
      }

      const profile = await repo.getProfileById(activeSession.userId);
      const userId = activeSession.userId;
      const username = profile?.username ?? 'Guest';
      const avatar = profile?.avatar ?? 'classic-red';
      const paramGameId = (request.params as { gameId?: string }).gameId;
      if (paramGameId && !isSupportedGameId(paramGameId)) {
        socket.send(JSON.stringify({ type: 'error', code: 'UNSUPPORTED_GAME', message: 'Unsupported gameId' }));
        socket.close(1008, 'Unsupported gameId');
        return;
      }
      const wsLike = socket as unknown as WsSocketLike;

      let currentRoomCode: string | null = null;

      socket.on('message', async (raw: Buffer | string) => {
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(raw.toString());
        } catch {
          wsLike.send(JSON.stringify({ type: 'error', code: 'BAD_JSON', message: 'Invalid JSON' }));
          return;
        }

        const msgParsed = RoomMessageSchema.safeParse(parsedJson);
        if (!msgParsed.success) {
          wsLike.send(JSON.stringify({ type: 'error', code: 'VALIDATION_ERROR', message: 'Invalid room message' }));
          return;
        }
        const msg = msgParsed.data;

        if (msg.type === 'ping') {
          wsLike.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
          return;
        }

        if (msg.type === 'create_room') {
          const rawGameId = paramGameId || msg.gameId;
          if (!isSupportedGameId(rawGameId)) {
            wsLike.send(JSON.stringify({ type: 'error', code: 'UNSUPPORTED_GAME', message: 'Unsupported gameId' }));
            return;
          }
          const res = manager.createRoom({
            gameId: rawGameId as SupportedGameId,
            userId,
            name: username,
            avatar,
            socket: wsLike,
            playerCount: msg.playerCount,
          });
          if (!res.ok) {
            wsLike.send(JSON.stringify({ type: 'error', code: res.code, message: res.message }));
            return;
          }
          currentRoomCode = res.room.roomCode;
          wsLike.send(
            JSON.stringify({
              type: 'welcome',
              seat: 0,
              roomCode: res.room.roomCode,
              epoch: res.room.epoch,
              reconnectToken: res.reconnectToken,
              players: res.room.seats.map((s) => ({
                seat: s.seat,
                name: s.name,
                avatar: s.avatar,
                connected: s.connected,
              })),
              state: manager.publicStateForBroadcast(res.room),
            }),
          );
          return;
        }

        if (msg.type === 'join_room') {
          const res = manager.joinRoom({
            roomCode: msg.roomCode,
            userId,
            ip: request.ip,
            name: username,
            avatar,
            socket: wsLike,
          });
          if (!res.ok) {
            wsLike.send(JSON.stringify({ type: 'error', code: res.code, message: res.message }));
            return;
          }
          currentRoomCode = res.room.roomCode;
          const players = res.room.seats.map((s) => ({
            seat: s.seat,
            name: s.name,
            avatar: s.avatar,
            connected: s.connected,
          }));
          wsLike.send(
            JSON.stringify({
              type: 'welcome',
              seat: res.seat,
              roomCode: res.room.roomCode,
              epoch: res.room.epoch,
              reconnectToken: res.reconnectToken,
              players,
              state: manager.publicStateForBroadcast(res.room),
            }),
          );
          const pubState = manager.publicStateForBroadcast(res.room);
          for (const s of res.room.seats) {
            if (s.seat !== res.seat && s.socket?.readyState === 1) {
              s.socket.send(JSON.stringify({ type: 'state', state: pubState, players }));
            }
          }
          return;
        }

        if (msg.type === 'reconnect') {
          const res = manager.reconnectSeat({
            roomCode: msg.roomCode,
            reconnectToken: msg.reconnectToken,
            authenticatedUserId: userId,
            socket: wsLike,
          });
          if (!res.ok) {
            wsLike.send(JSON.stringify({ type: 'error', code: res.code, message: res.message }));
            return;
          }
          currentRoomCode = res.room.roomCode;
          wsLike.send(
            JSON.stringify({
              type: 'reconnected',
              roomCode: res.room.roomCode,
              seat: res.seat,
              epoch: res.room.epoch,
              reconnectToken: res.reconnectToken,
              players: res.room.seats.map((s) => ({
                seat: s.seat,
                name: s.name,
                avatar: s.avatar,
                connected: s.connected,
              })),
              state: manager.publicStateForBroadcast(res.room),
            }),
          );
          return;
        }

        if (!currentRoomCode) {
          wsLike.send(JSON.stringify({ type: 'error', code: 'NOT_IN_ROOM', message: 'Join or create a room first' }));
          return;
        }
        const room = manager.getRoom(currentRoomCode);
        const seat = room?.seats.find((s) => s.userId === userId);
        if (!room || !seat) {
          wsLike.send(JSON.stringify({ type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room closed' }));
          return;
        }

        const rateErr = manager.checkRateLimitAndDedup(
          seat,
          room,
          msg.type === 'move' ? msg.seq : undefined,
          msg.requestId,
        );
        if (rateErr) {
          wsLike.send(JSON.stringify({ type: 'error', code: rateErr, message: rateErr }));
          return;
        }

        if (msg.type === 'chat') {
          const now = Date.now();
          if (now - seat.lastChatAt < CHAT_RATE_LIMIT_MS) {
            wsLike.send(JSON.stringify({ type: 'error', code: 'CHAT_RATE_LIMITED', message: 'Slow down chat' }));
            return;
          }
          seat.lastChatAt = now;
          manager.recordSeqAndRequestId(seat, room, undefined, msg.requestId);
          const chatPayload = JSON.stringify({
            type: 'chat',
            message: {
              ...msg.message,
              sender: seat.name,
              timestamp: now,
            },
          });
          for (const s of room.seats) {
            if (s.socket?.readyState === 1) s.socket.send(chatPayload);
          }
          return;
        }

        if (msg.type === 'move') {
          const moveRes = await manager.applyMove(room, seat.seat, msg);
          if (!moveRes.ok) {
            wsLike.send(JSON.stringify({ type: 'error', code: moveRes.code, message: moveRes.message }));
            return;
          }
          manager.recordSeqAndRequestId(seat, room, msg.seq, msg.requestId);
          if (typeof msg.seq === 'number') {
            wsLike.send(JSON.stringify({ type: 'ack', seq: msg.seq }));
          }
          const statePayload = JSON.stringify({
            type: 'state',
            state: manager.publicStateForBroadcast(room),
          });
          for (const s of room.seats) {
            if (s.socket?.readyState === 1) s.socket.send(statePayload);
          }
          if (moveRes.settled) {
            const settledPayload = JSON.stringify({ type: 'match_settled', ...moveRes.settled });
            for (const s of room.seats) {
              if (s.socket?.readyState === 1) s.socket.send(settledPayload);
            }
          }
        }
      });

      socket.on('close', () => {
        if (currentRoomCode) {
          manager.handleDisconnect(currentRoomCode, userId);
        }
      });
    });
  };
}
