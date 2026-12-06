# Stage 8.3 — Production Cutover Preflight Plan *(Planning Only — Not Authorized)*

## 1. Production Readiness Checklist

| Area | Requirement | Status | Notes / Missing Information |
| :--- | :--- | :--- | :--- |
| **Hosting / Runtime** | Node.js 26 LTS (`v26.14.0` verified locally), `systemd`/container supervisor, `SIGTERM` graceful shutdown | `NOT CONFIGURED` | Production host/VPS not yet provisioned |
| **Database** | PostgreSQL 18.7, `sslmode=verify-full`, `PGSSLROOTCERT`/`DATABASE_CA_CERT`, `drizzle-kit migrate` / baseline | `NOT CONFIGURED` | Production PG 18.7 & CA cert not yet provisioned |
| **Secrets** | `SESSION_SECRET_KID`, `CURRENT`/`PREVIOUS` signing keys, `DATABASE_URL` | `NOT CONFIGURED` | Production secrets not yet generated/stored |
| **Networking** | HTTPS reverse proxy, explicit `TRUST_PROXY` IP/CIDR allowlist, WS upgrade routing (with WS flags `false`) | `NOT CONFIGURED` | Domain, TLS cert, and proxy IPs not yet provisioned |
| **Backups** | Pre-cutover `pg_dump`, WAL/PITR retention, restore ownership | `NOT CONFIGURED` | Local PG 18.7 drills `READY`; prod backup target pending |
| **Deployment** | Immutable `@arcade/server` + `@arcade/web` artifacts (`ENABLE_WS_MULTIPLAYER=false`, `VITE_USE_WS_MULTIPLAYER=false`), `/api/v1/health` | `READY` | Artifact build & rollback drill verified in Stage 8.2 |
| **Observability** | `pino` JSON redaction (`READY`), Sentry/OpenTelemetry + alerts | `NOT CONFIGURED` | External APM/alerting accounts not provisioned |
| **Frontend / PWA** | Production API routing, Vite PWA `dist/sw.js` + `dist/manifest.webmanifest`, 404/legal pages | `READY` | Verified in Stage 8.2 (`shell-pwa.spec.ts`) |
| **Security** | `HttpOnly; SameSite=Lax` cookie, `arcade_csrf`, `Origin`/`Sec-Fetch-Site`, rate limits | `READY` | Verified in `@arcade/server` (`15/15`) |

## 2. Controlled Cutover Sequence (With Stop/Go Gates)
1. **Confirm Production Infrastructure & Ownership** (*Gate:* host, PG 18.7, domain, and on-call owner confirmed).
2. **Verify Secrets, TLS, Proxy & DB Config** (*Gate:* `sslmode=verify-full` + `TRUST_PROXY` allowlist validated; `ENABLE_WS_MULTIPLAYER=false`, `VITE_USE_WS_MULTIPLAYER=false`).
3. **Take & Verify Pre-Cutover Backup** (*Gate:* `pg_dump --format=custom` completed and checksummed).
4. **Apply Reviewed DB Migrations** (*Gate:* `drizzle-kit migrate` or `BASELINE_STRATEGY.md` baseline verified).
5. **Deploy Immutable Release (`WS=false`)** (*Gate:* `GET /api/v1/health` → `200`, static/PWA assets served).
6. **Production Smoke Verification** (*Gate:* guest session, progression sync, and representative game launch pass).
7. **Monitor Stability & Rollback Triggers** (*Triggers:* 5xx > 1%, `/api/v1/health` failure, DB pool errors, or auth/CSRF regressions).
8. **Separate Approval Gate** before Stage 8.4 WebSocket canary.

## 3. Rollback Distinctions
- **Application Artifact Rollback:** Restore previous immutable release artifact and restart `@arcade/server` + static origin.
- **Database Migration Recovery:** Forward-only expand-and-contract policy; no destructive down-migrations.
- **PITR Recovery:** Non-instant and non-lossless (transactions after `recovery_target_time` are excluded); requires operator target-time approval.

## 4. Authorization Boundary
This plan does **not** authorize infrastructure provisioning, DNS/TLS changes, secret creation, DB migrations, production deployment, WS activation, or legacy file deletion.

---

## 5. Hostinger Business Web Hosting Compatibility Matrix

