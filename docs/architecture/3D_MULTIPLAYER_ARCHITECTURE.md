# 3D Multiplayer, Infrastructure & Database Architecture

**Status:** Conditional Architecture — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md)  
**Integrates With:** [`BACKEND_ARCHITECTURE.md`](./BACKEND_ARCHITECTURE.md), [`OPEN_ARCHITECTURE_DECISIONS.md`](../migration/OPEN_ARCHITECTURE_DECISIONS.md)

---

## 1. Hosting & Infrastructure Evaluation (Hostinger VPS vs. Managed PostgreSQL & Deployment Topologies)

Hostinger Business Web Hosting does **not** support inbound WebSockets or persistent multi-worker daemons ([`OPEN_ARCHITECTURE_DECISIONS.md`](../migration/OPEN_ARCHITECTURE_DECISIONS.md)). **Hostinger VPS (KVM)** is approved as a **candidate for initial backend and multiplayer infrastructure**, not as a final production commitment.

### Infrastructure & Database Topology Comparison

| Dimension | Hostinger VPS (Co-located Node + PG) | Hostinger VPS (Node) + Managed PG (Neon / Supabase / RDS) | Cloud PaaS / Dedicated Compute + Managed PG |
| :--- | :--- | :--- | :--- |
| **Regional Latency** | `< 1 ms` localhost/Unix-socket DB RTT; single-region VPS | `2–15 ms` DB RTT if same region; cross-region spikes if mispaired | Multi-region edge/read-replicas available |
| **WebSocket Concurrency** | High on Node.js (`ws` scales to thousands of connections per vCPU; 1 Gbps port) | Same WS concurrency on VPS; DB connection pooling required (PgBouncer/Neon pooler) | Horizontal autoscaling behind sticky-session LB |
| **Bandwidth** | Generous bundled KVM quotas (`4 TB`–`32 TB`/mo across KVM 1–8) | VPS bandwidth for WS + separate managed DB egress/transfer quotas | Metered cloud egress (higher cost at scale) |
| **CPU & RAM** | Fixed KVM tiers (e.g., KVM 2: `2 vCPU, 8 GB RAM`; KVM 4: `4 vCPU, 16 GB RAM`) shared by Node + PG | Dedicated VPS CPU/RAM for Node.js physics/WS; DB compute isolated | Elastic scaling; pay-per-usage or reserved nodes |
| **Automated Backups** | Weekly automated VPS backups + 1 manual snapshot (or custom `pg_dump`/WAL scripts) | **Daily automated backups + Point-in-Time Recovery (PITR)** built-in | Built-in PITR, cross-region snapshots |
| **Monitoring** | Hostinger hPanel usage graphs (CPU/RAM/network) + DIY Prometheus/Grafana/healthchecks | Managed DB query/connection/IOPS dashboards + VPS monitoring | Full managed observability suite |
| **Disaster Recovery** | Single-node SPOF unless manual standby/off-site WAL shipping is configured | **Managed HA/failover**; rapid compute replacement (Neon serverless / Supabase dedicated) | Multi-AZ automatic failover |
| **Scaling Options** | Vertical KVM tier upgrade; manual migration for multi-node | Independent DB + stateless/room-sharded Node scaling | Full horizontal autoscaling |
| **Operational Overhead** | **High (unmanaged):** DIY OS patching, firewall, PG tuning, backups | **Balanced:** DIY Node VPS + zero-ops managed PG | **Low ops**, highest monthly cost |

### Security & Topology Mandate
- **Private & Secure DB Connections:** All production database connections must remain **private and securely configured** — loopback/Docker private network or private VPC preferring **`sslmode=verify-full`** where certificate and hostname verification are supported, strong credentials, and zero public unencrypted PostgreSQL port `5432` exposure.
- **Node.js Runtime & Deployment Portability:** Prefer **Node.js 26 Active LTS** for backend/multiplayer production while evaluating **Node.js 24** compatibility. Package `apps/server` and `packages/db` via standard Docker/Node artifacts and environment variables (`DATABASE_URL`, `REDIS_URL`, `PORT`) so migrating between Hostinger VPS and any cloud/managed provider requires zero application code rewrites.

---

## 2. Database Decision: PostgreSQL 18.7 Baseline vs. PostgreSQL 19.0 Candidate

PostgreSQL remains the preferred relational database. We explicitly remove any lock-in to PostgreSQL 17:
- **Conservative Production Baseline:** **PostgreSQL 18.7** (PG 18 released Sept 2025 with async I/O, native `uuidv7()`, virtual generated columns, and mature ecosystem/driver support).
- **Latest-Major Evaluation Candidate:** **PostgreSQL 19.0** (PG 19 released Nov 2026 with parallel autovacuum and sequence logical replication).

