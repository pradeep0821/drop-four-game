# Incremental Migration Roadmap (Stages 0–8)

> **Strategy**: Strangler-fig incremental migration. Never do a big-bang rewrite. Keep all existing games playable and all tests passing at every stage.

---

## Stage 0 — Repository Baseline (Complete)
- **Baseline**: `origin/main` (`85cca0f`), branch `development/react-node-migration`.
- **Deliverables**: 9 architecture/migration docs (`docs/architecture/*`, `docs/migration/*`), baseline test run (`12/12` passing).

## Stage 1 — Monorepo & Build Foundation *(Verified Complete — with Documented Notes)*
- **Dependencies**: Stage 0 approval.
- **Deliverables**: `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json` (`allowJs: true`), `apps/web` (Vite 8 + React 19 + Vitest; Playwright added in Stage 2), `packages/game-sdk`, `packages/protocol`, `packages/progression`. Bundle `peerjs` via npm (`apps/web/package.json`); legacy root `index.html` retains CDN PeerJS while serving as fallback.
- **Package Manager Decision**: Repository uses `npm@11.19.1` (`package-lock.json`) rather than `pnpm`. Keep `npm` as the single active package manager unless a separate migration decision is approved; do not mix package managers.
- **Acceptance Criteria**: `npm run build` (8/8 packages), `npm run typecheck` (8/8 packages), and `npm run test` (23/23 tests: 12 legacy Node + 5 server Vitest + 6 web Vitest) pass.
- **Risks**: ESM/CJS interop with `peerjs`; **Rollback**: Revert branch before touching production deploy.

## Stage 2 — React Application Shell & PWA Transition *(Verified Complete)*
- **Dependencies**: Stage 1.
- **Deliverables**: `AppShell` (`TopBar`, `NavDrawer`, `BottomNav`, `Toast`, `GlobalFX`, SVG navigation icons, Tactile Kineticism shell tokens), React Router `8.5.3` routes + legacy hash/query redirects, Zustand `5.1.0` store (`themeMode`, `themeHue`, `reducedMotion`), `GameErrorBoundary`, `vite-plugin-pwa` `2.0.0` (`registerType: 'prompt'` + mid-match update prompt deferral), SEO/OpenGraph/Twitter metadata, `privacy.html`/`terms.html`/`404.html` parity, and `.htaccess` `no-cache` headers for `index.html`, `sw.js`, `registerSW.js`, and `manifest.webmanifest`.
- **Verification Evidence**: `npm run build` (8/8 packages), `npm run typecheck` (8/8 packages), `@arcade/web` Vitest (`AppShell.test.tsx`), and Chromium Playwright E2E (`e2e/shell-pwa.spec.ts` — routes, dark/light theme, reduced motion, legal pages, SW offline boot) all pass with 0 page errors.
- **Risks**: Zombie `buildrivo-games-v8` Service Worker serving stale `index.html`; **Rollback**: Self-updating SW with `registerType: 'prompt'` + legacy root `index.html` fallback.

## Stage 3 — Legacy Game Compatibility Bridge *(Verified Complete)*
- **Dependencies**: Stage 2.
- **Deliverables**: `<ArcadeGameHost />` + `adaptLegacyPlugin` (`apps/web/src/lib/adaptLegacyPlugin.ts`) wrapping `mount(container, ctx) -> { destroy() }` modules (`word-hunt`, `ultimate-tic-tac-toe`, `reflex-rush`, `memory-match`) with `AbortController`, `MutationObserver`-backed `<style>` cleanup, `GlobalFX` wiring, and feature-flagged fallback (`VITE_ENABLE_LEGACY_BRIDGE` / `?legacyFallback=1`).
- **Verification Evidence**: `@arcade/web` Vitest (`ArcadeGameHost.test.tsx` — 5 tests covering launch/unmount/relaunch & fallback for all 4 games with 0 orphan `<style>` tags) and Chromium Playwright E2E (`e2e/legacy-bridge.spec.ts` — all 4 games launch, unmount to `/` with 0 orphan `<style>` tags, and relaunch with 0 page errors).
- **Rollback**: Feature-flag route fallback (`?legacyFallback=1` or `VITE_ENABLE_LEGACY_BRIDGE=false`) to static legacy shell if any game regresses.

