import { z } from 'zod';

export const ProfileSchema = z.object({
  name: z.string().trim().min(1).max(24).default('Player'),
  avatar: z.string().trim().min(1).max(8).default('🔴'),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export type Profile = z.infer<typeof ProfileSchema>;

export const SettingsSchema = z.object({
  soundEnabled: z.boolean().default(true),
  hapticsEnabled: z.boolean().default(true),
  reducedMotion: z.boolean().default(false),
  theme: z.enum(['dark', 'light']).default('dark'),
  defaultDifficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
});

export type Settings = z.infer<typeof SettingsSchema>;

export const ArcadeResultSchema = z.object({
  gameId: z.string().min(1),
  mode: z.string().min(1).default('solo'),
  result: z.enum(['win', 'loss', 'draw']).default('win'),
  xpBase: z.number().int().min(0).default(30),
  score: z.number().optional(),
  durationSec: z.number().nonnegative().optional(),
  moves: z.number().int().nonnegative().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  statsPatch: z.record(z.string(), z.unknown()).optional(),
  dailyDateStr: z.string().nullable().optional(),
  dailyPayload: z.record(z.string(), z.unknown()).nullable().optional(),
  achievementHints: z.array(z.string()).default([]),
  timestamp: z.string().optional(),
});

export type ArcadeResult = z.infer<typeof ArcadeResultSchema>;

export const ChatMessageSchema = z.object({
  id: z.string().min(1),
  gameId: z.string().min(1).default('drop-four'),
  sender: z.string().trim().min(1).max(24),
  text: z.string().trim().min(1).max(160),
  avatar: z.string().trim().max(8).optional(),
  timestamp: z.union([z.string(), z.number()]),
  isSystem: z.boolean().optional(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const RoomPlayerMetaSchema = z.object({
  seat: z.number().int().min(0),
  name: z.string().trim().min(1).max(24),
  avatar: z.string().trim().max(8).default('🔴'),
  connected: z.boolean().optional(),
});

export type RoomPlayerMeta = z.infer<typeof RoomPlayerMetaSchema>;

export const RoomMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_room'),
    gameId: z.enum(['drop-four', 'memory-match', 'ultimate-tic-tac-toe']),
    playerCount: z.number().int().min(2).max(4).optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('join_room'),
    roomCode: z.string().trim().min(4).max(16),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('reconnect'),
    roomCode: z.string().trim().min(4).max(16),
    reconnectToken: z.string().min(10),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('reconnected'),
    roomCode: z.string(),
    seat: z.number().int().min(0),
    epoch: z.number().int().min(0),
    state: z.unknown(),
    players: z.array(RoomPlayerMetaSchema),
    reconnectToken: z.string(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('hello'),
    name: z.string().trim().min(1).max(24),
    avatar: z.string().trim().max(8).optional(),
    protocolVersion: z.number().int().positive().optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('welcome'),
    seat: z.number().int().min(0),
    players: z.array(RoomPlayerMetaSchema),
    state: z.unknown().optional(),
    roomCode: z.string().optional(),
    reconnectToken: z.string().optional(),
    epoch: z.number().int().min(0).optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('move'),
    col: z.number().int().min(0).optional(),
    boardIdx: z.number().int().min(0).max(8).optional(),
    cellIdx: z.number().int().min(0).max(8).optional(),
    cardIdx: z.number().int().min(0).optional(),
    payload: z.unknown().optional(),
    mv: z.number().int().min(0).optional(),
    seq: z.number().int().min(0).optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('ack'),
    seq: z.number().int().min(0),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('state'),
    state: z.unknown(),
    players: z.array(RoomPlayerMetaSchema).optional(),
    seq: z.number().int().min(0).optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('match_settled'),
    matchId: z.string().uuid(),
    winnerSeat: z.number().int().min(0).nullable(),
    xpAwarded: z.record(z.string(), z.number().int().nonnegative()),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('rematch'),
    seat: z.number().int().min(0).optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('ping'),
    ts: z.number(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('pong'),
    ts: z.number(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('chat'),
    message: ChatMessageSchema,
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('leave'),
    seat: z.number().int().min(0).optional(),
    reason: z.string().optional(),
    requestId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('error'),
    code: z.string().optional(),
    message: z.string(),
    requestId: z.string().min(1).optional(),
  }),
]);

export type RoomMessage = z.infer<typeof RoomMessageSchema>;
