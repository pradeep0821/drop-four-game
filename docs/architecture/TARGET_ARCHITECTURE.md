# Target Monorepo & System Architecture

> **Status**: Proposed Target Architecture (Research & Planning Phase — Awaiting Approval)

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["apps/web (React 19 + Vite 6 + Workbox PWA)"]
        Shell["App Shell & Router (React Router v7)"]
        Store["Zustand v5 Store (Profile, XP, Settings, Audio)"]
        Host["Universal Game Host (ErrorBoundary + Suspense + Ref)"]
        NetClient["Client Transport Adapter (WS + PeerJS Fallback)"]
        Engines["Lazy Game Modules (DOM / Canvas / Phaser / Three.js)"]
        Shell --> Store
        Shell --> Host
        Host --> Engines
        Engines --> NetClient
    end

    subgraph Packages["Shared Monorepo Packages"]
        SDK["@arcade/game-sdk"]
        Proto["@arcade/protocol (Zod v4)"]
        Prog["@arcade/progression"]
        UI["@arcade/ui"]
        DBPkg["@arcade/db (Drizzle ORM)"]
    end

    subgraph Server["apps/server (Node.js 24 + Fastify 5 Modular Monolith)"]
        API["REST API (/api/v1/*)"]
        WS["Realtime Gateway (ws / Socket.IO)"]
        Auth["Auth & Guest Migration"]
        Rooms["Authoritative Room & Match Engine"]
        API --> Auth
        WS --> Rooms
    end

    PG[("PostgreSQL 17 + PgBouncer")]

    Client -->|"HTTPS REST"| API
    NetClient <-->|"WSS (Authoritative)"| WS
    NetClient <-.->|"WebRTC (Transitional PeerJS)"| NetClient
    Server --> PG
    Server --> Games["games/*/engine (Shared Pure Logic)"]
    Client --> Packages
    Server --> Packages
```

---

## 2. Monorepo Folder Structure (`pnpm` Workspaces + Turborepo)

```text
drop-four-game/
├── pnpm-workspace.yaml              # packages: ['apps/*', 'packages/*', 'games/*'] + catalog:
├── turbo.json                       # build, typecheck, lint, test, test:e2e pipelines
├── tsconfig.base.json               # Shared TS config (allowJs: true for gradual migration)
├── package.json                     # Root scripts & devDependencies
│
├── apps/
│   ├── web/                         # React 19 + Vite 6 SPA + vite-plugin-pwa (Vercel)
│   │   ├── src/
│   │   │   ├── app/                 # Router, AppShellLayout, ErrorBoundaries
│   │   │   ├── features/            # Hub, Profile, Leaderboard, Daily, Settings, Lobby
│   │   │   ├── hooks/               # usePwaInstall, useOnlineStatus, useAudio
│   │   │   ├── stores/              # Zustand v5 stores (discrete UI state only)
│   │   │   └── services/            # API client, storage bridge, transport adapter
│   │   ├── public/                  # manifest.json, icons/
│   │   └── vite.config.ts
│   │
│   └── server/                      # Node.js 24 ESM + Fastify 5 Modular Monolith (Fly.io/Railway)
│       ├── src/
│       │   ├── modules/             # auth, profile, progression, daily, leaderboard, rooms
│       │   ├── ws/                  # WebSocket room gateway & rate limiter
│       │   ├── plugins/             # helmet, cors, rate-limit, zod, pino
│       │   └── config/              # Zod-validated env config
│       └── Dockerfile
│
├── packages/
│   ├── game-sdk/                    # Universal GamePlugin, GameLifecycle, GameContext contracts
│   ├── protocol/                    # Zod v4 schemas for REST payloads & WS frames
│   ├── progression/                 # Shared XP, level curves, achievements, UTC date helpers
│   ├── networking/                  # Shared WS client + transitional PeerJS transport wrapper
│   ├── storage/                     # Unified localStorage v2 adapter + legacy key migrator
│   ├── ui/                          # Shared React primitives, modals, audio/fx wrappers
│   └── db/                          # Drizzle ORM schema, pg Pool, SQL migrations, seeders
│
├── games/
│   ├── drop-four/                   # engine (pure), ai, daily, ui (React/DOM)
│   ├── word-hunt/                   # engine (pure), ui
│   ├── ultimate-tic-tac-toe/        # engine (pure), ai, ui
│   ├── reflex-rush/                 # engine (pure), daily, ui
│   ├── memory-match/                # engine (pure), daily, ui
│   └── _template/                   # Starter templates (Canvas, Phaser, Three.js, React)
│
└── docs/
    ├── architecture/
    └── migration/
```

---

## 3. Enforced Dependency Boundaries (DAG)
To prevent circular dependencies and keep game engines runnable on **both** the browser and the Node.js authoritative server:
1. **`games/*/engine`**: Pure ES/TS modules. Zero DOM (`window`, `document`), zero React, zero Node-only APIs. May import only `@arcade/protocol` or `@arcade/game-sdk` types.
2. **`games/*/ui`**: May import `@arcade/game-sdk`, `@arcade/ui`, `phaser`, or `three`, plus its own `engine`. Never imports `apps/server` or `@arcade/db`.
3. **`packages/protocol` & `packages/progression`**: Isomorphic (browser + Node).
4. **`apps/server`**: Imports `games/*/engine` (for server-authoritative move validation), `@arcade/protocol`, `@arcade/progression`, and `@arcade/db`.
5. **`apps/web`**: Imports `games/*`, `@arcade/game-sdk`, `@arcade/protocol`, `@arcade/progression`, `@arcade/networking`, `@arcade/storage`, `@arcade/ui`. **Never** imports `@arcade/db` or `apps/server`.

---

## 4. PWA & Offline Architecture
- **Build Integration**: `vite-plugin-pwa` (Workbox v7) with `strategies: 'generateSW'` and `registerType: 'prompt'` (replaces manual `sw.js` `CORE_ASSETS` list and prevents the current `controllerchange` mid-match forced reload).
- **Offline App Shell & Lazy Games**: `workbox.globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}']` precaches both the React shell and lazy game chunks so local/AI/Daily play works 100% offline.
- **API Route Exclusion**: `workbox.navigateFallback: '/index.html'` with `navigateFallbackDenylist: [/^\/api\//]` ensures API/WebSocket paths are never hijacked by the SPA fallback.
- **Honest Offline States**: Online rooms, leaderboards, and cloud sync disable cleanly with clear offline messaging; local XP/daily completions queue locally and sync upon reconnection.