| Area | Status | Notes / Configuration Required |
| :--- | :--- | :--- |
| 1. Node.js 24.x runtime | `COMPATIBLE` | Node `v24.22.1` verified (`13/13` build/typecheck, `19/19` test tasks) |
| 2. npm workspace monorepo build | `COMPATIBLE` | `npm install && npm run build` from repo root |
| 3. Frontend static deployment | `COMPATIBLE` | `apps/web/dist/` + `apps/web/public/.htaccess` |
| 4. Fastify HTTP API deployment | `COMPATIBLE WITH CONFIGURATION` | Entry: `apps/server/dist/index.js`; `ENABLE_WS_MULTIPLAYER=false` |
| 5. External PostgreSQL TLS (`5432`) | `COMPATIBLE WITH CONFIGURATION` | Requires external PG 18.7 provider + `PGSSLROOTCERT`/`DATABASE_CA_CERT` |
| 6. Sessions, CSRF, Origin & `TRUST_PROXY` | `COMPATIBLE WITH CONFIGURATION` | Set `TRUST_PROXY` to Hostinger proxy IP/CIDR (requires dashboard/header confirmation) |
| 7. PWA manifest, SW, cache & SPA routing | `COMPATIBLE` | Vite PWA `dist/sw.js` + `.htaccess` SPA fallback |
| 8. Graceful shutdown & restart | `COMPATIBLE` | `app.close()` handles `SIGTERM`/`SIGINT` |
| 9. 120s request limit & background work | `COMPATIBLE` | All REST endpoints complete in < 1s; no background workers needed |
| 10. WebSocket multiplayer | `NOT COMPATIBLE` | Inbound WebSockets unsupported on this plan; keep `ENABLE_WS_MULTIPLAYER=false` & `VITE_USE_WS_MULTIPLAYER=false` |
| 10b. PeerJS fallback (`0.peerjs.com`) | `COMPATIBLE` | Browser-to-browser WebRTC + `0.peerjs.com` signaling; independent of Hostinger |
| 11. Shared CPU/RAM & 1-process limit | `REQUIRES VERIFICATION` | Monitor memory/CPU under real traffic after cutover |

## 6. Hostinger Deployment Plan (Requires User Confirmation of Dashboard Settings)
- **Repo Root / Build Command:** `/` -> `npm install && npm run build` (with `VITE_USE_WS_MULTIPLAYER=false`).
- **Frontend Output:** `apps/web/dist/` (includes `.htaccess`, `404.html`, `privacy.html`, `terms.html`, `sw.js`, `manifest.webmanifest`).
- **Node.js Entry File:** `apps/server/dist/index.js` (Node 24.x).
- **Required Env Vars:** `NODE_ENV=production`, `PORT` (Hostinger-assigned), `ENABLE_WS_MULTIPLAYER=false`, `DATABASE_URL`, `PGSSLROOTCERT` (or `DATABASE_CA_CERT`), `SESSION_SECRET_KID`, `SESSION_SECRET_CURRENT`, `CORS_ORIGIN`, `TRUST_PROXY`.
- **Health Check:** `GET /api/v1/health` → `200 OK`.

## 7. Hostinger Node 24 Rehearsal Evidence (Non-Production)
- **Runtime:** Node `v24.22.1`, `PORT=3124`, `ENABLE_WS_MULTIPLAYER=false`, `VITE_USE_WS_MULTIPLAYER=false`.
- **Verified Artifacts:** `apps/server/dist/index.js` (`1009 B`), `apps/web/dist/{.htaccess, 404.html, privacy.html, terms.html, sw.js, manifest.webmanifest}`.
- **Endpoints & Graceful Shutdown:** `GET /api/v1/health` → `200`, `POST /api/v1/guest/session` → `200`, `SIGTERM` graceful shutdown exit `0` (`HOSTINGER_NODE24_REHEARSAL: health=200 guest=200`).
- **Unresolved Dashboard Settings (User Confirmation Required):** Exact Hostinger `PORT`, reverse-proxy IP/CIDR for `TRUST_PROXY`, static document root, and external PostgreSQL 18.7 `DATABASE_URL` + CA cert.

## 8. Hostinger Deployment & Rollback Runbook (Verified Settings vs. Dashboard-Pending)
- **Verified Repo Settings:**
  - Node.js: `24.x` (`v24.22.1` verified: `13/13` build/typecheck, `19/19` test tasks).
  - App Root: `/` | Build: `npm install && npm run build` (`VITE_USE_WS_MULTIPLAYER=false`).
  - Entry File: `apps/server/dist/index.js` | Frontend Output: `apps/web/dist/` (includes `.htaccess`, `sw.js`, `manifest.webmanifest`, `404.html`, `privacy.html`, `terms.html`).
  - TLS `verify-full`: Verified in `@arcade/db:test` (`3/3` real `pg` TLS); external prod PG endpoint `NOT TESTED`.
  - PWA & Routing: Verified in `shell-pwa.spec.ts` (`1/1` passed: nested routes, offline SW, theme/reduced-motion).