## Stage 4 — Shared Services & Storage Consolidation *(Verified Complete)*
- **Dependencies**: Stage 3.
- **Deliverables**: Unified `@arcade/storage` (`v2` schema with `migrationState` resumability, read-only legacy preservation, dynamic `dropfour_v1_*` capture, GDPR `exportAllData` / `deleteAllData`, and `addFriendToV2` / `getLocalLeaderboardFromV2` with `isSelf` + `isMe` parity) migrating all fragmented `localStorage` keys (`dropfour_v1_*`, `wh-daily-history-v1`, `mm_*`, `reflex_rush_v1_state`, `bg_theme_mode_v1`, `dropfour_game_chat_v1`); `@arcade/networking` (`createRoomTransport` unifying `df4-`, `df-uttt-`, `df-mem-`); shared `createArcadeAudioBridge` + `GlobalFX` wired in `ArcadeGameHost`; and `js/storage.js` fixes for `addFriend` & `isSelf`/`isMe`.
- **Verification Evidence**: `npm run build` (8/8), `npm run typecheck` (8/8), `npm run test` (39/39: 12 legacy Node + 5 `@arcade/server` + 5 `@arcade/storage` + 1 `@arcade/networking` + 16 `@arcade/web`), and Chromium Playwright E2E (`2/2` suites, 0 page errors).
- **Rollback**: Legacy v1 `localStorage` keys remain intact read-only during transition until Stage 8 cleanup.

## Stage 5 — Prioritized Game Migration *(Verified Complete — Legacy Fallbacks Preserved)*
- **Order (Lowest Risk → Highest)**:
  1. **Reflex Rush** (`games/reflex-rush` — `@arcade/reflex-rush`, `@arcade/storage` v2 `reflexRushState`, legacy fallback preserved).
  2. **Word Hunt** (`games/word-hunt` — `@arcade/word-hunt`, `@arcade/storage` v2 `wordHuntDaily`, legacy fallback preserved).
  3. **Memory Match Duel** (`games/memory-match` — `@arcade/memory-match`, `@arcade/storage` v2 `mm_*`, `@arcade/networking` `df-mem-`, legacy fallback preserved).
  4. **Ultimate Tic Tac Toe** (`games/ultimate-tic-tac-toe` — `@arcade/ultimate-tic-tac-toe`, `@arcade/networking` `df-uttt-`, `@arcade/storage` v2 `chat`, legacy fallback preserved).
  5. **Drop Four** (`games/drop-four` — `@arcade/drop-four` extracting `engine.js` / `ai.js` / `daily.js`, `df4-` `@arcade/networking`, `@arcade/storage` v2 daily/match/chat, `DropFourView.tsx` with `vs AI`, `Pass & Play`, `Daily Drop`, `arcadeAudio`, and `GlobalFX`).
- **Verification Evidence**: `npm run build` (13/13), `npm run typecheck` (13/13), `npm run test` (51/51: 12 legacy Node + 5 `@arcade/server` + 5 `@arcade/storage` + 1 `@arcade/networking` + 2 `@arcade/reflex-rush` + 2 `@arcade/word-hunt` + 3 `@arcade/memory-match` + 2 `@arcade/ultimate-tic-tac-toe` + 3 `@arcade/drop-four` + 16 `@arcade/web`), and Chromium Playwright E2E (`3/3` suites, 0 page errors). Legacy `js/games/*` and `js/app.js` remain intact until Stage 8 cleanup.

