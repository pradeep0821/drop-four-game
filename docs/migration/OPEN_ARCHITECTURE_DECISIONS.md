# Architecture Decisions (Locked)

All 6 architecture decisions have been reviewed and confirmed by the project owner:

1. **Unmerged Branch (`feature/arcade-drift-brawlers`) — RESOLVED**:
   - **Decision**: Do **not** merge `feature/arcade-drift-brawlers`. Migrate the 5 `origin/main` games first, and build **Drift Dash** and **Pocket Brawlers** cleanly from scratch inside the new monorepo (`games/drift-dash`, `games/pocket-brawlers`) using the universal `GamePlugin` architecture.
2. **Frontend Stack — LOCKED (Latest Stable Only)**:
   - **React** (latest stable `19.x`) + **Vite** (latest stable `6.x`) + **React Router** (latest stable `7.x`) + **Zustand** (latest stable `5.x`) + **`vite-plugin-pwa`** (Workbox `7.x`).
3. **Backend & Database Stack — LOCKED (Latest Stable Only)**:
   - **Node.js** (latest LTS `24.x`) + **Fastify** (latest stable `5.x`) + **PostgreSQL** (latest stable `17.x`) + **Drizzle ORM** (latest stable) + **`pg`** (latest stable), with Redis deferred until horizontal scale-out.
4. **3D Engine Standard — LOCKED (Latest Stable Only)**:
   - **Vanilla Three.js** (latest stable) mounted inside the universal `GamePlugin` container (`useEffect` ref + strict `.dispose()`), alongside **Phaser** (latest stable) for 2D engine games.
5. **Hosting — Hostinger Business Web Hosting (Verified Capabilities & Split)**:
   - **`apps/web` (React 19 + Vite 6 PWA)**: Deploys to **Hostinger Business Web Hosting** (`pnpm --filter web build`, `.htaccess` SPA fallback & `sw.js` `Cache-Control: no-cache` preserved in project source).
   - **`apps/server` REST API (Node.js `24.x` + Fastify 5)**: Deploys to **Hostinger Business Web Hosting** (`pnpm-lock.yaml` auto-detected, entry `apps/server/dist/index.js`, 120s request timeout), connecting over outbound TLS (port `5432`) to an external **PostgreSQL 17** provider (e.g., Neon or Supabase Postgres).
   - **Real-Time WebSockets (`ws` / Socket.IO)**: Hostinger Business Web Hosting **does not support inbound WebSockets** or native PostgreSQL. Therefore:
     - **Immediate / Transitional**: Keep **PeerJS WebRTC** for private friend rooms (zero WS server needed).
     - **Authoritative Real-Time Stage**: Deploy the WebSocket server (`apps/ws` or dedicated `apps/server` WS instance) on a **Hostinger VPS** (or Fly.io/Railway) when needed.
6. **Authentication (Stage 6) — Guest-First, Zero Mandatory Signup**:
   - **Decision**: **No mandatory signup** initially to maximize player acquisition and frictionless onboarding. Players start immediately as guests (auto-issued guest session/UUID in Stage 6), with optional account linking reserved for a later phase.
