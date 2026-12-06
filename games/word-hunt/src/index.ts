import { LEGACY_KEYS } from '@arcade/storage';
import { mount as mountLegacyWordHunt } from '../../../js/games/word-hunt/index.js';
import { readWordHuntDailyHistory, writeWordHuntDailyHistory } from './storage.js';

export * from './engine.js';
export * from './storage.js';

export interface WordHuntHandle {
  destroy: () => void;
}

export function mount(container: HTMLElement, ctx: Record<string, unknown> = {}): WordHuntHandle {
  const current = readWordHuntDailyHistory();
  if (typeof localStorage !== 'undefined' && Object.keys(current).length > 0) {
    try {
      if (!localStorage.getItem(LEGACY_KEYS.WORD_HUNT_DAILY)) {
        localStorage.setItem(LEGACY_KEYS.WORD_HUNT_DAILY, JSON.stringify(current));
      }
    } catch {
      // Ignore storage errors
    }
  }

  const origRecord = ctx.recordArcadeResult as ((payload: Record<string, unknown>) => unknown) | undefined;
  const wrappedCtx: Record<string, unknown> = {
    ...ctx,
    recordArcadeResult: (payload: Record<string, unknown>) => {
      syncFromLegacyToV2();
      return origRecord?.(payload);
    },
  };

  const handle = mountLegacyWordHunt(container, wrappedCtx) as { destroy?: () => void } | undefined;

  function syncFromLegacyToV2(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(LEGACY_KEYS.WORD_HUNT_DAILY);
      if (raw) {
        writeWordHuntDailyHistory(JSON.parse(raw));
      }
    } catch {
      // Ignore parse errors
    }
  }

  return {
    destroy: () => {
      syncFromLegacyToV2();
      handle?.destroy?.();
    },
  };
}
