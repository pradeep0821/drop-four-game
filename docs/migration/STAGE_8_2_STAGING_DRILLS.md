# Stage 8.2 — Staging Deployment & Recovery Drills Evidence

## 1. Local Staging Topology
- **Runtime:** Node.js `v26.14.0` (`@arcade/server` `apps/server/dist/index.js` on `127.0.0.1:3000`).
- **Frontend:** `@arcade/web` `vite preview` (`apps/web/dist/` on `127.0.0.1:4173`) with `ENABLE_WS_MULTIPLAYER=false` and `VITE_USE_WS_MULTIPLAYER=false` (defaults).
- **Database:** Local disposable PostgreSQL `18.7` (`127.0.0.1:5432/arcade_test` and `127.0.0.1:5432/arcade_restore`).
- **Difference from Production:** Local staging uses `DATABASE_SSL_MODE=disable` on loopback rather than managed/production TLS CA certificates and external reverse-proxy HTTPS.

## 2. Evidence Matrix

| Requirement | Test Performed | Environment | Result | Measured Result | Remaining Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Node 26 server startup & health | `GET /api/v1/health` + `POST /api/v1/guest/session` on `v26.14.0` | Local staging | PASS | `200`, `200` | Deploy to prod host |
| Full Playwright staging suite | `stage5-games`, `shell-pwa`, `legacy-bridge`, `stage7-refs` | Local staging | PASS | `5/5` (`12.7s`) | Run prod smoke after 8.3 |
| Two-browser WS & PeerJS E2E | `stage6-transport-e2e` (`3/3`), `stage6-peerjs-e2e` (`1/1`) | Local + `0.peerjs.com` | PASS | `3/3`, `1/1` | Canary in 8.4 |
| PG 18.7 migrations & baseline | `drizzle-kit migrate` + `arcade_restore` baseline (`15` tables) | Local PG 18.7 | PASS | `1` migration row | Run against prod DB in 8.3 |
| Logical backup & restore | `pg_dump` -> `pg_restore --clean --if-exists` | Local PG 18.7 | PASS | `15` tables parity | Automate prod schedule |
| Physical PITR drill | `pg_basebackup` + `recovery_target_time` on `:5433` | Local PG 18.7 | PASS | `PITR_RTO_SECONDS=3` | Verify prod/managed PITR |
| Node 24 & 26 build/test matrix | `npm run build && typecheck && test` on `v24.22.1` & `v26.14.0` | Local | PASS | `13/13`, `19/19` | None |
| Restored DB app connectivity | `@arcade/server` on `v26.14.0` connected to `arcade_restore` (`/health`, `/guest/session`) | Local PG 18.7 | PASS | `200`, `200` (`1s`) | None |
| Reverse proxy & HTTPS | External reverse proxy + prod TLS certs | Prod-like | NOT TESTED | Pending prod proxy | Verify in 8.3 |

## 3. Five-Game Regression Evidence

| Game | Test File & Title | Launch | Interaction Exercised | Modes Tested | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Drop Four** | `stage5-games.spec.ts` (`plays vs AI, Pass & Play, and Daily Drop`); `stage6-transport-e2e.spec.ts` | Yes | AI move, Pass & Play, Daily Drop, 2-browser WS move sync | Single-player + WS Multiplayer | PASS |
| **Reflex Rush** | `legacy-bridge.spec.ts` (`mounts, cleans up cleanly, and relaunches all 4 legacy games`) | Yes | Legacy bridge mount, cleanup, relaunch | Single-player | PASS |
| **Word Hunt** | `legacy-bridge.spec.ts` (`mounts, cleans up cleanly, and relaunches all 4 legacy games`) | Yes | Legacy bridge mount, cleanup, relaunch | Single-player | PASS |
| **Memory Match Duel** | `legacy-bridge.spec.ts`, `stage6-transport-e2e.spec.ts`, `stage6-peerjs-e2e.spec.ts` | Yes | Legacy mount/relaunch, 2-browser WS card flips + chat, PeerJS `0.peerjs.com` room create/join | Single-player + WS + PeerJS | PASS |
| **Ultimate Tic Tac Toe** | `legacy-bridge.spec.ts`, `stage6-transport-e2e.spec.ts` | Yes | Legacy mount/relaunch, 2-browser WS `X`/`O` moves + chat | Single-player + WS Multiplayer | PASS |

## 4. Immutable Release Rollback Drill
- **Artifact:** `rel-v1.tgz` (`apps/server/dist` + `apps/web/dist`).
- **Simulation:** `rel-v2` failed health check (`000` on `:3099`), restored `rel-v1` on `:3001` (`ENABLE_WS_MULTIPLAYER=false`, `arcade_restore`), verified `GET /api/v1/health` → `200` in `1s` (`ROLLBACK_DRILL: failed_v2=000 restored_v1=200 elapsed_s=1`, exit code `0`).
