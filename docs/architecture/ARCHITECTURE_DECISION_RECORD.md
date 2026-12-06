# Architecture Decision Record — Drop Four 3D-First Platform Pivot

**Status:** Architecture Direction Approved (Implementation **PAUSED** Pending Explicit Approval)  
**Branch:** `development/react-node-migration`  
**Date:** 2026-12-05  
**Scope:** Master decision record consolidating approved architecture, conditional approvals, deferred choices, rejected alternatives, risks, and mandatory pre-implementation validation criteria.

---

## 1. Approved Decisions

| ID | Area | Decision |
| :-: | :--- | :--- |
| **ADR-01** | **3D Runtime Core** | **Imperative Three.js** (r187 research baseline; verify latest stable compatible release at implementation time) + **`WebGPURenderer`** + **TSL** node-based materials/shaders + **WebGL2 fallback** + **Rapier3D** physics inside an independent monorepo package **`@arcade/engine-3d`**. |
| **ADR-02** | **React 19 Shell Isolation** | 3D simulation loops, physics, and scene graphs live imperatively outside React's reconciler; React 19 (`apps/web`) renders only HUD/shell UI subscribed to throttled Zustand slices. |
| **ADR-03** | **Creative Direction** | **"Tactile Kineticism"** overarching platform identity (Obsidian Studio `#0B0D10` / `#14171C` / `#1C2028`, Alabaster `#F2F0EC`, `Space Grotesk` / `Inter` / `JetBrains Mono`, ACESFilmic + PMREM IBL + 3-point lighting, spring cameras, HRTF spatial audio), with **bespoke per-game world identity, color language, characters, and atmosphere**. |
| **ADR-04** | **Production Order** | Sequential waves (never simultaneous): **Wave 1A: `3D Drop Four`** (technical & visual vertical slice) → **Wave 1B: `3D Car Football`** (first major real-time 3D multiplayer title) → **Wave 2: Sequential Evaluation** of *Pocket Brawlers*, *Drift Dash*, and *3D Obstacle Party Royale*. |
| **ADR-05** | **Legacy Continuity** | Keep all existing functional games playable until approved replacements are built and tested. **Never** delete existing player data (`@arcade/storage` / PostgreSQL) or remove working games prematurely. |
| **ADR-06** | **Authoritative Multiplayer First** | Prioritize an **authoritative Node.js WebSocket server (`@fastify/websocket` / `ws`)** for initial competitive multiplayer. |
| **ADR-07** | **Database Family & Security** | **PostgreSQL** remains the primary relational database (removing PG 17 lock-in). All production DB connections must remain **private and securely configured** (prefer **`sslmode=verify-full`** where certificate and hostname verification are supported, private network/loopback, zero public port `5432` exposure). |
| **ADR-08** | **Asset Pipeline** | Blender → Khronos glTF 2.0 (`.glb`) → `gltf-transform` (Meshopt + KTX2/BasisU) → `gltf-validator` + `assets-manifest.json` provenance. |
| **ADR-09** | **Node.js Runtime** | Prefer **Node.js 26 Active LTS** for backend/multiplayer production, while evaluating **Node.js 24** compatibility (e.g., for Hostinger or transitional environments). |

---

## 2. Conditional Approvals

| ID | Subject | Condition Required Before Finalization |
| :-: | :--- | :--- |
| **COND-01** | **`@dimforge/rapier3d-deterministic-compat` (`0.21.0`)** | Approved **as a candidate** for deterministic multiplayer simulations (e.g., Wave 1B). Must first benchmark deterministic vs. standard (`@dimforge/rapier3d-compat`) builds, document performance/size deltas, and prove cross-device determinism. Do **not** force deterministic physics on games that do not benefit from it. |
| **COND-02** | **Three.js `WebGPURenderer` & TSL** | Approved **behind a clear renderer abstraction**. Because `WebGPURenderer` is still documented as experimental, the complete asset, TSL material, and post-processing (`RenderPipeline`) pipeline must be tested independently on **WebGL2**. |
| **COND-03** | **Wave 1A Visual Scaling** | Scaling the 3D art pipeline beyond Wave 1A requires **one approved Visual Direction Board** and **one production-quality visual target** for `3D Drop Four`. |
| **COND-04** | **Hostinger VPS (KVM)** | Approved **as a candidate for initial backend and multiplayer**, not a final production commitment. Must complete topology comparison against Managed PostgreSQL (Neon/Supabase/RDS), backup/DR, latency, and portability before production lock-in. |
| **COND-05** | **PostgreSQL Version (`18.7` vs `19.0`)** | **PostgreSQL 18.7** is the conservative production baseline; **PostgreSQL 19.0** is the latest-major-version evaluation candidate. Final choice is conditioned on `pg`/`postgres.js`, `drizzle-orm`/`drizzle-kit` introspection, hosting, and migration compatibility testing. |

