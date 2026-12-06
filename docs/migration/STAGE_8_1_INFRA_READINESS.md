# Stage 8.1 — Production Infrastructure & Security Readiness

## 1. Runtime & Process Management
- **Runtime:** Node.js 26 Active LTS (`v26.14.0` verified locally; `v24.22.1` retained).
- **Process:** `node apps/server/dist/index.js` behind a process supervisor (`systemd` or container orchestrator) with `SIGTERM`/`SIGINT` graceful shutdown (`app.close()` -> `roomManager?.shutdown()` + `repo.close()`).
- **Health Check:** `GET /api/v1/health` (`200 OK`).

## 2. PostgreSQL 18.7 & TLS
- **Engine:** PostgreSQL 18.7 (`sslmode=verify-full` enforced in production via `PGSSLROOTCERT` or `DATABASE_CA_CERT`; conflicting `connectionString` SSL params stripped).
- **CA Rotation:** Stage new CA alongside old CA in PEM bundle during overlap window, then remove old CA after server reload.
- **Migrations:** `npx --workspace=@arcade/db drizzle-kit migrate` for fresh DBs; `packages/db/BASELINE_STRATEGY.md` for existing DBs.

## 3. Reverse Proxy, Secrets & Security
- **Reverse Proxy:** Terminate HTTPS at reverse proxy; sanitize/append `X-Forwarded-For` / `X-Forwarded-Proto`; configure explicit `TRUST_PROXY` IP/CIDR allowlist (never `/0` or `true`).
- **Session & Recovery:** `SESSION_SECRET_KID` + `CURRENT`/`PREVIOUS` key rotation; `HttpOnly; SameSite=Lax` `arcade_sid` cookie + `arcade_csrf` double-submit + `Origin`/`Sec-Fetch-Site` validation; `R-...` recovery tokens; `pino` log redaction.
- **Multiplayer Flags:** `ENABLE_WS_MULTIPLAYER=false` and `VITE_USE_WS_MULTIPLAYER=false` remain default.

## 4. Database Protection (Backup & PITR)
- **Logical Backups:** Daily `pg_dump --format=custom` encrypted at rest with restricted access; 30-day retention.
- **Physical PITR:** `wal_level=replica`, `archive_mode=on`, continuous WAL archiving + base backups (or provider-managed equivalent); target **RPO ≤ 5 min**, **RTO ≤ 30 min** (local PG 18.7 drill measured `3s` RTO).

## 5. Monitoring & Operations
- **Logs:** Structured `pino` JSON logs with secret/cookie/token redaction.
- **APM / Errors:** Sentry + OpenTelemetry (or equivalent) — **not yet provisioned** (requires operator account/approval).
- **Alerts:** 5xx rate > 1%, `/api/v1/health` failure, DB pool exhaustion, and WS abnormal close spike.

## 6. External Provisioning Required (Not Executed)
- Production VPS / container host, managed or self-hosted PostgreSQL 18.7, TLS/DNS certificates, production `SESSION_SECRET` / `DATABASE_URL`, and Sentry/OTel accounts.

## 7. Acceptance Evidence Matrix

| Requirement | Evidence / Test | Result | Environment | Remaining Action |
| :--- | :--- | :--- | :--- | :--- |
| Node.js 26 LTS compatibility | `npm run build && typecheck && test` on `v26.14.0` (`13/13`, `19/19`) | PASS | Local | Deploy Node 26 runtime in prod |
| Graceful shutdown & WS close | `rooms.test.ts` (`1001` close, no partial XP) | PASS | Local | Verify `systemd`/container `SIGTERM` in staging |
| `SESSION_SECRET_KID` rotation | Node 26 `signSessionToken`/`verifySessionToken` (`k1`->`k2`->retire `k1`) | PASS | Local | Provision prod secrets |
| `TRUST_PROXY` IP/CIDR allowlist | `app.test.ts` (`/0` rejected, valid CIDR accepted) | PASS | Local | Set prod proxy IP/CIDR |
| PG 18.7 TLS (`verify-full`) | `packages/db/src/index.test.ts` (`3/3` real `pg` TLS) | PASS | Local | Provision prod PG 18.7 + CA |
| Logical `pg_dump`/`pg_restore` | `arcade_test` -> `arcade_restore` (`15` tables, `1` migration) | PASS | Local PG 18.7 | Automate prod/staging schedule |
| Physical PITR drill | `pg_basebackup` + `recovery_target_time` (`PITR_RTO_SECONDS=3`) | PASS | Local PG 18.7 | Verify prod/managed PITR |
| Sentry / OpenTelemetry & Alerts | Documented in Section 5 | NOT TESTED | Prod (Unprovisioned) | Provision accounts & DSNs |
