import { describe, it, expect } from 'vitest';
import {
  LEGACY_KEYS,
  STORAGE_V2_KEY,
  addFriendToV2,
  deleteAllData,
  exportAllData,
  getLocalLeaderboardFromV2,
  migrateLegacyStorageToV2,
  readV2Store,
  removeFriendFromV2,
  writeV2Store,
  type StorageLike,
} from './index';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

describe('@arcade/storage v2 migration, GDPR, and bug fixes', () => {
  it('migrates all documented legacy keys losslessly and keeps legacy keys read-only', () => {
    const storage = createMemoryStorage({
      [LEGACY_KEYS.PROFILE]: JSON.stringify({ id: 'p1', name: 'Nilesh', avatar: '🦊' }),
      [LEGACY_KEYS.PROGRESSION]: JSON.stringify({ xp: 340, level: 4 }),
      [LEGACY_KEYS.STATS]: JSON.stringify({ wins: 9, played: 14 }),
      [LEGACY_KEYS.WORD_HUNT_DAILY]: JSON.stringify({ '2026-12-01': true }),
      [LEGACY_KEYS.MEMORY_MATCH_BEST]: JSON.stringify({ '4x4': 12 }),
      [LEGACY_KEYS.MEMORY_MATCH_MUTED]: 'true',
      [LEGACY_KEYS.REFLEX_RUSH_STATE]: JSON.stringify({ bestMs: 182 }),
      [LEGACY_KEYS.THEME_MODE]: 'light',
      [LEGACY_KEYS.GAME_CHAT]: JSON.stringify({ room1: [{ text: 'gg' }] }),
      dropfour_v1_custom_flag: JSON.stringify({ beta: true }),
    });

    const v2 = migrateLegacyStorageToV2(storage);
    expect(v2.version).toBe(2);
    expect(v2.migrationState).toBe('complete');
    expect(v2.profile.name).toBe('Nilesh');
    expect(v2.progression.xp).toBe(340);
    expect(v2.settings.theme).toBe('light');
    expect(v2.legacyGames.wordHuntDaily).toEqual({ '2026-12-01': true });
    expect(v2.legacyGames.memoryMatchBest).toEqual({ '4x4': 12 });
    expect(v2.legacyGames.memoryMatchMuted).toBe(true);
    expect(v2.legacyGames.reflexRushState).toEqual({ bestMs: 182 });
    expect(v2.chat).toEqual({ room1: [{ text: 'gg' }] });
    expect(v2.extraLegacy.dropfour_v1_custom_flag).toEqual({ beta: true });

    // Legacy keys must remain intact during transition
    expect(storage.getItem(LEGACY_KEYS.PROFILE)).toBeTruthy();
    expect(storage.getItem(LEGACY_KEYS.REFLEX_RUSH_STATE)).toBeTruthy();
  });

  it('is idempotent on repeated calls and resumes interrupted migrations safely', () => {
    const storage = createMemoryStorage({
      [LEGACY_KEYS.PROFILE]: JSON.stringify({ name: 'Guest42' }),
      [LEGACY_KEYS.WORD_HUNT_DAILY]: JSON.stringify({ '2026-12-02': true }),
      [STORAGE_V2_KEY]: JSON.stringify({
        version: 2,
        migrationState: 'in_progress',
        migratedAt: '2026-12-05T00:00:00.000Z',
        updatedAt: '2026-12-05T00:00:00.000Z',
        profile: { name: 'Guest42', avatar: '🎮' },
      }),
    });

    const resumed = migrateLegacyStorageToV2(storage);
    expect(resumed.migrationState).toBe('complete');
    expect(resumed.legacyGames.wordHuntDaily).toEqual({ '2026-12-02': true });

    // Modify v2 after completion and verify repeated migration never overwrites v2
    resumed.progression.xp = 999;
    writeV2Store(resumed, storage);
    const second = migrateLegacyStorageToV2(storage);
    expect(second.progression.xp).toBe(999);
  });

  it('handles malformed or partially written JSON without crashing', () => {
    const storage = createMemoryStorage({
      [STORAGE_V2_KEY]: '{broken-json',
      [LEGACY_KEYS.PROFILE]: '{not-valid',
      [LEGACY_KEYS.PROGRESSION]: JSON.stringify({ xp: 50, level: 1 }),
      [LEGACY_KEYS.REFLEX_RUSH_STATE]: 'undefined',
    });

    const v2 = readV2Store(storage);
    expect(v2.version).toBe(2);
    expect(v2.migrationState).toBe('complete');
    expect(v2.progression.xp).toBe(50);
    expect(v2.legacyGames.reflexRushState).toBeNull();
  });

  it('exports all v2 data and deletes v2 + all legacy keys on GDPR delete', () => {
    const storage = createMemoryStorage({
      [LEGACY_KEYS.PROFILE]: JSON.stringify({ name: 'Ada' }),
      [LEGACY_KEYS.REFLEX_RUSH_STATE]: JSON.stringify({ bestMs: 210 }),
      dropfour_v1_extra: '123',
    });

    const exported = JSON.parse(exportAllData(storage));
    expect(exported.version).toBe(2);
    expect(exported.store.profile.name).toBe('Ada');
    expect(exported.store.legacyGames.reflexRushState).toEqual({ bestMs: 210 });

    deleteAllData(storage);
    expect(storage.dump()).toEqual({});
  });

  it('fixes addFriend without id and sets both isSelf and isMe on leaderboard entries', () => {
    const storage = createMemoryStorage({
      [LEGACY_KEYS.PROFILE]: JSON.stringify({ id: 'self-1', name: 'PlayerOne', avatar: '🎮' }),
      [LEGACY_KEYS.PROGRESSION]: JSON.stringify({ xp: 200, level: 3 }),
    });

    const friends = addFriendToV2({ name: 'Alex', avatar: '🚀', xp: 350, wins: 5 }, storage);
    expect(friends).toHaveLength(1);
    expect(friends[0].id).toBe('friend_alex');

    const lb = getLocalLeaderboardFromV2(storage);
    const selfRow = lb.find((r) => r.id === 'self-1');
    const friendRow = lb.find((r) => r.id === 'friend_alex');
    expect(selfRow?.isSelf).toBe(true);
    expect(selfRow?.isMe).toBe(true);
    expect(friendRow?.isSelf).toBe(false);
    expect(friendRow?.isMe).toBe(false);

    const remaining = removeFriendFromV2('friend_alex', storage);
    expect(remaining).toHaveLength(0);
  });
});
