// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { LEGACY_KEYS, deleteAllData } from '@arcade/storage';
import {
  TOTAL_ROUNDS,
  calculateStats,
  compareDuelPlayers,
  getDailyReflexConfig,
  isValidReactionMs,
  mount,
  readReflexState,
  writeReflexState,
} from './index';

describe('@arcade/reflex-rush migrated module', () => {
  beforeEach(() => {
    deleteAllData();
  });

  it('preserves deterministic engine rules and duel comparison', () => {
    expect(TOTAL_ROUNDS).toBe(5);
    expect(isValidReactionMs(180)).toBe(true);
    expect(isValidReactionMs(20)).toBe(false);

    const dailyA = getDailyReflexConfig('2026-12-05');
    const dailyB = getDailyReflexConfig('2026-12-05');
    expect(dailyA).toEqual(dailyB);

    const stats = calculateStats([210, 220, 200, 195, 225], 0);
    expect(stats.avgMs).toBe(210);
    expect(compareDuelPlayers({ avgMs: 210, falseStarts: 0 }, { avgMs: 250, falseStarts: 0 }).winner).toBe(1);
  });

  it('migrates and preserves existing legacy records, handles corrupted JSON, and never resets on repeated mounts', () => {
    localStorage.setItem(
      LEGACY_KEYS.REFLEX_RUSH_STATE,
      JSON.stringify({ bestSingleMs: 165, bestScore: 920, totalRuns: 7 }),
    );
    const loaded = readReflexState();
    expect(loaded.bestSingleMs).toBe(165);
    expect(loaded.totalRuns).toBe(7);

    // Repeated mount/unmount must not reset existing progress
    const host = document.createElement('div');
    document.body.appendChild(host);
    const h1 = mount(host, {});
    expect(host.children.length).toBeGreaterThan(0);
    h1.destroy();

    const h2 = mount(host, {});
    expect(readReflexState().totalRuns).toBe(7);
    h2.destroy();
    host.remove();

    // Corrupted JSON falls back safely
    deleteAllData();
    localStorage.setItem(LEGACY_KEYS.REFLEX_RUSH_STATE, '{bad-json');
    expect(readReflexState().totalRuns).toBe(0);

    // Direct write persists to v2 + legacy key
    writeReflexState({ ...readReflexState(), totalRuns: 3, bestScore: 500 });
    expect(readReflexState().bestScore).toBe(500);
  });
});
