import { LEGACY_KEYS, readV2Store, writeV2Store, type StorageLike } from '@arcade/storage';

export interface DropFourChatMessage {
  id: string;
  sender: string;
  text: string;
  ts: number;
}

export function readDropFourDailyHistory(storage?: StorageLike): Record<string, unknown> {
  const v2 = readV2Store(storage);
  if (v2.dailyHistory && Object.keys(v2.dailyHistory).length > 0) {
    return v2.dailyHistory;
  }
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      const raw = target.getItem(LEGACY_KEYS.DAILY_HISTORY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      }
    } catch {
      // Safe fallback
    }
  }
  return {};
}

export function recordDropFourDailyCompletion(
  dateStr: string,
  entry: Record<string, unknown>,
  storage?: StorageLike,
): Record<string, unknown> {
  const v2 = readV2Store(storage);
  v2.dailyHistory = { ...v2.dailyHistory, [dateStr]: entry };
  writeV2Store(v2, storage);

  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      target.setItem(LEGACY_KEYS.DAILY_HISTORY, JSON.stringify(v2.dailyHistory));
    } catch {
      // Ignore quota errors
    }
  }
  return v2.dailyHistory;
}

export function appendDropFourMatchHistory(
  match: Record<string, unknown>,
  storage?: StorageLike,
): unknown[] {
  const v2 = readV2Store(storage);
  const next = [match, ...(Array.isArray(v2.matchHistory) ? v2.matchHistory : [])].slice(0, 50);
  v2.matchHistory = next;
  writeV2Store(v2, storage);
  return next;
}

export function readDropFourChat(roomCode: string, storage?: StorageLike): DropFourChatMessage[] {
  const v2 = readV2Store(storage);
  const list = v2.chat?.[roomCode];
  return Array.isArray(list) ? (list as DropFourChatMessage[]) : [];
}

export function appendDropFourChat(
  roomCode: string,
  msg: DropFourChatMessage,
  storage?: StorageLike,
): DropFourChatMessage[] {
  const v2 = readV2Store(storage);
  const existing = Array.isArray(v2.chat?.[roomCode]) ? (v2.chat[roomCode] as DropFourChatMessage[]) : [];
  const next = [...existing, msg].slice(-50);
  v2.chat = { ...(v2.chat ?? {}), [roomCode]: next };
  writeV2Store(v2, storage);
  return next;
}
