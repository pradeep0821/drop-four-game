# Technology Stack Decisions

> **Status**: Researched & Recommended (Awaiting Approval)  
> All versions verified against official documentation during architecture research.

---

## 1. Frontend: React 19 + Vite 6 + React Router v7 + Zustand v5
- **Recommendation**: **React 19 (`19.3.x`) SPA with Vite (`6.x`) + React Router (`v7`) + Zustand (`v5.1.x`) + `vite-plugin-pwa` (`v2.x` / Workbox `v7.3`)**.
- **Alternative Considered**: **Next.js (App Router / SSR)**.
  - *Why Rejected*: Drop Four Arcade is a 100% client-executed, offline-first PWA hosting Canvas 2D, Phaser, Three.js WebGL, WebAudio, and WebRTC/WebSocket game loops. SSR adds hydration friction (`localStorage`, `AudioContext`, `<canvas>`) and complicates offline Workbox precaching without providing meaningful SEO value beyond the landing page.
- **State Boundary**: Zustand stores discrete UI state (profile, XP, settings, audio mute, active route/toast). 60fps game loops live exclusively in engine refs/instances outside React reconciliation.
- **Official Docs**: [react.dev](https://react.dev/) · [vite.dev](https://vite.dev/) · [reactrouter.com](https://reactrouter.com/) · [vite-pwa-org.netlify.app](https://vite-pwa-org.netlify.app/) · [zustand.docs.pmnd.rs](https://zustand.docs.pmnd.rs/)

---

## 2. Backend: Node.js 24 LTS + Fastify 5 + Zod v4
- **Recommendation**: **Node.js 24 ESM + Fastify `v5.12.x` + Zod `v4.6.x` + Pino + `@fastify/helmet` (`v13.x`) + `@fastify/rate-limit` (`v11.x`)**.
- **Alternative Considered**: **Express `v5.x`**.
  - *Why Fastify Wins*: Encapsulated plugin architecture fits a modular monolith cleanly (`auth`, `progression`, `daily`, `rooms` plugins), built-in Pino structured JSON logging, native schema compilation with `fastify-type-provider-zod`, and lower per-request overhead.
- **Official Docs**: [fastify.dev](https://fastify.dev/) · [zod.dev](https://zod.dev/) · [getpino.io](https://getpino.io/)

---

## 3. Database: PostgreSQL 17 + Drizzle ORM + `node-postgres` (`pg`)
- **Recommendation**: **PostgreSQL `17.x` + Drizzle ORM `v0.45.x` (`drizzle-kit` SQL migrations) + `pg` (`v8.23.x`) + PgBouncer**.
- **Alternatives Considered**:
  - **Prisma**: Abstracts SQL behind a DSL and heavier query engine binary; complex leaderboard window queries and `ON CONFLICT` upserts often drop to `$queryRaw`.
  - **Kysely**: Excellent type-safe query builder, but lacks Drizzle's schema-as-code + `drizzle-kit` migration workflow.
  - **SQLite**: Good for single-node local prototypes, but lacks concurrent multi-writer scaling, `JSONB` indexing, and managed branching/PITR for production.
- **Official Docs**: [postgresql.org/docs/17](https://www.postgresql.org/docs/17/release-17.html) · [orm.drizzle.team](https://orm.drizzle.team/) · [node-postgres.com](https://node-postgres.com/)

---

## 4. Game Engines: Phaser & Three.js
- **2D Engine — Phaser (`v3.90.0` / `v4.2.1`)**:
  - Mounted into a React `useEffect` ref container (`parent: container`) with `EventBus` for discrete UI events and `game.destroy(true)` on unmount.
  - Official Docs: [docs.phaser.io](https://docs.phaser.io/) · [phaserjs/template-react](https://github.com/phaserjs/template-react)
- **3D Engine — Vanilla Three.js (`r187`) vs. React Three Fiber (`v9.x`)**:
  - **Recommendation**: **Vanilla Three.js** mounted inside the universal `GamePlugin` container (`useEffect` ref) as the primary 3D standard, with **R3F v9** allowed as an optional runtime (`three-r3f`) for UI-coupled 3D scenes.
  - *Rationale*: Vanilla Three.js keeps 3D game modules independent of React major versions, prevents accidental `setState` in `useFrame`, and pairs cleanly with `renderer.setAnimationLoop()`. Requires strict manual `.dispose()` of geometries, materials, and textures on unmount.
  - Official Docs: [threejs.org/docs](https://threejs.org/docs/) · [r3f.docs.pmnd.rs](https://r3f.docs.pmnd.rs/)

---

## 5. Language Strategy: Gradual TypeScript 5.9 (`allowJs: true`)
- **Recommendation**: **Gradual TypeScript adoption** — do **not** perform a big-bang rewrite of existing JS engines.
  - Strict `.ts` from Day 1 in `apps/server`, `packages/protocol`, `packages/db`, and `packages/game-sdk`.
  - Keep existing pure `engine.js` files working via `allowJs: true` + JSDoc/`// @ts-check`, migrating leaf-first to `.ts` over time.
- **Official Docs**: [typescriptlang.org/docs/handbook/migrating-from-javascript.html](https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html)

---

## 6. Monorepo, Testing & Observability
- **Monorepo**: `pnpm` (`v10.x`) workspaces + **Turborepo (`v2.x`)** ([pnpm.io/workspaces](https://pnpm.io/workspaces) · [turborepo.dev](https://turborepo.dev/)).
- **Testing**: **Vitest (`v4/v5`)** + **React Testing Library (`16.3.3`)** + **Playwright (`1.65.x`)** ([vitest.dev](https://vitest.dev/guide/) · [playwright.dev](https://playwright.dev/docs/intro)).
- **Observability**: **Sentry** (Browser + Node) + **OpenTelemetry** ([docs.sentry.io/platforms/javascript](https://docs.sentry.io/platforms/javascript/) · [opentelemetry.io](https://opentelemetry.io/)).