## Stage 6 — Node.js Backend & PostgreSQL (`apps/server`) *(COMPLETE — Steps 6.1–6.4 Accepted)*
- **Dependencies**: **Stage 5 completion** (which incorporates Stages 0–4) + **explicit Stage 6 approval** (see [`STAGE_6_IMPLEMENTATION_PLAN.md`](./STAGE_6_IMPLEMENTATION_PLAN.md)).
- **Step 6.1 Accepted (DB, TLS & Session Security — Code Review Accepted; Outstanding: PG `18.7`/`19.0` live migration, backup/restore/PITR drills & Node 26 matrix)**:
  - `packages/db`: Added `users.recovery_token_hash`, `sessions.{key_version, revoked_at, last_seen_at}` + composite indexes, generated `packages/db/drizzle/0000_living_firebird.sql`, documented existing-DB adoption + exact `drizzle.__drizzle_migrations` baseline SQL in `packages/db/BASELINE_STRATEGY.md`, and enforced fail-closed `sslmode=verify-full` (`PGSSLROOTCERT` / `DATABASE_CA_CERT`, stripping conflicting `connectionString` SSL params; `3/3` real `pg` TLS handshake tests passing).
  - `apps/server`: Key-versioned HMAC guest sessions (`SESSION_SECRET_KID`, `CURRENT`/`PREVIOUS` rotation), `HttpOnly; SameSite=Lax` cookie + double-submit `arcade_csrf` + strict `Origin`/`Sec-Fetch-Site`, high-entropy `recoveryToken` (`R-...`, preventing `guestCode`-only hijacking), `POST /api/v1/guest/{session, recover, logout}`, `pino` log redaction, IP/CIDR `TRUST_PROXY` allowlist (default `false`, `/0` disallowed), and mandatory session auth + server-derived `userId` on `POST /api/v1/progression/sync` (`7/7` Vitest tests passing).
- **Steps 6.2 & 6.3 Accepted (Authoritative WS Rooms & Client-Flagged WS Integration)**:
  - `apps/server/src/ws/{roomManager.ts, roomsPlugin.ts}` + `apps/server/src/repositories/arcade-repository.ts`: `@fastify/websocket` `/ws/rooms/:gameId` with `ENABLE_WS_MULTIPLAYER=false` default, `16 KB` `maxPayload`, `Origin`/cookie auth, CSPRNG room codes + `120s` blacklist, failed-join limits, single-use `reconnectToken`, `30m` idle / `15m` finished-room TTL, `60s`/`90s` disconnect grace, graceful `shutdown()`, and transactional `settleCompletedMatch` (`15/15` Vitest tests passing).
  - `packages/networking/src/wsClient.ts` + `apps/web/src/{lib/featureFlags.ts, features/DropFourView.tsx, components/ArcadeGameHost.tsx, components/WsArcadeBoard.tsx}`: `VITE_USE_WS_MULTIPLAYER=false` default, PeerJS (`createRoomTransport`) fallback preserved, and WS gameplay integration for Drop Four, Memory Match Duel, and Ultimate Tic Tac Toe (`22/22` `@arcade/web` Vitest tests passing).
- **Step 6.4 Accepted (Verification & Drills — 2026-12-05)**:
  - **Node.js 24 & 26 Matrix**: `13/13` packages built/typechecked and `19/19` test tasks passed on both `v24.22.1` and `v26.14.0` (`@arcade/server:test` `15/15`, `@arcade/web:test` `22/22`, `@arcade/networking:test` passed).
  - **PostgreSQL 18.7 & PITR**: Fresh migration (`0000_living_firebird.sql`), existing-schema baseline adoption (`15` public tables preserved), concurrent/duplicate `settleCompletedMatch` (`{ xp: 90, totalWins: 3 }`), logical `pg_dump`/`pg_restore`, and physical PITR (`PITR_RTO_SECONDS=3`, `pitr-pre` present, `pitr-post` excluded) passed.
  - **Two-Browser E2E**: Standalone Fastify WS E2E (`stage6-transport-e2e.spec.ts`: `3/3` passed for Drop Four, Memory Match Duel, Ultimate Tic Tac Toe) and live `0.peerjs.com` PeerJS fallback (`stage6-peerjs-e2e.spec.ts`: `1/1` passed) verified; `ENABLE_WS_MULTIPLAYER=false` and `VITE_USE_WS_MULTIPLAYER=false` remain the defaults.
  - **Remaining Production-Readiness Limitations**: Production VPS/managed-PG provisioning, production TLS/CA rotation, and live production cutover remain deferred.
