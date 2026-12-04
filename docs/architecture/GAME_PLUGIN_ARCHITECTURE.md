# Universal Game Plugin Architecture

> **Goal**: Allow React DOM, Vanilla JS/DOM, Canvas 2D, Phaser, and Three.js games to plug into one unified React app shell with lazy loading, zero per-frame React rerenders, and guaranteed resource cleanup.

---

## 1. Architectural Principles
1. **React Owns the Shell, Games Own the Loop**: React renders navigation, modals, profile, and outer chrome. Imperative games (Canvas, Phaser, Three.js, legacy Vanilla) own their `requestAnimationFrame` / `setAnimationLoop` inside a ref-managed DOM node.
2. **Zero 60fps React Rerenders**: Game loops never call React `setState` or Zustand `set()` per frame. Discrete events (`score:changed`, `match:ended`, `achievement:unlocked`) cross via `ctx.events` or `ctx.progression.recordResult`.
3. **Strict `AbortController` + `destroy()` Contract**: Every game receives an `AbortSignal` (`ctx.signal`) that aborts on unmount, plus `lifecycle.destroy()` to tear down RAF, WebGL contexts, timers, and network sockets (essential for React 19 `StrictMode` double-mount).

---

## 2. Core Interface (`@arcade/game-sdk`)

```ts
export type GameRuntimeKind =
  | 'react'
  | 'vanilla-dom'
  | 'canvas-2d'
  | 'phaser'
  | 'three-vanilla'
  | 'three-r3f';

export interface GameManifest {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
  readonly accent: string;
  readonly category: 'strategy' | 'puzzle' | 'action';
  readonly tags: readonly string[];
  readonly modes: readonly string[];
  readonly description: string;
  readonly hasDaily: boolean;
  readonly offlineReady: boolean;
  readonly runtime: GameRuntimeKind;
  readonly load: () => Promise<GameModuleExport>;
}

export interface GameLifecycle {
  start(options?: { initialMode?: string | null; joinCode?: string | null }): void | Promise<void>;
  pause(): void;
  resume(): void;
  restart(options?: Record<string, unknown>): void | Promise<void>;
  destroy(): void | Promise<void>;
}

export interface GameContext {
  readonly gameId: string;
  readonly signal: AbortSignal;
  readonly audio: {
    unlock(): boolean;
    play(sfx: string): void;
    vibrate(pattern: number | number[]): boolean;
    isMuted(): boolean;
  };
  readonly fx: {
    celebrate(color?: string, targetEl?: HTMLElement | null): void;
    burstAt(x: number, y: number, color?: string, count?: number): void;
    showBanner(text: string, color?: string): void;
    hideBanner(): void;
  };
  readonly storage: {
    get<T>(key: string, fallback: T): T; // namespaced: `arcade:<gameId>:<key>`
    set<T>(key: string, value: T): void;
    remove(key: string): void;
  };
  readonly progression: {
    getStats(): unknown;
    getDailyHistory(): Record<string, unknown>;
    recordResult(payload: Record<string, unknown>): unknown;
  };
  readonly network: {
    isOnline(): boolean;
    getPeerClass(): unknown | null;
    createRoomTransport?(gameId: string): unknown;
  };
  readonly settings: {
    getThemeMode(): 'dark' | 'light';
    getThemeHue(): number;
    isReducedMotion(): boolean;
    getProfile(): { id: string; name: string; avatar: string };
  };
  readonly events: {
    emit(event: string, payload?: unknown): void;
    on(event: string, handler: (payload?: unknown) => void): () => void;
  };
  readonly ui: {
    toast(msg: string): void;
    shareText(text: string, okMsg?: string): Promise<void>;
    exitToHub(): void;
  };
}

export interface GamePlugin {
  readonly id: string;
  readonly runtime: GameRuntimeKind;
  mount(container: HTMLElement, ctx: GameContext): GameLifecycle | Promise<GameLifecycle>;
}
```

---

## 3. Engine Mounting Patterns

```mermaid
flowchart LR
    Route["/games/:gameId"] --> EB["GameErrorBoundary (key=gameId)"]
    EB --> Susp["React.Suspense"]
    Susp --> Host["<ArcadeGameHost />"]
    Host -->|"runtime: react"| RComp["React Game Component"]
    Host -->|"runtime: vanilla-dom / canvas-2d"| RefDiv["<div ref={stageRef} />"]
    Host -->|"runtime: phaser"| PhaserInst["new Phaser.Game({ parent })"]
    Host -->|"runtime: three-vanilla"| ThreeInst["THREE.WebGLRenderer.setAnimationLoop()"]
```

- **Legacy Vanilla Bridge (`adaptLegacyPlugin`)**: Wraps existing `mount(container, legacyCtx) -> { destroy() }` games (`word-hunt`, `ultimate-tic-tac-toe`, `reflex-rush`, `memory-match`) so they run inside `<ArcadeGameHost />` immediately in Stage 3 without rewriting a single line of their UI.
- **Phaser Games**: `Phaser.Game` mounts into `stageRef.current`, communicates discrete state changes via `ctx.events`, and calls `game.destroy(true)` in `destroy()`.
- **Three.js Games**: Vanilla Three.js mounts `renderer.domElement` into `stageRef.current`, uses `ResizeObserver` for responsive aspect ratio, and in `destroy()` calls `renderer.setAnimationLoop(null)`, traverses `scene` to `.dispose()` all geometries/materials/textures, and calls `renderer.dispose()`.
- **Error Handling**: `<GameErrorBoundary key={gameId}>` catches React render errors; imperative `requestAnimationFrame` loops wrap ticks in `try/catch` and report fatal errors (e.g., WebGL context loss) to the host boundary via `ctx.events.emit('fatal_error', err)`.
