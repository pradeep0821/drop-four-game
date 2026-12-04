export type GameRuntimeKind = 'native' | 'react' | 'canvas' | 'legacy';

export interface GameManifest {
  id: string;
  title: string;
  icon: string;
  accent: string;
  category: string;
  tags: readonly string[];
  modes: readonly string[];
  description: string;
  hasDaily: boolean;
  offlineReady: boolean;
  runtime: GameRuntimeKind;
  native?: boolean;
}

export interface GameLifecycle {
  destroy: () => void;
}

export interface GameResultPayload {
  gameId: string;
  mode?: string;
  result: 'win' | 'loss' | 'draw';
  xpBase?: number;
  score?: number;
  durationSec?: number;
  moves?: number;
  statsPatch?: Record<string, unknown>;
  dailyDateStr?: string | null;
  dailyPayload?: Record<string, unknown> | null;
  achievementHints?: string[];
}

export interface GameContext {
  gameId: string;
  mode?: string;
  theme?: 'dark' | 'light';
  muted?: boolean;
  profile?: {
    name: string;
    avatar: string;
  };
  onResult?: (payload: GameResultPayload) => void;
  onNavigateHome?: () => void;
  emitEvent?: (eventName: string, payload?: unknown) => void;
}

export interface GamePlugin {
  manifest: GameManifest;
  mount: (container: HTMLElement, ctx: GameContext) => GameLifecycle | Promise<GameLifecycle>;
}

export type LegacyMountFn = (
  container: HTMLElement,
  legacyCtx: Record<string, unknown>
) => Partial<GameLifecycle> | void | Promise<Partial<GameLifecycle> | void>;

const registry = new Map<string, GamePlugin>();

/**
 * Registers a game plugin by its manifest id.
 */
export function registerGame(plugin: GamePlugin): GamePlugin {
  if (!plugin?.manifest?.id) {
    throw new Error('Cannot register game plugin without manifest.id');
  }
  registry.set(plugin.manifest.id, plugin);
  return plugin;
}

/**
 * Returns all currently registered game plugins in registration order.
 */
export function getRegisteredGames(): readonly GamePlugin[] {
  return Array.from(registry.values());
}

/**
 * Safely adapts a legacy `mount(container, legacyCtx) -> { destroy() }` function
 * into a standard `GamePlugin`.
 */
export function adaptLegacyPlugin(
  manifest: GameManifest,
  legacyMount: LegacyMountFn
): GamePlugin {
  return {
    manifest: {
      ...manifest,
      runtime: manifest.runtime ?? 'legacy',
    },
    async mount(container: HTMLElement, ctx: GameContext): Promise<GameLifecycle> {
      const legacyCtx: Record<string, unknown> = {
        ...ctx,
        gameId: ctx.gameId || manifest.id,
        recordResult: ctx.onResult,
        navigateHome: ctx.onNavigateHome,
      };

      const handle = await legacyMount(container, legacyCtx);
      let destroyed = false;

      return {
        destroy() {
          if (destroyed) return;
          destroyed = true;
          try {
            if (handle && typeof handle.destroy === 'function') {
              handle.destroy();
            }
          } finally {
            if (container && typeof container.replaceChildren === 'function') {
              container.replaceChildren();
            }
          }
        },
      };
    },
  };
}