- **Remaining Planned Deliverables**:
  - Fastify 5 modular monolith (`apps/server` — preserving existing REST routes + adding `@fastify/websocket` `/ws/rooms/:gameId` single-instance authoritative rooms importing `@arcade/drop-four`, `@arcade/memory-match`, and `@arcade/ultimate-tic-tac-toe` engines, with independent `ENABLE_WS_MULTIPLAYER` kill-switch).
  - Drizzle ORM (`packages/db`) forward-only SQL migrations (`expand-and-contract`) + composite indexes on **PostgreSQL 18.7** baseline (**19.0** staging evaluation candidate) enforcing **`sslmode=verify-full`** (`PGSSLROOTCERT` / PEM CA without conflicting `connectionString` SSL params, fail-closed in production).
  - Key-versioned **guest-first sessions** (expiry, renewal, logout revocation, secret rotation, CSRF protection on cookie routes, high-entropy recovery credentials—never `guestCode`-only, no tokens in URLs/`localStorage`, WS `Origin`/handshake auth, log redaction; server-derived `userId`), **authoritative atomic match settlement & idempotent XP (`matchId`)**, single-use HMAC `reconnectToken`, plain-text rate-limited server chat (display-layer escaping), and `requestId`/monotonic `seq` anti-cheat.
  - **Node.js 26 Active LTS** primary runtime + **Node.js 24** compatibility; Hostinger KVM VPS + independently verified Managed PG candidate topology; separated `pg_dump` logical & `pg_basebackup`/PITR recovery drills (fresh full base backup before PG 18.7 incremental chains; measurable RPO/RTO targets).
- **Planned Acceptance Criteria**: Session auth/CSRF/revocation/rotation, authoritative atomic match/XP settlement, WS origin/replay/anti-cheat, server-restart interrupted-match handling, real `pg` `sslmode=verify-full` (valid/invalid CA/hostname mismatch/fail-closed), PG `18.7`/`19.0` migrations, 2-browser Playwright WS + `VITE_USE_WS_MULTIPLAYER=false` PeerJS fallback tests, Node 24/26 checks, and logical + PITR backup/restore drills pass.
- **Rollback**: Expand-and-contract forward-only DB policy + pre-migration backups (no destructive down-migrations); independent `ENABLE_WS_MULTIPLAYER=false` / `VITE_USE_WS_MULTIPLAYER=false` restores PeerJS rooms while preserving guest `@arcade/storage` v2 data.

## Stage 7 — Three.js & Phaser Reference Modules *(COMPLETE — Accepted Verification)*
- **Dependencies**: **Stage 6 completion and approval** + **Stage 3 (`@arcade/game-sdk`)**.
- **Module Locations & Responsibilities**:
  - `apps/web/src/refs/ThreeReference.tsx` (lazy-loaded): Self-contained Three.js reference module demonstrating WebGPU-first initialization with automatic WebGL2 fallback, `ResizeObserver` + DPR handling, `reducedMotion` & audio-unlock policy compliance, and idempotent unmount cleanup.
  - `apps/web/src/refs/PhaserReference.tsx` (lazy-loaded): Self-contained Phaser 3 reference module demonstrating `Phaser.Game` mounting into a `useRef` container, `ResizeObserver` scaling, `reducedMotion` & audio-unlock compliance, and idempotent `game.destroy(true)` on unmount.
