import { createRoomTransport, type RoomTransportOptions } from '@arcade/networking';
import { LEGACY_KEYS } from '@arcade/storage';
import { mount as mountLegacyMemoryMatch } from '../../../js/games/memory-match/index.js';
import { readMemoryMatchStorage, writeMemoryMatchStorage } from './storage.js';

export * from './engine.js';
export * from './storage.js';

export interface MemoryMatchHandle {
  destroy: () => void;
}

export function createMemoryMatchTransport(options: Omit<RoomTransportOptions, 'prefix'> = {}) {
  return createRoomTransport({ prefix: 'df-mem-', ...options });
}

export function mount(container: HTMLElement, ctx: Record<string, unknown> = {}): MemoryMatchHandle {
  const snapshot = readMemoryMatchStorage();
  if (typeof localStorage !== 'undefined') {
    try {
      if (Object.keys(snapshot.bestRecords).length > 0 && !localStorage.getItem(LEGACY_KEYS.MEMORY_MATCH_BEST)) {
        localStorage.setItem(LEGACY_KEYS.MEMORY_MATCH_BEST, JSON.stringify(snapshot.bestRecords));
      }
      if (Object.keys(snapshot.daily).length > 0 && !localStorage.getItem(LEGACY_KEYS.MEMORY_MATCH_DAILY)) {
        localStorage.setItem(LEGACY_KEYS.MEMORY_MATCH_DAILY, JSON.stringify(snapshot.daily));
      }
      if (snapshot.muted && !localStorage.getItem(LEGACY_KEYS.MEMORY_MATCH_MUTED)) {
        localStorage.setItem(LEGACY_KEYS.MEMORY_MATCH_MUTED, 'true');
      }
    } catch {
      // Ignore storage errors
    }
  }

  function syncFromLegacyToV2(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const bestRaw = localStorage.getItem(LEGACY_KEYS.MEMORY_MATCH_BEST);
      const dailyRaw = localStorage.getItem(LEGACY_KEYS.MEMORY_MATCH_DAILY);
      const mutedRaw = localStorage.getItem(LEGACY_KEYS.MEMORY_MATCH_MUTED);
      writeMemoryMatchStorage({
        bestRecords: bestRaw ? JSON.parse(bestRaw) : snapshot.bestRecords,
        daily: dailyRaw ? JSON.parse(dailyRaw) : snapshot.daily,
        muted: mutedRaw === 'true' || mutedRaw === '1',
      });
    } catch {
      // Ignore parse errors
    }
  }

  const origRecord = ctx.recordArcadeResult as ((payload: Record<string, unknown>) => unknown) | undefined;
  const wrappedCtx: Record<string, unknown> = {
    ...ctx,
    createRoomTransport: ctx.createRoomTransport ?? createRoomTransport,
    recordArcadeResult: (payload: Record<string, unknown>) => {
      syncFromLegacyToV2();
      return origRecord?.(payload);
    },
  };

  const handle = mountLegacyMemoryMatch(container, wrappedCtx) as { destroy?: () => void } | undefined;

  return {
    destroy: () => {
      syncFromLegacyToV2();
      handle?.destroy?.();
    },
  };
}
