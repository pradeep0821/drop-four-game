# Stage 6 Implementation Plan — Node.js Backend, Authoritative WebSockets & PostgreSQL

**Status:** **IN PROGRESS — Step 6.1 Complete; Steps 6.2–6.4 PLANNED (Not Authorized)**  
**Branch:** `development/react-node-migration`  
**Dependencies:** **Stage 5 completion** (which incorporates Stages 0–4) **+ explicit user approval**  
**References:** [`MIGRATION_ROADMAP.md`](./MIGRATION_ROADMAP.md), [`ARCHITECTURE_DECISION_RECORD.md`](../architecture/ARCHITECTURE_DECISION_RECORD.md), [`3D_MULTIPLAYER_ARCHITECTURE.md`](../architecture/3D_MULTIPLAYER_ARCHITECTURE.md)

---

## 1. Repository Audit Findings (Existing vs. Missing)

| Package | Already Implemented (Preserve — Do Not Rebuild) | Incomplete / Missing for Stage 6 |
| :--- | :--- | :--- |
| **`apps/server`** | Fastify `5.12.8`, `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`, `parseEnv` (Zod v4), `createArcadeRepository`, REST `/api/v1/{health, guest/session, progression/sync, daily/:gameId, leaderboard/:gameId}` (`5/5` Vitest tests passing). | **No `@fastify/websocket`**, no authoritative multiplayer room manager, no server-side game engine integration, no `SESSION_SECRET` / key-versioned token verification on `/progression/sync` or WS, no `PGSSLROOTCERT` / `DATABASE_SSL_MODE` fail-closed TLS config, no `/ready` DB probe, no independent WS matchmaking kill-switch. |
| **`packages/db`** | `drizzle-orm@^0.45.4`, `pg@^8.23.1`, `drizzle-kit@^0.31.11`, `createDbPool` (max `20`, SSL helper), `schema.ts` (`users`, `sessions`, `user_preferences`, `user_progression`, `achievements`, `user_achievements`, `games`, `user_game_stats`, match/daily/leaderboard tables). | **No generated SQL migrations** (`packages/db/migrations/` absent); `resolveSslConfig` auto-detects `sslmode=require` (`rejectUnauthorized: false`) instead of enforcing `sslmode=verify-full` + CA verification in production; no automated PG `18.7` vs `19.0` migration/introspection test. |
| **`packages/protocol`** | Zod `ProfileSchema`, `SettingsSchema`, `ArcadeResultSchema`, `ChatMessageSchema`, `RoomPlayerMetaSchema`, `RoomMessageSchema`. | Needs `reconnect` / `reconnected` / `ack` / `gameId` / `seat` / `seq` / `jti` fields for authoritative WS room protocol & single-use/epoch-bound `reconnectToken` handshake. |
| **`games/*` & `@arcade/networking`** | Deterministic engines in `@arcade/drop-four`, `@arcade/memory-match`, `@arcade/ultimate-tic-tac-toe`; `@arcade/networking` `createRoomTransport` (PeerJS `df4-`, `df-mem-`, `df-uttt-`). | Server-side adapters importing game engines into `apps/server` rooms; client-side `VITE_USE_WS_MULTIPLAYER=false` (default) feature-flagged WS transport alongside PeerJS fallback; 2-browser Playwright WS + PeerJS tests. |

---

## 2. Architecture & Technology Decisions

### 2.1 Fastify Modular Monolith & API Boundaries
- Keep `apps/server` as a modular Fastify `5.12.x` monolith with cleanly separated plugins:
  - `plugins/security.ts` (Helmet, CORS, Rate Limit, key-versioned guest session auth middleware)
  - `routes/v1/health.ts` (`/api/v1/health` liveness + `/api/v1/ready` DB readiness)
  - `routes/v1/guest.ts` (`/api/v1/guest/session`, `/api/v1/guest/logout`)
  - `routes/v1/progression.ts` (`/api/v1/progression/sync` — `userId` derived strictly from verified session, never client body)
  - `routes/v1/daily.ts` & `routes/v1/leaderboard.ts`
  - `ws/roomsPlugin.ts` (`@fastify/websocket` `/ws/rooms/:gameId`, gated by `ENABLE_WS_MULTIPLAYER` kill-switch so WS matchmaking can be disabled independently of REST APIs)
- **Rationale:** Preserves working Fastify 5 code, shares TypeScript contracts with `packages/protocol` & `games/*`, and keeps ops simple.

