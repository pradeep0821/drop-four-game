import { LEGACY_KEYS } from '@arcade/storage';
import { mount as mountLegacyReflexRush } from '../../../js/games/reflex-rush/index.js';
import { readReflexState, writeReflexState } from './storage.js';

export * from './engine.js';
export * from './storage.js';

export interface ReflexRushHandle {
  destroy: () => void;
}

export function mount(container: HTMLElement, ctx: Record<string, unknown> = {}): ReflexRushHandle {
  // Hydrate legacy key from @arcade/storage v2 if missing so legacy UI sees migrated records
  const current = readReflexState();
  if (typeof localStorage !== 'undefined' && current.totalRuns > 0) {
    try {
      if (!localStorage.getItem(LEGACY_KEYS.REFLEX_RUSH_STATE)) {
        localStorage.setItem(LEGACY_KEYS.REFLEX_RUSH_STATE, JSON.stringify(current));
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

  const handle = mountLegacyReflexRush(container, wrappedCtx) as { destroy?: () => void } | undefined;

  function syncFromLegacyToV2(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(LEGACY_KEYS.REFLEX_RUSH_STATE);
      if (raw) {
        writeReflexState(JSON.parse(raw));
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
