import { beforeEach, describe, expect, it } from 'vitest';
import { newGame, playMove } from '../../../js/engine.js';
import { chooseAIMove } from '../../../js/ai.js';
import { resolveLegacyRedirect, routeConfig } from './App';
import { ARCADE_GAMES } from './lib/gamesRegistry';
import { computeLevel, useAppStore } from './stores/appStore';

describe('@arcade/web store', () => {
  beforeEach(() => {
    useAppStore.getState().resetProgress();
    useAppStore.getState().setThemeMode('system');
    useAppStore.getState().setThemeHue('violet');
    useAppStore.getState().setMuted(false);
    useAppStore.getState().clearToast();
  });

  it('computes levels and awards XP on game results', () => {
    expect(computeLevel(0)).toBe(1);
    expect(computeLevel(99)).toBe(1);
    expect(computeLevel(100)).toBe(2);

    const res = useAppStore.getState().recordGameResult({
      gameId: 'drop-four',
      won: true,
      xp: 120,
      dailyKey: 'drop-four:2026-12-04',
    });

    expect(res.leveledUp).toBe(true);
    const state = useAppStore.getState();
    expect(state.profile.xp).toBe(120);
    expect(state.profile.level).toBe(2);
    expect(state.profile.wins).toBe(1);
    expect(state.profile.gamesPlayed).toBe(1);
    expect(state.arcadeStats['drop-four']).toEqual({
      played: 1,
      wins: 1,
      bestScore: undefined,
    });
    expect(state.dailyCompletions['drop-four:2026-12-04']).toBe(true);
  });

  it('updates theme, mute, toast, and PWA update state', () => {
    const store = useAppStore.getState();
    store.setThemeMode('dark');
    store.setThemeHue('ocean');
    store.toggleMute();
    store.showToast('Hello Arcade');
    store.setPwaUpdate(true);

    const next = useAppStore.getState();
    expect(next.themeMode).toBe('dark');
    expect(next.themeHue).toBe('ocean');
    expect(next.muted).toBe(true);
    expect(next.toast?.message).toBe('Hello Arcade');
    expect(next.pwaUpdateAvailable).toBe(true);
  });
});

describe('@arcade/web routing & registry', () => {
  it('defines all required routes in routeConfig', () => {
    const root = routeConfig[0];
    const childPaths = (root.children ?? []).map((c) => (c.index ? '/' : c.path));
    expect(childPaths).toContain('/');
    expect(childPaths).toContain('drop-four');
    expect(childPaths).toContain('games/:gameId');
    expect(childPaths).toContain('daily');
    expect(childPaths).toContain('leaderboard');
    expect(childPaths).toContain('profile');
    expect(childPaths).toContain('settings');
  });

  it('resolves legacy hash and query invite redirects', () => {
    expect(resolveLegacyRedirect('', '#/drop-four')).toBe('/drop-four');
    expect(resolveLegacyRedirect('', '#/word-hunt')).toBe('/games/word-hunt');
    expect(resolveLegacyRedirect('?uttt=AB12', '')).toBe(
      '/games/ultimate-tic-tac-toe?uttt=AB12',
    );
    expect(resolveLegacyRedirect('?mem=XY99', '')).toBe('/games/memory-match?mem=XY99');
    expect(resolveLegacyRedirect('', '')).toBeNull();
  });

  it('registers all 5 arcade games', () => {
    expect(ARCADE_GAMES.map((g) => g.id)).toEqual([
      'drop-four',
      'word-hunt',
      'ultimate-tic-tac-toe',
      'reflex-rush',
      'memory-match',
    ]);
  });
});

describe('legacy Drop Four engine & AI compatibility', () => {
  it('creates a game, plays a move, and chooses a valid AI move', () => {
    const state = newGame(2) as { cols: number; rows: number; turn: number };
    expect(state.cols).toBe(7);
    expect(state.rows).toBe(6);

    const moved = playMove(state, 3);
    expect(moved).toBe(true);
    expect(state.turn).toBe(1);

    const aiCol = chooseAIMove(state, 'medium');
    expect(aiCol).not.toBeNull();
    expect(aiCol).toBeGreaterThanOrEqual(0);
    expect(aiCol).toBeLessThan(7);
  });
});