---

## 3. Deferred Decisions

1. **WebRTC `DataChannel` (`geckos.io` / `node-datachannel`) + TURN Infrastructure:** Deferred as an **optional optimization**—revisit only if Wave 1B/Wave 2 telemetry shows TCP Head-of-Line blocking on `ws` degrades real-time gameplay.
2. **Valkey / Redis Layer:** Deferred until horizontal multi-worker Node.js scaling (cross-process Pub/Sub) or `> 500` matchmaking queue ops/sec justifies it.
3. **Wave 2 Title Ordering:** Exact sequencing among *Pocket Brawlers 3D*, *Drift Dash 3D*, and *3D Obstacle Party Royale* is deferred until Wave 1A and Wave 1B validate engine, asset, and WebSocket multiplayer velocity.
4. **Final Production Hosting Provider:** Final commitment between co-located Hostinger VPS, Hostinger VPS + Managed PG, or Cloud PaaS + Managed PG is deferred until load/latency/DR benchmarks complete.

---

## 4. Rejected Alternatives

| Alternative | Reason Rejected |
| :--- | :--- |
| **React Three Fiber (`@react-three/fiber` v9) as primary game runtime** | Couples 60 Hz 3D action loops to React's reconciler and StrictMode lifecycle; WebGPU/TSL ecosystem addons lag imperative Three.js. *(Allowed only if ever needed for static UI-driven configurators.)* |
| **Babylon.js / PlayCanvas as primary runtime** | Higher migration churn away from verified `three@^0.187.0` workspace baseline and smaller shared TS/React monorepo ecosystem alignment. |
| **Raw GLSL (`ShaderMaterial` / `onBeforeCompile`)** | Incompatible with `WebGPURenderer` and its internal `WebGLBackend`; breaks single-codebase WebGPU/WebGL2 portability. |
| **Hostinger Business Web Hosting for Real-Time Multiplayer** | Confirmed unsupported for inbound WebSockets and persistent multi-worker daemons. |
| **Dual Mandatory Networking (`ws` + WebRTC) for Wave 1** | Unnecessary operational/NAT/TURN complexity before authoritative WebSockets are proven insufficient. |
| **PostgreSQL 17 Lock-In** | Superseded by PostgreSQL 18.7 baseline and 19.0 candidate without technical justification for staying on 17. |
| **Forcing 3D onto Pure 2D Puzzle Titles (`word-hunt`, `ultimate-tic-tac-toe`, `memory-match`)** | Perspective skew degrades letter/grid legibility and touch precision while draining mobile battery. |
| **Simultaneous Multi-Game 3D Development** | Splits art, physics, and netcode validation across unverified pipelines; sequential Wave 1A → 1B → 2 reduces risk. |

---

## 5. Remaining Risks

1. **Experimental `WebGPURenderer` Regressions:** Edge-case rendering or post-processing discrepancies between WebGPU (WGSL) and WebGL2 (GLSL 3.00 es) across Safari, Firefox, Chrome, and mobile GPUs.
2. **WASM Physics Determinism Drift:** Subtle floating-point or browser WASM SIMD differences if object creation order, fixed timesteps, or PRNG seeding are violated.
3. **Mobile Thermal & VRAM Exhaustion:** Oversized textures or un-disposed GPU buffers causing Safari/Android tab crashes (`webglcontextlost`).
4. **Unmanaged VPS Operations (Hostinger KVM):** Single-node SPOF, manual OS/PG security patching, and weekly-only default backups unless automated off-site `pg_dump`/WAL shipping or Managed PG is configured.
5. **Drizzle-Kit Introspection on PG 19.0:** Brand-new major PG releases can expose schema-introspection edge cases in ORM migration tools.

---

## 6. Technical Validation Required Before Implementation

Every item below has concrete pass/fail acceptance criteria that must be satisfied in spikes/validation gates before full production scaling:

| # | Validation Domain | Acceptance Criteria (Pass / Fail) |
| :-: | :--- | :--- |
| **1** | **WebGPU Rendering** | `WebGPURenderer` initializes cleanly (`await renderer.init()`) via automatic backend selection on supported browsers; ACESFilmic tone mapping, PMREM IBL, 3-point shadows, and TSL `RenderPipeline` post-processing render with zero console/validation errors. |
| **2** | **WebGL2 Fallback** | Tested via **both automatic fallback** (when WebGPU is unavailable) and **explicitly forced WebGL2**; renders the `.glb` asset, TSL material, shadow, and post-processing suite with zero shader compilation errors and verified **functional and visual parity** (rather than pixel-identical rendering) against WebGPU. |
| **3** | **Rapier Physics Determinism** | Benchmark comparing `@dimforge/rapier3d-deterministic-compat` vs. `@dimforge/rapier3d-compat` using **identical simulation inputs** (recording step `ms`, WASM KB, heap). Validate **complete cross-platform simulation determinism** (bit-identical state hashes across distinct CPU/OS targets over fixed-timestep scripted runs with controlled PRNG and deterministic entity/event ordering). |
| **4** | **Mobile Graphics Performance** | Measurable FPS targets met per tier: **Desktop High** `>= 60 FPS` (`<= 16.6ms`, P95 `<= 18ms`), **Desktop Mid** `>= 60 FPS` (`<= 16.6ms`), **Mobile Mid** `>= 45 FPS` target / `>= 30 FPS` floor (`<= 33.3ms`), **Low-End WebGL2** `>= 30 FPS` (`<= 33.3ms`), within draw-call, triangle, and VRAM budgets with DRS active. |
| **5** | **GLB Asset Pipeline** | Sample Blender-exported `.glb` with ORM packing, Meshopt compression, and KTX2 (ETC1S/UASTC) textures passes `gltf-validator` with **0 errors**, loads lazily in `@arcade/engine-3d`, and logs full provenance in `assets-manifest.json`. |
| **6** | **Memory & GPU Resource Disposal** | Automated 10-cycle mount/unmount test confirms **baseline-relative** GPU resource measurements (`renderer.info.memory.geometries` and `textures` return to pre-mount baseline delta `<= +1` internal cache entry, no unbounded growth); `webglcontextlost` / `webglcontextrestored` recovers cleanly without app crash. |
| **7** | **Real Multiplayer Synchronization** | Authoritative Node.js WebSocket server (`@fastify/websocket`) tested under simulated `120ms RTT + 3% packet loss` maintains smooth client prediction/reconciliation/interpolation, enforces Zod input-only validation, and recovers cleanly via HMAC `reconnectToken`. |
| **8** | **PostgreSQL Connectivity & Backup Recovery** | Verified `pg` + `drizzle-orm` + `drizzle-kit` migrations on **PG 18.7** (and evaluated on **PG 19.0**) preferring **`sslmode=verify-full`** where supported; separately validate **logical backups (`pg_dump`/`pg_restore`)** and **physical base backup (`pg_basebackup`) + WAL/PITR recovery** drills. |
| **9** | **Hostinger VPS Networking** | Verified WSS (`wss://` on port 443 via Nginx/Caddy reverse proxy) sustained concurrency, keepalive/ping stability, firewall rules (blocking public `5432`), and measured regional RTT from target player regions. |
| **10** | **Deployment Portability** | `apps/server` + `packages/db` run cleanly on **Node.js 26 Active LTS** (and evaluated on **Node.js 24**) from standard Docker/Node artifacts configured solely via env vars (`DATABASE_URL`, `PORT`, `CORS_ORIGIN`), proving zero vendor lock-in. |

---

## 7. Pre-Implementation Validation Outcome

Local isolated spikes on `validation/3d-foundation-spikes` (see [`VALIDATION_REPORT.md`](./VALIDATION_REPORT.md)) verified Three.js r187 `WebGPURenderer` + forced `WebGL2` parity, baseline-relative GPU disposal (`+0` geometries / `+0` textures over 10 cycles), Blender `5.3.0` → Meshopt `.glb` (`0` validator errors), Rapier `0.21.0` standard vs deterministic parity on `darwin arm64`, and Fastify 5 + WebSocket + Zod sync under simulated `120ms RTT + 3% packet loss`.

**Remaining Open Validation Gates (Before Wave 1B / Production Lock-In):**
- Install `KTX-Software` (`toktx`) and verify KTX2 texture transcoding.
- Cross-OS (`x86_64` Linux/Windows vs `arm64`) Rapier determinism CI check.
- Physical Mobile-Mid FPS/thermal benchmarks.
- Live PostgreSQL `18.7` vs `19.0` (`sslmode=verify-full`, `drizzle-kit` migrations, `pg_dump` vs `pg_basebackup`/PITR), Node 26 LTS, and Hostinger VPS networking benchmarks.

**Next Gate:** Review [`VALIDATION_REPORT.md`](./VALIDATION_REPORT.md) and [`WAVE_1A_IMPLEMENTATION_PLAN.md`](../migration/WAVE_1A_IMPLEMENTATION_PLAN.md) and grant explicit approval before Wave 1A begins.