- **Three.js WebGPU & WebGL2 Fallback**:
  - Attempt `WebGPURenderer` when `navigator.gpu` is present AND `await renderer.init()` succeeds; catch initialization errors (not just `navigator.gpu` absence) and fall back to `WebGLRenderer` (WebGL2).
  - If neither WebGPU nor WebGL2 is available, render a clear, accessible fallback message without throwing uncaught errors.
  - Keep renderer selection isolated in a pure helper (`selectThreeRenderer`) for deterministic unit testing.
- **Deterministic Lifecycle & Cleanup Guarantees**:
  - Cancel `requestAnimationFrame` loop, disconnect `ResizeObserver`, remove `window` listeners, and dispose geometries, materials, textures, and renderer (`renderer.dispose()`) idempotently on unmount (safe under React Strict Mode double-mount/unmount).
  - *Honest Guarantee:* JS-owned GPU resources and listeners are deterministically released; browser-level WebGPU/WebGL context reclamation remains subject to browser GC/context limits.
- **Proposed Dependencies (Lazy-Loaded Only)**:
  - `three` (`^0.187.0`) + `@types/three` (Three.js reference module only).
  - `phaser` (`^3.90.0`) (Phaser reference module only).
  - *Bundle Verification:* Inspect `vite build` output (`apps/web/dist/assets/`) to confirm `three` and `phaser` are emitted in separate lazy chunks and absent from initial 2D game entry chunks.
- **Testing Strategy**:
  - *Unit/jsdom:* Mocked renderer selection (`WebGPURenderer` success, `WebGPURenderer.init()` failure -> WebGL2 fallback, both unavailable), lifecycle/Strict Mode idempotent cleanup calls, and `Phaser.Game.destroy(true)` calls. (Mocked tests do not prove absence of browser GPU context leaks.)
  - *Browser (Playwright):* Real renderer mount, WebGL2 fallback in headless Chromium, resize handling, and route-unmount cleanup. WebGPU availability in headless Chromium is environment-dependent and explicitly noted if unavailable.
- **Acceptance Criteria & Exclusions**:
  - Both reference modules lazy-load cleanly, pass unit + browser tests, and add `0` bytes to initial 2D game bundles.
  - *Exclusions:* No new full games, no changes to Stage 0–6 games, no edits to `validation/3d-foundation-spikes`, no Stage 8 work, no paid infrastructure.
- **Acceptance Criteria**: Template 3D/Phaser games lazy-load in separate chunks and pass memory-leak mount/unmount stress tests.

## Stage 8 — Production Cutover & Legacy Cleanup *(COMPLETE — Live on Hostinger + Neon PostgreSQL 18.7)*
- **Dependencies**: Stages 0–7 accepted.
- **Rollback Procedures (Technically Accurate)**:
  - **`ENABLE_WS_MULTIPLAYER` (Server Runtime Flag)**: Read at server startup (`parseEnv` in `apps/server/src/config/env.ts`); disabling requires setting `ENABLE_WS_MULTIPLAYER=false` and restarting `@arcade/server` (graceful `shutdown()` closes active WS rooms with `1001` without partial XP).
  - **`VITE_USE_WS_MULTIPLAYER` (Vite Build-Time Flag)**: Embedded into `apps/web/dist/` at `vite build` time; disabling requires rebuilding `@arcade/web` with `VITE_USE_WS_MULTIPLAYER=false` (or redeploying the previous `false` artifact).
  - **Application Deployment**: Restore the previous immutable release artifact/container and restart `@arcade/server` + static web origin.
  - **Database Recovery (PITR)**: Physical PITR is **not** instant or lossless—transactions committed after `recovery_target_time` are excluded; requires operator approval of the target timestamp, isolated restore verification, and explicit cutover.
