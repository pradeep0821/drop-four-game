# Incremental Migration Roadmap (Stages 0–8)

> **Strategy**: Strangler-fig incremental migration. Never do a big-bang rewrite. Keep all existing games playable and all tests passing at every stage.

---

## Stage 0 — Repository Baseline (Complete)
- **Baseline**: `origin/main` (`85cca0f`), branch `development/react-node-migration`.
- **Deliverables**: 9 architecture/migration docs (`docs/architecture/*`, `docs/migration/*`), baseline test run (`12/12` passing).

## Stage 1 — Monorepo & Build Foundation
- **Dependencies**: Stage 0 approval.
- **Deliverables**: `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json` (`allowJs: true`), `apps/web` (Vite 6 + React 19 + Vitest + Playwright), `packages/game-sdk`, `packages/protocol`, `packages/progression`. Bundle `peerjs` via npm (remove jsDelivr CDN script from `index.html`).
- **Acceptance Criteria**: `pnpm turbo run build test` passes; existing `tests/*.test.mjs` ported/passing in Vitest.
- **Risks**: ESM/CJS interop with `peerjs`; **Rollback**: Revert branch before touching production deploy.

## Stage 2 — React Application Shell & PWA Transition
- **Dependencies**: Stage 1.
- **Deliverables**: `AppShellLayout` (TopBar, NavDrawer, BottomNav, Toast, GlobalFX), React Router v7 routes, Zustand v5 store, `GameErrorBoundary`, `vite-plugin-pwa` (Workbox v7, `registerType: 'prompt'`).
- **Acceptance Criteria**: All shell routes render, dark/light theme & reduced motion work, PWA installs & boots offline without mid-match forced reloads.
- **Risks**: Zombie `buildrivo-games-v8` Service Worker serving stale `index.html`; **Rollback**: Deploy self-updating SW with `registerType: 'prompt'` + Vercel instant rollback.

## Stage 3 — Legacy Game Compatibility Bridge
- **Dependencies**: Stage 2.
- **Deliverables**: `<ArcadeGameHost />` + `adaptLegacyPlugin` wrapping existing `mount(container, ctx) -> { destroy() }` modules (`word-hunt`, `ultimate-tic-tac-toe`, `reflex-rush`, `memory-match`).
- **Acceptance Criteria**: All 4 arcade games launch, play, and unmount cleanly inside React with zero leaked listeners or orphan `<style>` tags.
- **Rollback**: Feature-flag route fallback to static legacy shell if any game regresses.

## Stage 4 — Shared Services & Storage Consolidation
- **Dependencies**: Stage 3.
- **Deliverables**: Unified `@arcade/storage` (`v2` schema) migrating all fragmented `localStorage` keys (`dropfour_v1_*`, `wh-daily-history-v1`, `mm_*`, `reflex_rush_v1_state`, `bg_theme_mode_v1`, `dropfour_game_chat_v1`), `@arcade/networking` (`createRoomTransport` unifying `df4`, `df-uttt`, `df-mem`), and shared audio/FX wrappers.
- **Acceptance Criteria**: 100% of legacy guest data migrates losslessly; GDPR export/delete covers all games; `addFriend` & `isMe`/`isSelf` bugs fixed.
- **Rollback**: Preserve read-only fallback to v1 `localStorage` keys until v2 migration is verified.

## Stage 5 — Prioritized Game Migration
- **Order (Lowest Risk → Highest)**:
  1. **Reflex Rush** (self-contained DOM, no PeerJS).
  2. **Word Hunt** (clean `AbortController` + DOM grid).
  3. **Memory Match Duel** & **Ultimate Tic Tac Toe** (adopt shared `@arcade/networking` + `@arcade/storage`).
  4. **Drop Four** (extract from `app.js` into `games/drop-four/` using React UI + shared `engine.js` / `ai.js` / `daily.js`).
  5. *(Future New Games)*: Build **Drift Dash** (`games/drift-dash`) and **Pocket Brawlers** (`games/pocket-brawlers`) cleanly from scratch on top of the `@arcade/game-sdk` universal plugin architecture.
- **Acceptance Criteria**: Each game passes unit + Playwright E2E tests before removing its legacy code.

## Stage 6 — Node.js Backend & PostgreSQL 17 (`apps/server`)
- **Dependencies**: Stage 4 + explicit Stage 6 approval.
- **Deliverables**: Fastify 5 modular monolith, Drizzle ORM + `pg` + PgBouncer, PostgreSQL 17 schema & migrations, **frictionless guest-first sessions (no mandatory signup)**, authoritative WebSocket rooms importing `games/*/engine`, rate-limited server chat, ELO leaderboards. (`apps/web` + `apps/server` deployed on Hostinger Business Web Hosting Node.js apps, connecting to managed PostgreSQL 17 over SSL and verifying `ws` stability under Passenger/LiteSpeed.)
- **Acceptance Criteria**: API integration tests + 2-browser Playwright WS multiplayer tests pass; `VITE_USE_WS_MULTIPLAYER` feature flag enables clean rollback to PeerJS rooms.

## Stage 7 — Three.js & Phaser Reference Modules
- **Dependencies**: Stage 3 (`@arcade/game-sdk`).
- **Deliverables**: `games/_template` starter kits for **Phaser 3/4** and **Vanilla Three.js (`r187`)** with strict `.dispose()` / `ResizeObserver` / `ErrorBoundary` verification.
- **Acceptance Criteria**: Template 3D/Phaser games lazy-load in separate chunks and pass memory-leak mount/unmount stress tests.

## Stage 8 — Production Cutover & Legacy Cleanup
- **Dependencies**: Stages 5–7.
- **Deliverables**: Full Playwright E2E + PWA offline validation, Lighthouse performance benchmark, Sentry + OpenTelemetry monitoring, legacy `app.js` removal.
- **Acceptance Criteria**: Zero P0/P1 regressions, 24h+ clean telemetry on canary before removing legacy fallback.
