import { LEGACY_KEYS, readV2Store, writeV2Store, type StorageLike } from '@arcade/storage';

export interface MemoryMatchStorageSnapshot {
  bestRecords: Record<string, unknown>;
  daily: Record<string, unknown>;
  muted: boolean;
}

function safeObj(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

export function readMemoryMatchStorage(storage?: StorageLike): MemoryMatchStorageSnapshot {
  const v2 = readV2Store(storage);
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);

  let bestRecords = safeObj(v2.legacyGames.memoryMatchBest);
  let daily = safeObj(v2.legacyGames.memoryMatchDaily);
  let muted = typeof v2.legacyGames.memoryMatchMuted === 'boolean' ? v2.legacyGames.memoryMatchMuted : false;

  if (target) {
    if (Object.keys(bestRecords).length === 0) {
      try {
        const raw = target.getItem(LEGACY_KEYS.MEMORY_MATCH_BEST);
        if (raw) bestRecords = safeObj(JSON.parse(raw));
      } catch {
        // Ignore corrupt JSON
      }
    }
    if (Object.keys(daily).length === 0) {
      try {
        const raw = target.getItem(LEGACY_KEYS.MEMORY_MATCH_DAILY);
        if (raw) daily = safeObj(JSON.parse(raw));
      } catch {
        // Ignore corrupt JSON
      }
    }
    if (v2.legacyGames.memoryMatchMuted === null) {
      const rawMuted = target.getItem(LEGACY_KEYS.MEMORY_MATCH_MUTED);
      if (rawMuted === 'true' || rawMuted === '1') muted = true;
    }
  }

  return { bestRecords, daily, muted };
}

export function writeMemoryMatchStorage(next: MemoryMatchStorageSnapshot, storage?: StorageLike): void {
  const v2 = readV2Store(storage);
  v2.legacyGames.memoryMatchBest = safeObj(next.bestRecords);
  v2.legacyGames.memoryMatchDaily = safeObj(next.daily);
  v2.legacyGames.memoryMatchMuted = Boolean(next.muted);
  writeV2Store(v2, storage);

  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      target.setItem(LEGACY_KEYS.MEMORY_MATCH_BEST, JSON.stringify(v2.legacyGames.memoryMatchBest));
      target.setItem(LEGACY_KEYS.MEMORY_MATCH_DAILY, JSON.stringify(v2.legacyGames.memoryMatchDaily));
      target.setItem(LEGACY_KEYS.MEMORY_MATCH_MUTED, String(Boolean(next.muted)));
    } catch {
      // Ignore quota errors
    }
  }
}
