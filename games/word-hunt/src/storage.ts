import { LEGACY_KEYS, readV2Store, writeV2Store, type StorageLike } from '@arcade/storage';

export type WordHuntDailyHistory = Record<string, unknown>;

export function readWordHuntDailyHistory(storage?: StorageLike): WordHuntDailyHistory {
  const v2 = readV2Store(storage);
  if (v2.legacyGames.wordHuntDaily && typeof v2.legacyGames.wordHuntDaily === 'object' && !Array.isArray(v2.legacyGames.wordHuntDaily)) {
    return v2.legacyGames.wordHuntDaily as WordHuntDailyHistory;
  }
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      const raw = target.getItem(LEGACY_KEYS.WORD_HUNT_DAILY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as WordHuntDailyHistory;
        }
      }
    } catch {
      // Safe fallback
    }
  }
  return {};
}

export function writeWordHuntDailyHistory(next: WordHuntDailyHistory, storage?: StorageLike): void {
  const safe = next && typeof next === 'object' && !Array.isArray(next) ? next : {};
  const v2 = readV2Store(storage);
  v2.legacyGames.wordHuntDaily = safe;
  writeV2Store(v2, storage);

  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (target) {
    try {
      target.setItem(LEGACY_KEYS.WORD_HUNT_DAILY, JSON.stringify(safe));
    } catch {
      // Ignore quota errors
    }
  }
}