- **Dashboard-Pending (User Confirmation Required):**
  - Hostinger-assigned `PORT`, reverse-proxy IP/CIDR for `TRUST_PROXY`, static document root, and external PostgreSQL 18.7 `DATABASE_URL` + CA cert.
- **Rollback:** Restore previous immutable `apps/server/dist` + `apps/web/dist` release, restart Node 24 process with `ENABLE_WS_MULTIPLAYER=false`, and verify `GET /api/v1/health` → `200`.

---

## 9. Account-Owner Production Deployment Authorization Checklist

### A. Hostinger Dashboard Confirmation (Account Owner)
- [ ] **Node.js Version Selector:** Set to `24.x` (matches verified `v24.22.1`).
- [ ] **Application Root & Entry File:** `/` and `apps/server/dist/index.js`.
- [ ] **Static Document Root:** Confirm Hostinger target directory for `apps/web/dist/` (including `.htaccess`).
- [ ] **Assigned `PORT` & `TRUST_PROXY`:** Confirm Hostinger-assigned `PORT` and reverse-proxy IP/CIDR allowlist.
- [ ] **Environment Variables:** Set `NODE_ENV=production`, `ENABLE_WS_MULTIPLAYER=false`, `CORS_ORIGIN`.

### B. External PostgreSQL 18.7 Provider Confirmation
- [ ] **Endpoint & Credentials:** Confirm host, port (`5432`), database name, and username (stored in Hostinger env, never committed).
- [ ] **TLS & CA:** Set `PGSSLROOTCERT` or `DATABASE_CA_CERT` (`sslmode=verify-full`).
- [ ] **Backups & Migration:** Confirm provider backup/PITR retention and run `drizzle-kit migrate` (or `BASELINE_STRATEGY.md` baseline) after pre-cutover `pg_dump`.

### C. Security & Monitoring
- [ ] **Required:** `SESSION_SECRET_KID` + `SESSION_SECRET_CURRENT` (min 32 chars), `pino` log redaction, `/api/v1/health` uptime check.
- [ ] **Optional / Post-Cutover:** Sentry DSN / OpenTelemetry exporter & alert thresholds.

### D. Final Go / No-Go Gate
| Gate | Required Evidence | Status |
| :--- | :--- | :--- |
| Hosting config verified | Dashboard `PORT`, `TRUST_PROXY`, Node `24.x`, doc root confirmed | Pending Owner |
| External PG TLS verified | `sslmode=verify-full` + CA handshake against prod/staging PG | Pending Owner |
| Production secrets set | `SESSION_SECRET_*` & `DATABASE_URL` configured in Hostinger | Pending Owner |
| Pre-cutover backup verified | `pg_dump` completed & checksummed | Pending Owner |
| Immutable release ready | `apps/server/dist` + `apps/web/dist` built (`VITE_USE_WS_MULTIPLAYER=false`) | `READY` |
| Rollback & WS flags | Rollback artifact ready; `ENABLE_WS_MULTIPLAYER=false`, `VITE_USE_WS_MULTIPLAYER=false` | `READY` |

---

## 10. Confirmed Hostinger Deployment Settings
- **Domain:** `plentiful-royalblue-camel-04.hostingersite.com`
- **Git Repo / Branch:** `pradeep0821/drop-four-game` / `development/react-node-migration`
- **Node.js:** `24.x` | **Package Manager:** `npm` | **Root:** `./` | **Build:** `npm run build` | **Output:** `apps/web/dist`
- **Frontend Static Root:** `/home/u424793741/domains/buildrivo.com/public_html`
- **Port & Host:** `PORT` from `process.env.PORT`, bind `0.0.0.0`
- **Proxy Trust:** Hostinger does not publish a fixed proxy CIDR list; use `TRUST_HOSTINGER_PROXY=true` (`trustProxy: 1`, requires small targeted update to `apps/server/src/app.ts` / `env.ts` when authorized) only when direct origin access is blocked.
- **Still Needed:** External PostgreSQL 18.7 `DATABASE_URL` + CA cert (`PGSSLROOTCERT` / `DATABASE_CA_CERT`) and production `SESSION_SECRET_*` values.
