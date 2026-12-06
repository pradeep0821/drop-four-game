import { createRoomTransport, type RoomTransportOptions } from '@arcade/networking';
import { LEGACY_KEYS, readV2Store, writeV2Store } from '@arcade/storage';
import { mount as mountLegacyUttt } from '../../../js/games/ultimate-tic-tac-toe/index.js';

export * from './engine.js';

export interface UltimateTttHandle {
  destroy: () => void;
}

export function createUltimateTttTransport(options: Omit<RoomTransportOptions, 'prefix'> = {}) {
  return createRoomTransport({ prefix: 'df-uttt-', ...options });
}

export function mount(container: HTMLElement, ctx: Record<string, unknown> = {}): UltimateTttHandle {
  const v2 = readV2Store();
  if (typeof localStorage !== 'undefined' && Object.keys(v2.chat).length > 0) {
    try {
      if (!localStorage.getItem(LEGACY_KEYS.GAME_CHAT)) {
        localStorage.setItem(LEGACY_KEYS.GAME_CHAT, JSON.stringify(v2.chat));
      }
    } catch {
      // Ignore storage errors
    }
  }

  function syncChatToV2(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(LEGACY_KEYS.GAME_CHAT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const next = readV2Store();
          next.chat = parsed;
          writeV2Store(next);
        }
      }
    } catch {
      // Ignore parse errors
    }
  }

  const origRecord = ctx.recordArcadeResult as ((payload: Record<string, unknown>) => unknown) | undefined;
  const wrappedCtx: Record<string, unknown> = {
    ...ctx,
    createRoomTransport: ctx.createRoomTransport ?? createRoomTransport,
    recordArcadeResult: (payload: Record<string, unknown>) => {
      syncChatToV2();
      return origRecord?.(payload);
    },
  };

  const handle = mountLegacyUttt(container, wrappedCtx) as { destroy?: () => void } | undefined;

  return {
    destroy: () => {
      syncChatToV2();
      handle?.destroy?.();
    },
  };
}