### Pre-Selection Compatibility Evaluation Required
Before locking the production major version between **18.7** and **19.0**, evaluate:
1. **Driver & ORM Compatibility:** Verify `pg` (`node-postgres`) / `postgres.js` and **`drizzle-orm` + `drizzle-kit`** schema introspection/migrations against both 18.7 and 19.0 (new PG major versions occasionally introduce `drizzle-kit push` catalog introspection quirks).
2. **Hosting Availability:** Confirm exact major version availability on chosen managed PostgreSQL providers (Neon, Supabase, RDS) or official Docker/apt packages on Hostinger VPS.
3. **Backup & Recovery Separation:** Validate **logical backups (`pg_dump` / `pg_restore`)** separately from **physical base backups (`pg_basebackup`) and WAL/PITR recovery** before locking production DR procedures.

---

## 3. Transport Strategy: Authoritative WebSockets First

For initial competitive multiplayer, **prioritize an authoritative Node.js WebSocket server (`@fastify/websocket` / `ws`)**. **Treat WebRTC (`DataChannel`) strictly as an optional future optimization**, not a mandatory second networking system.

| Dimension | Authoritative Node.js WebSockets (`ws` / `@fastify/websocket`) — **Primary** | WebRTC `DataChannel` — **Optional Future Optimization** |
| :--- | :--- | :--- |
| **Protocol** | TCP (RFC 6455 over TLS/WSS on port 443) | UDP (SCTP over DTLS/ICE) |
| **NAT / Firewall** | **Zero friction** (works behind corporate/mobile NATs without TURN) | Requires STUN + paid TURN relay fallback for symmetric NATs |
| **Fastify 5 Integration** | **Native** via `@fastify/websocket` | Requires separate UDP server + WS signaling plane |
| **Bandwidth & Latency** | Compact binary `ArrayBuffer` frames (`DataView` / quantized `Int16`) minimize TCP overhead | Eliminates TCP Head-of-Line blocking for 60 Hz twitch streams |
| **Initial Verdict** | **Build first** for Wave 1A (*3D Drop Four*) and Wave 1B (*3D Car Football*) | **Evaluate later** only if telemetry proves TCP HoL stalls degrade Wave 1B/Wave 2 gameplay |

---

## 4. Synchronization Models by 3D Genre

| Genre | Examples | Authoritative Model | Key Mechanics |
| :--- | :--- | :--- | :--- |
| **Turn-Based 3D** | *3D Drop Four* (Wave 1A) | **Event-Driven Server State (`ws`)** | Server validates `{ col, requestId }` idempotently on `7×6` board; 3D disc physics, bounce, and camera run 100% locally on `move_accepted`. |
| **3D Racing & Car Football** | *3D Car Football* (Wave 1B), *Drift Dash 3D* (Wave 2) | **Authoritative Server Physics (30–60 Hz `ws` binary) + Client Prediction + Reconciliation + Entity Interpolation** | Shared Rapier3D physics runs locally for responsive steering; client reconciles on `lastProcessedInputSeq` with smooth exponential error decay; remote entities interpolate `~100ms` in the past. |
| **3D Arena Fighting** | *Pocket Brawlers 3D* (Wave 2) | **60 Hz Server-Authoritative OR Deterministic Rollback** | Server-authoritative 60 Hz with 2–3 tick jitter buffer by default; fixed-point rollback only if 1v1 frame-data testing proves it superior. |
| **3D Party / Obstacle** | *3D Obstacle Party Royale* (Wave 2) | **Authoritative Server Snapshots (20–30 Hz) + Deterministic Obstacle Timelines + Lag Compensation** | Moving hazards derive transforms from `obstacleState(serverTime)`; server maintains a `~1000ms` hitbox history buffer for fair grab/hit validation. |

---

## 5. Matchmaking, Lobbies, Reconnection & Anti-Cheat

- **Expanding-Window SBMM:** Tickets `{ playerId, gameId, mode, mmr, region, enqueuedAt }` start at `±50 MMR`, widening `±50` every `5s` up to `±400`.
- **Lobby State Machine:** `WAITING → COUNTDOWN → IN_GAME → FINISHED → CLOSED` (idle TTL `30m`, finished TTL `15m`).
- **Reconnection:** HMAC-signed `reconnectToken` per seat (`60–120s` grace for turn-based; `15–30s` bot-puppet takeover for real-time).
- **Anti-Cheat:** **Input-only upstream**—clients send inputs (`steer`, `jump`, `col`), never world coordinates, damage, or XP. Enforce `seq` monotonicity, leaky-bucket `dt` limits, and Zod validation.
- **PostgreSQL vs. Valkey (Redis):** Never write 60 Hz 3D transforms to PostgreSQL; live match state stays in Node.js RAM. Add Valkey only when scaling to multiple Node worker processes (Pub/Sub) or `> 500` matchmaking queue ops/sec.