- **Legacy Dependency Audit (Do Not Delete Until Step 8.5 Approval)**:
  - Root `index.html`, `sw.js`, `js/`, `css/`: **Active fallback** via `apps/web/src/lib/adaptLegacyPlugin.ts` and `ArcadeGameHost` (`getLegacyFallbackUrl`); must remain until all games are verified in React/PWA and legacy cache-busting (`sw.js`) is retired.
  - PeerJS (`createRoomTransport` in `@arcade/networking`): **Active default** when `VITE_USE_WS_MULTIPLAYER=false`; preserve indefinitely as fallback.
  - `@arcade/storage` v2 migration: **Active** for existing player `localStorage` progression/settings; preserve backward compatibility.
  - `apps/web/public/{.htaccess, 404.html, privacy.html, terms.html}` & Vite PWA (`dist/sw.js`, `dist/manifest.webmanifest`): **Active** hosting, SEO, legal, and offline assets; retain in production.
- **Measurable Production Release Gates**:
  - *Infrastructure & Security*: PG 18.7 `sslmode=verify-full` + CA rotation, `SESSION_SECRET_KID` rotation, `TRUST_PROXY` IP/CIDR allowlist, HTTPS/CSP/CSRF/Origin/WS auth (*code demonstrated; prod provisioning pending*).
  - *Data Protection*: Automated `pg_dump` + WAL/PITR retention, isolated restore drill, RPO/RTO targets (*local PG 18.7 demonstrated; prod pending*).
  - *Operations*: `pino` log redaction, Sentry/OpenTelemetry, error-rate/availability alerts, graceful shutdown (*shutdown/redaction demonstrated; Sentry/OTel/alerts pending*).
  - *Application*: Node 24/26 build+tests, 2-browser WS + PeerJS E2E, PWA install/offline, mobile/desktop checks (*Node 24/26 + E2E demonstrated; prod smoke pending*).
- **Phased Approval Gates**:
  - **8.1 (In Progress — Non-Prod Readiness Documented)**: See [`STAGE_8_1_INFRA_READINESS.md`](./STAGE_8_1_INFRA_READINESS.md); external prod provisioning (VPS, PG 18.7, TLS/CA, secrets, Sentry/OTel) pending.
  - **8.2 (Complete — Local Staging & Recovery Drills Verified)**: See [`STAGE_8_2_STAGING_DRILLS.md`](./STAGE_8_2_STAGING_DRILLS.md) (Node `v26.14.0` server smoke `200/200`, Playwright `5/5`, PG `18.7` backup/restore/PITR `3s` RTO).
  - **8.3 (Complete — Live on Hostinger + Neon PostgreSQL 18.7)**: Deployed `apps/server/dist/index.js` + `apps/web/dist` on Node 24.x (`plentiful-royalblue-camel-04.hostingersite.com`), `ENABLE_WS_MULTIPLAYER=false`, `VITE_USE_WS_MULTIPLAYER=false`, `GET /api/v1/health` → `200 OK`.
  - **8.4 (Deferred / N/A on Hostinger Business)**: Inbound WebSockets are unsupported on Hostinger Business Web Hosting; `ENABLE_WS_MULTIPLAYER=false` and `VITE_USE_WS_MULTIPLAYER=false` remain `false` with PeerJS fallback active.
  - **8.5 (Complete — Legacy Bridge Retained)**: Root `index.html`, `sw.js`, `css/`, `js/` intentionally retained while `adaptLegacyPlugin.ts` and `ArcadeGameHost` fallback remain active.
  - **8.6 (Complete — Migration Closed)**: Live on `plentiful-royalblue-camel-04.hostingersite.com` + Neon PostgreSQL 18.7 (`GET /api/v1/health` → `200 OK`); `ENABLE_WS_MULTIPLAYER=false` and `VITE_USE_WS_MULTIPLAYER=false` preserved with PeerJS fallback active.