### 2.2 PostgreSQL Version Recommendation: `18.7` Baseline vs. `19.0` Candidate
| Criterion | PostgreSQL `18.7` *(Conservative Baseline)* | PostgreSQL `19.0` *(Staging Evaluation Candidate)* |
| :--- | :--- | :--- |
| **Release & Maturity** | PG 18 released Sept 2025 (async I/O, native `uuidv7()`, virtual generated columns); `18.7` is a mature minor patch line. | PG 19.0 released Nov 2026 (parallel autovacuum, sequence logical replication). |
| **ORM / Driver Risk** | High compatibility confidence with `pg@^8.23.1`, `drizzle-orm@^0.45.4`, `drizzle-kit@^0.31.11`. | `.0` major releases carry higher risk of `drizzle-kit` catalog introspection edge cases. |
| **Provider Support** | Broadly available on managed PG providers & official Docker images. | Managed provider rollout often lags 1–3 months; requires explicit provider verification. |
| **Recommendation** | **Use PG `18.7` as initial production baseline**, subject to confirming current release and provider support. | Evaluate `19.0` in isolated staging/Docker CI before any upgrade decision. |

### 2.3 Drizzle ORM Schema, Migrations, Indexes & Pooling
- Retain existing `packages/db/src/schema.ts` tables and add composite indexes for hot paths:
  - `user_game_stats (game_id, elo_rating DESC)`
  - `matches (game_id, created_at DESC)` and `daily_completions (game_id, utc_date)`
  - `sessions (expires_at)` and `sessions (user_id, revoked_at)`
