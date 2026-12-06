// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { LEGACY_KEYS, deleteAllData } from '@arcade/storage';
import {
  checkSelection,
  generatePuzzle,
  getDailyWordHunt,
  mount,
  readWordHuntDailyHistory,
  writeWordHuntDailyHistory,
} from './index';

describe('@arcade/word-hunt migrated module', () => {
  beforeEach(() => {
    deleteAllData();
  });

  it('preserves deterministic puzzle generation, daily seeding, and word selection', () => {
    const p1 = generatePuzzle({ seed: 'stage5-wh', difficulty: 'medium', theme: 'Space' });
    const p2 = generatePuzzle({ seed: 'stage5-wh', difficulty: 'medium', theme: 'Space' });
    expect(p1.grid).toEqual(p2.grid);
    expect(p1.words.length).toBeGreaterThan(0);

    const firstPlacement = p1.words[0];
    const result = checkSelection(p1, firstPlacement.cells, []);
    expect(result.valid).toBe(true);

    const dailyA = getDailyWordHunt('2026-12-05');
    const dailyB = getDailyWordHunt('2026-12-05');
    expect(dailyA.grid).toEqual(dailyB.grid);
  });

  it('migrates wh-daily-history-v1 to v2, handles corrupted JSON, and survives mount/unmount', () => {
    localStorage.setItem(LEGACY_KEYS.WORD_HUNT_DAILY, JSON.stringify({ '2026-12-04': { timeSec: 42 } }));
    expect(readWordHuntDailyHistory()['2026-12-04']).toEqual({ timeSec: 42 });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const h = mount(host, {});
    expect(host.children.length).toBeGreaterThan(0);
    h.destroy();
    host.remove();
    expect(readWordHuntDailyHistory()['2026-12-04']).toEqual({ timeSec: 42 });

    deleteAllData();
    localStorage.setItem(LEGACY_KEYS.WORD_HUNT_DAILY, '{corrupt');
    expect(readWordHuntDailyHistory()).toEqual({});

    writeWordHuntDailyHistory({ '2026-12-05': { timeSec: 30 } });
    expect(readWordHuntDailyHistory()['2026-12-05']).toEqual({ timeSec: 30 });
  });
});