- **Forward-Only Expand-and-Contract Migrations:** Generate versioned SQL files via `drizzle-kit generate` into `packages/db/migrations/` and apply via `drizzle-kit migrate` (never `drizzle-kit push` in production).
- **Pooling:** Keep `pg.Pool` (`max: 20`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 10_000`) per Fastify instance; add external pooling (e.g., PgBouncer) only if multi-worker scaling requires it.

### 2.4 Secure PostgreSQL TLS (`sslmode=verify-full`)
- **Distinguish CA Input Modes Clearly:**
  1. `PGSSLROOTCERT`: File path to a CA certificate bundle on disk (read via `fs.readFileSync`).
  2. `DATABASE_CA_CERT`: Inline PEM certificate string supplied directly via environment variable (mapped to `pg` `PoolConfig.ssl.ca`).
- **`connectionString` vs. Explicit `pg` `ssl` Object:** `pg-connection-string` parses `sslmode` / `sslcert` / `sslrootcert` from `DATABASE_URL` and can conflict with or override an explicit `PoolConfig.ssl` object. Strip or avoid conflicting `ssl*` query parameters in `connectionString` whenever supplying CA and `rejectUnauthorized: true` through the explicit `pg` `ssl` object.
- **`sslmode=verify-full` Enforcement:** Configure `pg` `ssl: { rejectUnauthorized: true, ca }` (validating **both** certificate chain and server hostname via Node's TLS `checkServerIdentity`).
- **Fail-Closed Production Rule:** If `NODE_ENV === 'production'` and CA/TLS configuration is missing or invalid, `createDbPool` must **throw and refuse to start**—never silently downgrade to `rejectUnauthorized: false`.
- **Verification:** Tests using the actual `pg` driver must verify: (1) valid CA + matching hostname succeeds, (2) invalid/untrusted CA is rejected, (3) hostname mismatch is rejected, and (4) missing/invalid CA fails closed in production.

### 2.5 Guest-First Sessions, AuthZ, CSRF, Rate Limiting & Secrets
Preserve frictionless guest-first play (no mandatory signup) with production-grade session security:
- **Session Issuance, Expiry & Renewal:** `POST /api/v1/guest/session` creates/resumes a guest `users` row and `sessions` row (`expiresAt` e.g. 30 days, sliding renewal when `< 7` days remain) and sets an `HttpOnly; Secure; SameSite=Lax` cookie. **Never** store long-lived Bearer/session credentials in `localStorage`, and **never** place session tokens or `reconnectToken`s in URLs.
- **CSRF Protection:** Cookie-authenticated state-changing HTTP endpoints (`POST /api/v1/progression/sync`, `POST /api/v1/guest/logout`, etc.) must enforce CSRF protection (e.g., double-submit `X-CSRF-Token` header verification and/or strict `Origin`/`Sec-Fetch-Site` validation).
- **Logout & Revocation:** `POST /api/v1/guest/logout` revokes the server session (`revokedAt` / row deletion in `sessions`) and clears the cookie; revoked/expired tokens are rejected (`401`).
- **Secret Rotation & Key Versioning:** Support `SESSION_KEYS` JSON/env map or `SESSION_SECRET_KID` + `SESSION_SECRET_CURRENT` + `SESSION_SECRET_PREVIOUS`. Tokens carry a `kid` header/prefix so signing uses `CURRENT` while verification accepts `CURRENT` or `PREVIOUS` during zero-downtime key rotation.
- **Server-Derived Authorization:** `/api/v1/progression/sync` and `/ws/rooms/*` derive `userId` strictly from the verified session—**never** trust a client-supplied `userId`.
- **Guest Identity Recovery Across Reloads:** Browser reloads re-authenticate automatically via the `HttpOnly` cookie. A public or guessable `guestCode` must **never** be sufficient to recover an account; any explicit account-recovery credential must be high-entropy, cryptographically random, stored hashed server-side, and rate-limited against guessing and replay.
- **WebSocket Handshake & `Origin` Validation:** Verify the session cookie/first-frame auth and strictly validate the HTTP `Origin` header against `CORS_ORIGIN` allowlist during WS upgrade (rejecting untrusted origins with `403`).
- **Log Redaction:** Configure Fastify `pino` logger to redact `req.headers.cookie`, `req.headers.authorization`, `reconnectToken`, recovery tokens, `SESSION_SECRET*`, and `DATABASE_URL`.
- **Reverse Proxy Trust (`TRUST_PROXY`):** Default `false`; when behind a reverse proxy, configure `TRUST_PROXY` as an explicit comma-separated IP/CIDR allowlist matching the actual proxy network addresses (e.g., `TRUST_PROXY=127.0.0.1,::1` only when local). The reverse proxy must sanitize/append `X-Forwarded-For`, and the Node.js application port must not be publicly exposed outside the proxy path.

### 2.6 Authoritative Multiplayer Rooms & Single-Instance Constraints
- Server imports deterministic engines directly: `@arcade/drop-four` (`newGame`, `playMove`, `validGameState`), `@arcade/memory-match` (`createGame`, `flipCard`, `resolveMismatch`, `getPublicState` — stripping hidden card symbols before broadcast), and `@arcade/ultimate-tic-tac-toe` (`createGame`, `playMove`, `getValidMoves`).
- **Explicit Single-Instance In-Memory Deployment Constraints:**
  - Active rooms are stored in Node.js process RAM (`Map<roomCode, RoomState>`).
  - **A server restart or crash destroys all active in-memory room state.**
  - Reconnection is possible **only while the target room still exists in the same process's RAM**.
  - Multiple Node.js instances **cannot** share in-memory room state automatically; horizontal scaling requires a separately proposed and explicitly approved shared-state or room-routing architecture *(no Redis/broker is added in Stage 6)*.
  - **Interrupted Match Behavior:** When a deployment or crash interrupts an active match, clients receive WS close / `ROOM_EXPIRED_OR_RESTARTED` on reconnect, **no partial ranked win/XP is awarded** for uncompleted interrupted matches, and players cleanly start a new room or fall back locally without corrupting `@arcade/storage` v2.

### 2.7 Authoritative Match Settlement, Reconnection, Chat Security & Anti-Cheat
- **Input-Only Upstream:** Clients send validated inputs (`col`, `boardIdx`/`cellIdx`, `cardIdx`, `seq`, `requestId`); server computes authoritative state.
- **Authoritative Match Settlement & Atomic XP:** Match outcomes (`win`/`loss`/`draw`) and XP rewards are calculated **strictly by the authoritative server**—clients must never submit arbitrary XP amounts or authoritative win/loss claims. Persist the final match result and associated `user_progression` / `user_game_stats` award **atomically** in a single PostgreSQL transaction keyed by a unique `matchId` (idempotency constraint) so duplicate match completion or duplicate XP awards cannot occur.
- **Sequencing & Deduplication:** Enforce monotonic `seq` per seat and bounded `seenRequestIds` (`100`).
- **Reconnect Token Theft & Replay Mitigation:** `reconnectToken` is HMAC-signed (`kid`-versioned), bound to `{ roomCode, seat, userId, epoch, jti }`, short-lived (`60–120s` grace window), transmitted via WS first-frame/header (never in URLs), and **single-use** (`jti` invalidated / `epoch` incremented upon successful rejoin so replaying a stolen token fails).
- **Chat Security (Plain Text Only):**
  - Chat messages are transmitted and stored strictly as **plain text** (no arbitrary HTML or executable content).
  - Server enforces Zod `ChatMessageSchema`, length (`<= 160` chars), and rate limits (`<= 1 msg/sec`).
  - Display layer (React JSX / `textContent`) safely renders/escapes text—**never** rely solely on input-side HTML escaping to prevent XSS.

### 2.8 Two-Browser Playwright E2E Plan (`Drop Four`, `Memory Match`, `Ultimate Tic Tac Toe`)
- `apps/web/e2e/multiplayer-ws.spec.ts` using two isolated Playwright browser contexts:
  1. `VITE_USE_WS_MULTIPLAYER=true`: Create room in Browser A → join in Browser B → play legal turns (and verify server rejects illegal moves / `memory-match` hides unflipped symbols) → send plain-text chat → reload Browser B mid-match and verify HMAC `reconnectToken` recovery → complete match & verify XP sync.
  2. `VITE_USE_WS_MULTIPLAYER=false` (default until WS E2E passes): Verify PeerJS fallback (`df4-`, `df-mem-`, `df-uttt-`) remains fully functional.

### 2.9 Node.js `26 Active LTS` & `24` Compatibility
- Target **Node.js 26 Active LTS** as primary production runtime while running **Node.js 24** (`v24.22.1` verified locally) in the CI test matrix (`engines: ">=24.0.0"`).

### 2.10 Hostinger VPS & Managed PostgreSQL Evaluation (Candidate Topology)
**Hostinger KVM VPS + Independently Verified Managed PostgreSQL** is a **candidate topology**, not a final infrastructure commitment.

| Dimension | Hostinger KVM VPS (Self-Hosted PG on VPS) | Hostinger KVM VPS (Node WS) + Managed PG (Neon / Supabase / RDS) |
| :--- | :--- | :--- |
| **Latency & Bandwidth** | *Estimate:* `< 1 ms` localhost DB RTT; KVM plans list `4–32 TB` bundled bandwidth. | *Estimate:* `2–15 ms` DB RTT if co-located in same region; separate DB egress quotas apply. |
| **Operational Responsibility** | **High DIY ops:** OS/PG security patching, TLS cert renewal, `pg_basebackup`/WAL setup, firewalling, **single-node SPOF**. | **Managed DB ops:** Automated patching, PITR, backups, and provider HA; VPS still requires Node/Nginx ops. |
| **Required Pre-Lock-In Evidence** | Verify actual VPS region RTT, disk IOPS, and automated off-site backup restoration. | Verify provider docs/staging tests for: **PG `18.7`/`19.0` availability, region availability, `sslmode=verify-full`, private networking, backup retention, PITR, recovery SLAs, connection limits/pooling, and actual monthly cost**. |

### 2.11 Backup & Recovery Runbook (Separated Logical vs. Physical/PITR)
- **Measurable RPO & RTO Targets (Required Before Production Provisioning):**
  - **RPO:** `<= 5 minutes` with continuous WAL archiving / managed PITR (`<= 24 hours` for daily logical-only staging).
  - **RTO:** `<= 30 minutes` for full database restore + schema/row-count verification.
- **Logical Backups (`pg_dump -Fc` / `pg_restore`):** Daily encrypted logical dumps stored off-host (30-day retention) for portable migrations and selective table recovery.
- **Physical Base Backups (`pg_basebackup`) + WAL/PITR (PostgreSQL 18.7 Incremental Warning):** Continuous WAL archiving (or managed provider PITR) for point-in-time recovery. Per PostgreSQL 18.7 backup guidelines, **take a fresh full base backup before creating a new incremental backup chain** (especially after recovery or timeline divergence) to avoid invalid/corrupted incremental chains.
- **Tested Restoration Procedure:** Execute restore drills into an isolated staging DB verifying schema, row counts, and integrity checksums before marking backups healthy.

### 2.12 Database & Application Rollback Strategy
`VITE_USE_WS_MULTIPLAYER=false` is **only a client multiplayer fallback**, not a database or backend rollback strategy:
1. **Expand-and-Contract Schema Transitions:** New columns/tables are added nullable or with defaults; backward-compatible app versions deploy before contracting legacy columns.
2. **Pre-Migration Backup Gate:** Take and verify a logical/snapshot backup immediately before any production schema change.
3. **Forward-Only Policy & Failed Migration Recovery:** No destructive down-migrations as default. If a migration fails mid-run, halt rollout, inspect `drizzle.__drizzle_migrations`, either apply a forward hotfix migration or restore from the pre-migration backup/PITR into a clean DB.
4. **Independent Server & Feature Rollback:** Disable WS matchmaking independently via server `ENABLE_WS_MULTIPLAYER=false` (keeping REST APIs online) or client `VITE_USE_WS_MULTIPLAYER=false` (restoring PeerJS), drain/close active rooms cleanly during server rollback, and preserve guest `@arcade/storage` v2 local data throughout.

---

## 3. Dependency Map & Implementation Sequence
1. **Step 6.1 — DB, TLS & Session Security:** Fail-closed `sslmode=verify-full` + `PGSSLROOTCERT`/PEM CA config, `SESSION_SECRET` key-versioned guest auth + revocation + log redaction, `packages/db/migrations/`, PG `18.7` vs `19.0` staging check.
2. **Step 6.2 — Authoritative WS Rooms:** `@fastify/websocket` `/ws/rooms/:gameId` (with `ENABLE_WS_MULTIPLAYER` toggle, `Origin` check, single-use HMAC `reconnectToken`, plain-text chat rate limits, and `@arcade/{drop-four,memory-match,ultimate-tic-tac-toe}` integration).
3. **Step 6.3 — Client Flagged Integration:** WS client adapter behind `VITE_USE_WS_MULTIPLAYER=false` default (preserving PeerJS fallback) + guest session cookie/recovery sync in `apps/web`.
4. **Step 6.4 — Verification & Drills:** Local + staging test suites, 2-browser Playwright E2E, Node 24/26 matrix, and backup/restore drills.

---

## 4. Measurable Acceptance Criteria & Test Environment Matrix

| # | Acceptance Criterion | Scope / Target | Environment Required |
| :-: | :--- | :--- | :---: |
| **1** | **Session Auth, CSRF & Recovery** | Guest issuance, expiry, sliding renewal, logout revocation, `kid` key rotation, CSRF check on state-changing cookie routes, high-entropy recovery credential (guessable `guestCode` rejected), no tokens in URLs/`localStorage`, and `401`/`403` on spoofed `userId`. | **Local / CI** |
| **2** | **WS Handshake & Protocol** | Untrusted `Origin` rejected (`403`), replay of single-use `reconnectToken` rejected, >15 msg/sec rate-limited, Zod rejects malformed payloads, `pino` redacts secrets. | **Local / CI** |
| **3** | **Authoritative Settlement & Anti-Cheat** | Server calculates match outcomes & XP atomically per unique `matchId` (duplicate settlement/XP rejected; client XP/win claims ignored); illegal moves rejected for all 3 games; `memory-match` `getPublicState` hides unflipped symbols. | **Local / CI** |
| **4** | **2-Browser Playwright E2E** | All 3 multiplayer games complete matches over WS across 2 isolated contexts, survive mid-match reload reconnect, and work with `VITE_USE_WS_MULTIPLAYER=false` PeerJS fallback. | **Local / CI** *(WS)*; **Staging/STUN** *(live PeerJS)* |
| **5** | **Server Restart / Interrupted Match** | Restarting Fastify mid-match returns `ROOM_EXPIRED_OR_RESTARTED`, awards no corrupt partial win, and leaves `@arcade/storage` v2 intact. | **Local / CI** |
| **6** | **PostgreSQL TLS (`verify-full`)** | Actual `pg` driver tests verify valid CA + hostname passes, invalid CA is rejected, hostname mismatch is rejected, conflicting `connectionString` SSL params are avoided, and missing CA fails closed in production. | **Staging / Provisioned TLS PG** |
| **7** | **Drizzle Migrations (`18.7` / `19.0`)** | `drizzle-kit migrate` runs cleanly on PG `18.7` (and evaluated on `19.0`) with zero schema drift. | **Docker / Provisioned PG** |
| **8** | **Logical & Physical/PITR Backups** | Separate `pg_dump`/`pg_restore` drill and `pg_basebackup`/WAL PITR recovery drill (with fresh full base backup before incremental chains) meet defined RPO/RTO targets. | **Docker / Provisioned PG** |
| **9** | **Node.js `26` & `24` Compatibility** | Full `build`, `typecheck`, and `apps/server` test suite pass on both Node `26 Active LTS` and Node `24`. | **CI Matrix** |

---

## 5. Unresolved Decisions Requiring Explicit User Approval
1. **PostgreSQL Baseline:** Approve **PG `18.7`** as production baseline (with **19.0** evaluated in staging only)?
2. **Candidate Hosting Topology:** Approve **Hostinger KVM VPS (Node WS) + Independently Verified Managed PG** as the target topology to benchmark before any paid provisioning?
3. **WS Rollout Default:** Confirm keeping `VITE_USE_WS_MULTIPLAYER=false` (PeerJS fallback) as default until all 2-browser WS Playwright tests pass?
4. **Stage 6 Implementation Gate:** Grant explicit approval to begin **Step 6.1–6.4**?

---

## Step 6.4 Verification Status (2026-12-05 — Incomplete / Environment-Blocked)

Stage 6 remains **IN PROGRESS** (Steps 6.1–6.3 accepted; Step 6.4 not formally complete).

### Completed Verification (Node `v24.22.1`)
- `npm run build && npm run typecheck && npm run test`: **13/13** packages built/typechecked; **19/19** test tasks passed (`@arcade/server` 15/15, `@arcade/web` 22/22, `@arcade/networking` WS client tests, `@arcade/db` mock PG TLS).
- `ENABLE_WS_MULTIPLAYER=false` and `VITE_USE_WS_MULTIPLAYER=false` confirmed by default; PeerJS fallback and REST endpoints preserved.

### Environment-Blocked / Unverified Items & Prerequisites
1. **Two-browser Playwright E2E (`apps/web/e2e/stage6-ws-multiplayer.spec.ts`):**
   - *Blocker:* `chromium_headless_shell-1255` executable not installed in `/Users/nileshtiwari/Library/Caches/ms-playwright/`.
   - *Prerequisite:* Run `npx playwright install` and execute against a live server with `ENABLE_WS_MULTIPLAYER=true` and `VITE_USE_WS_MULTIPLAYER=true`.
2. **Real PostgreSQL Migrations, Transactions, Backup, Restore & PITR Drills:**
   - *Blocker:* `psql`, `pg_dump`, and `DATABASE_URL` are unavailable in the local environment.
   - *Prerequisite:* Approved PostgreSQL `18.7`/`19.0` instance with `DATABASE_URL` and PG client tools (`psql`, `pg_dump`, `pg_basebackup`).
3. **Node 26 Compatibility:**
   - *Blocker:* Only Node `v24.22.1` is installed locally.
   - *Prerequisite:* Node 26 runtime to execute the full workspace build, typecheck, and test matrix.

### Open Production Risks
- Real PostgreSQL `settleCompletedMatch` transaction atomicity under concurrent load, `drizzle-kit migrate` / baseline execution, and backup/restore/PITR RPO/RTO are unverified.
- Live two-browser WebSocket gameplay E2E and Node 26 compatibility are unverified.

---

## Step 6.4 Execution Runbook (Preparation Only)

### 1. Preflight Safety Checks (Mandatory Before Any DB Command)
```bash
# 1. Require explicit isolated drill environment and explicit approved identities
[ "${DRILL_ENV:-}" = "isolated_test" ] || { echo "ABORT: DRILL_ENV must be 'isolated_test'"; exit 1; }
[ "${NODE_ENV:-}" = "test" ] || { echo "ABORT: NODE_ENV must be 'test'"; exit 1; }
[ -n "${APPROVED_SOURCE_DB_IDENTITY:-}" ] || { echo "ABORT: APPROVED_SOURCE_DB_IDENTITY (host:port/db) required"; exit 1; }
[ -n "${APPROVED_RESTORE_DB_IDENTITY:-}" ] || { echo "ABORT: APPROVED_RESTORE_DB_IDENTITY (host:port/db) required"; exit 1; }

# 2. Normalize and independently validate DATABASE_URL and RESTORE_DATABASE_URL
node -e "
function normHost(h) {
  const lower = h.toLowerCase();
  return (lower === '127.0.0.1' || lower === '::1' || lower === '[::1]') ? 'localhost' : lower;
}
function normUrl(raw, label) {
  if (!raw) throw new Error(label + ' is missing');
  const u = new URL(raw);
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') throw new Error(label + ' invalid protocol');
  const db = u.pathname.replace(/^\/+/, '');
  if (!db || /prod/i.test(db)) throw new Error(label + ' invalid/prod db: ' + db);
  return normHost(u.hostname) + ':' + (u.port || '5432') + '/' + db;
}
function normIdentity(raw, label) {
  const m = /^([^:]+):(\d+)\/([^/]+)$/.exec(raw || '');
  if (!m) throw new Error(label + ' must be host:port/db');
  return normHost(m[1]) + ':' + m[2] + '/' + m[3];
}
const src = normUrl(process.env.DATABASE_URL, 'DATABASE_URL');
const dst = normUrl(process.env.RESTORE_DATABASE_URL, 'RESTORE_DATABASE_URL');
const expSrc = normIdentity(process.env.APPROVED_SOURCE_DB_IDENTITY, 'APPROVED_SOURCE_DB_IDENTITY');
const expDst = normIdentity(process.env.APPROVED_RESTORE_DB_IDENTITY, 'APPROVED_RESTORE_DB_IDENTITY');
if (src !== expSrc) throw new Error('DATABASE_URL (' + src + ') !== APPROVED_SOURCE_DB_IDENTITY (' + expSrc + ')');
if (dst !== expDst) throw new Error('RESTORE_DATABASE_URL (' + dst + ') !== APPROVED_RESTORE_DB_IDENTITY (' + expDst + ')');
if (src === dst) throw new Error('Normalized source and restore identities must differ: ' + src);
console.log('Preflight OK:', { src, dst });
"
# 3. Connected-database identity check (run against both URLs before destructive/write drills)
psql "$DATABASE_URL" -Atc "SELECT current_database(), inet_server_addr(), inet_server_port();"
psql "$RESTORE_DATABASE_URL" -Atc "SELECT current_database(), inet_server_addr(), inet_server_port();"
```
- **DNS/Endpoint Limitation:** Distinct hostnames/DNS aliases can resolve to the same physical PostgreSQL cluster; the operator must explicitly approve both `APPROVED_SOURCE_DB_IDENTITY` and `APPROVED_RESTORE_DB_IDENTITY` and abort if `inet_server_addr()` + `inet_server_port()` + `current_database()` match. `DATABASE_URL` (source test/staging DB), `RESTORE_DATABASE_URL` (separate restore target DB), `PGSSLROOTCERT` (when `sslmode=verify-full` uses a custom CA), `ENABLE_WS_MULTIPLAYER`, `VITE_USE_WS_MULTIPLAYER`.
- **Cost / Data Impact:** Local Playwright & Node 26 checks incur $0. PostgreSQL drills must use an existing/approved non-production instance.

### 2. Two-Browser Playwright E2E (Web + Node Server)
- **Process Startup (restart Vite between modes so the app bundle receives the active flag):**
  - **WebSocket Mode:**
    - Terminal 1: `ENABLE_WS_MULTIPLAYER=true PORT=3000 npm run start --workspace=@arcade/server`
    - Terminal 2: `VITE_USE_WS_MULTIPLAYER=true npm run dev --workspace=@arcade/web`
    - Terminal 3: `npx --prefix apps/web playwright install && VITE_USE_WS_MULTIPLAYER=true npx --prefix apps/web playwright test e2e/stage6-ws-multiplayer.spec.ts`
  - **PeerJS Fallback Mode:**
    - Stop the WS Vite server, then start Vite with `VITE_USE_WS_MULTIPLAYER=false npm run dev --workspace=@arcade/web`
    - Run Playwright with `VITE_USE_WS_MULTIPLAYER=false npx --prefix apps/web playwright test e2e/stage6-ws-multiplayer.spec.ts`
    - *Requirement:* PeerJS fallback verification must create and join a room across two browser contexts and complete a real multiplayer move (not merely assert hidden WS controls).

### 3. PostgreSQL Migration & Baseline Verification
- **Fresh Database:**
  - *Before:* Empty database (`drizzle.__drizzle_migrations` and app tables do not exist).
  - *Command:* `npx --workspace=@arcade/db drizzle-kit migrate`
  - *After:* `users`, `sessions`, `games`, `matches`, `match_participants`, `user_progression`, `user_game_stats`, `daily_challenges`, `leaderboard_ratings`, and `drizzle.__drizzle_migrations` exist.
- **Existing Schema Baseline (Non-Destructive):**
  - *Before:* Existing app tables exist without `drizzle.__drizzle_migrations`.
  - *Verify Journal & SHA-256:*
    ```bash
    node -e "console.log(require('./packages/db/drizzle/meta/_journal.json').entries[0].when)"
    shasum -a 256 packages/db/drizzle/0000_living_firebird.sql
    ```
  - *Apply Baseline:* Execute the `CREATE SCHEMA IF NOT EXISTS drizzle`, `CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations`, and `INSERT INTO drizzle.__drizzle_migrations (hash, created_at)` SQL from `packages/db/BASELINE_STRATEGY.md` using `psql "$DATABASE_URL"`.
  - *After:* `SELECT id, hash, created_at FROM drizzle.__drizzle_migrations;` returns the exact verified hash and timestamp (`1796419842812`) with zero data loss.

### 4. Concurrent & Idempotent Match Settlement Drill
- Run against isolated `$DATABASE_URL` only:
  ```bash
  npx tsx -e "
  import assert from 'node:assert/strict';
  import { createDb } from './packages/db/src/index.ts';
  import { PostgresArcadeRepository } from './apps/server/src/repositories/arcade-repository.ts';
  const db = createDb({ connectionString: process.env.DATABASE_URL });
  const repo = new PostgresArcadeRepository(db);
  const createdUserIds: string[] = [];
  const createdMatchIds: string[] = [];
  const tag = 'PgDrill_' + Date.now();
  try {
    const g1 = await repo.createGuestWithRecovery({ username: tag + '_1' });
    const g2 = await repo.createGuestWithRecovery({ username: tag + '_2' });
    createdUserIds.push(g1.profile.id, g2.profile.id);
    const dupId = crypto.randomUUID();
    const m1Id = crypto.randomUUID();
    const m2Id = crypto.randomUUID();
    createdMatchIds.push(dupId, m1Id, m2Id);
    const [d1, d2] = await Promise.all([
      repo.settleCompletedMatch({ matchId: dupId, gameId: 'drop-four', mode: 'online', playerCount: 2, winnerSeat: 0, durationMs: 5000, participants: [{ userId: g1.profile.id, seat: 0, result: 'win', xpEarned: 30 }, { userId: g2.profile.id, seat: 1, result: 'loss', xpEarned: 10 }] }),
      repo.settleCompletedMatch({ matchId: dupId, gameId: 'drop-four', mode: 'online', playerCount: 2, winnerSeat: 0, durationMs: 5000, participants: [{ userId: g1.profile.id, seat: 0, result: 'win', xpEarned: 30 }, { userId: g2.profile.id, seat: 1, result: 'loss', xpEarned: 10 }] }),
    ]);
    assert.strictEqual([d1.settled, d2.settled].filter(Boolean).length, 1, 'Duplicate matchId must settle exactly once');
    const [m1, m2] = await Promise.all([
      repo.settleCompletedMatch({ matchId: m1Id, gameId: 'drop-four', mode: 'online', playerCount: 2, winnerSeat: 0, durationMs: 5000, participants: [{ userId: g1.profile.id, seat: 0, result: 'win', xpEarned: 30 }, { userId: g2.profile.id, seat: 1, result: 'loss', xpEarned: 10 }] }),
      repo.settleCompletedMatch({ matchId: m2Id, gameId: 'memory-match', mode: 'online', playerCount: 2, winnerSeat: 0, durationMs: 5000, participants: [{ userId: g1.profile.id, seat: 0, result: 'win', xpEarned: 30 }, { userId: g2.profile.id, seat: 1, result: 'loss', xpEarned: 10 }] }),
    ]);
    assert.strictEqual(m1.settled && m2.settled, true, 'Both distinct matchIds must settle');
    const p1 = await repo.getProfileById(g1.profile.id);
    assert.strictEqual(p1?.xp, 90, 'Expected 90 XP across 3 settled wins');
    console.log('Concurrent settlement drill PASSED:', { xp: p1?.xp });
  } finally {
    try {
      if (createdMatchIds.length > 0) {
        await db.execute(\`DELETE FROM matches WHERE id IN (\${createdMatchIds.map((id) => \`'\${id}'\`).join(',')})\`);
      }
      if (createdUserIds.length > 0) {
        await db.execute(\`DELETE FROM users WHERE id IN (\${createdUserIds.map((id) => \`'\${id}'\`).join(',')})\`);
      }
    } finally {
      await repo.close();
    }
  }
  "
  ```
- **SQL Verification:**
  ```sql
  SELECT id, game_id, winner_seat FROM matches ORDER BY created_at DESC LIMIT 5;
  SELECT user_id, xp, total_wins, total_losses FROM user_progression ORDER BY updated_at DESC LIMIT 5;
  SELECT user_id, game_id, games_played, wins FROM user_game_stats ORDER BY updated_at DESC LIMIT 5;
  ```

### 5. Backup, Restore & PITR Drills
*(Note: `pg_dump`/`pg_restore` verifies **logical** backup/restore only; `pg_basebackup` + WAL + `recovery_target_time` verifies **physical PITR**.)*
- **Logical Backup & Isolated Restore:**
  ```bash
  pg_dump --format=custom --file=/tmp/arcade_drill.dump "$DATABASE_URL"
  pg_restore --dbname="$RESTORE_DATABASE_URL" --clean --if-exists /tmp/arcade_drill.dump
  psql "$RESTORE_DATABASE_URL" -c "SELECT count(*) FROM matches; SELECT count(*) FROM user_progression;"
  ```
- **Physical Base Backup & PITR (Self-Hosted / Physical-Access Staging Cluster):**
  - *Managed-Provider Limitation:* If the approved database provider does not expose `pg_basebackup` or WAL archive access, physical PITR must be marked **provider-managed / unverified locally** rather than assumed.
  - *Prerequisites:* `wal_level = replica`, `archive_mode = on`, `archive_command = 'test ! -f /var/lib/postgresql/wal_archive/%f && cp %p /var/lib/postgresql/wal_archive/%f'`.
  - *Base Backup & Extraction:*
    ```bash
    pg_basebackup -D /tmp/pg_base_drill -Ft -z -P -X stream
    mkdir -p /tmp/pg_pitr_data && chmod 700 /tmp/pg_pitr_data
    tar -xzf /tmp/pg_base_drill/base.tar.gz -C /tmp/pg_pitr_data
    ```
  - *PITR Target-Time Drill (Isolated Port `5433`):*
    1. Record `TARGET_TS=$(psql "$DATABASE_URL" -Atc "SELECT now();")`, then insert a post-target marker row.
    2. Configure `/tmp/pg_pitr_data/postgresql.auto.conf`:
       `port = 5433`, `restore_command = 'cp /var/lib/postgresql/wal_archive/%f %p'`, `recovery_target_time = '$TARGET_TS'`, `recovery_target_action = 'promote'`.
    3. `touch /tmp/pg_pitr_data/recovery.signal` and start `pg_ctl -D /tmp/pg_pitr_data -l /tmp/pg_pitr.log start`.
    4. Verify pre-target rows exist on port `5433`, post-target marker row is absent, and record elapsed restore duration (RTO) and WAL lag (RPO).
