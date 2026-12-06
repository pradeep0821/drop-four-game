# Pre-Implementation Technical Validation Report

**Branch:** `validation/3d-foundation-spikes` (created from `development/react-node-migration`)  
**Date:** 2026-12-05  
**Host Environment:** `darwin arm64` (Apple M2, macOS), `Node.js v24.22.1`, `HeadlessChrome/158.0.0.0`, `Blender 5.3.0`  
**Isolated Spikes Location:** `spikes/` (zero modifications to `apps/`, `packages/`, `games/`, or root `package.json`)

---

## Executive Summary & Architecture Readiness

| # | Validation Criterion | Status | Summary |
| :-: | :--- | :---: | :--- |
| **1** | **WebGPU Rendering** | **PASS** | `three@0.187.0` `WebGPURenderer` initialized cleanly on Chrome 158 (`Apple M2`) with TSL `NodeMaterial`, PMREM IBL, 3-point shadows, `RenderPipeline`, and `0.37 ms` avg frame time (`0` errors). |
| **2** | **WebGL2 Fallback** | **PASS (Forced); PARTIAL (Auto)** | Explicitly forced `forceWebGL: true` rendered identical TSL materials, shadows, and `.glb` with `0` errors (`14.065 ms` avg incl. shader compile, `1.2 ms` P95 warm). Automatic fallback on non-WebGPU browsers (Safari/Firefox/mobile) not tested on separate hardware. |
| **3** | **Rapier Physics Determinism** | **PARTIAL** | Benchmarked `@dimforge/rapier3d-compat@0.21.0` vs `@dimforge/rapier3d-deterministic-compat@0.21.0` (`152.45 ms` vs `177.79 ms` for 3,600 steps; `4.1 MB` vs `4.2 MB`; bit-identical `stateHash` on `darwin arm64`). Cross-OS (`x86_64` Linux/Windows) determinism **not yet tested**. |
| **4** | **Mobile Graphics Performance** | **NOT TESTED** | No physical mid-tier iOS/Android hardware or mobile thermal harness available in this local session. |
| **5** | **GLB Asset Pipeline** | **PARTIAL** | Blender `5.3.0` → `glTF-Transform v4.5.1` (`--compress meshopt`: `30.78 KB` → `9.9 KB`, 67.8% reduction) → `gltf-validator@2.0.0-dev.3.10` (`0` errors, `0` warnings) → Chrome `GLTFLoader` **PASS**. **KTX2** transcoding **not tested** (`toktx`/`ktx` CLI not installed locally). |
| **6** | **Memory & GPU Resource Disposal** | **PASS (Allocation); PARTIAL (Context Loss)** | Baseline-relative 10-cycle mount/unmount test yielded **`geometries: +0, textures: +0`** on both WebGPU and WebGL2. Simulated `webglcontextlost` recovery handler not yet exercised in browser harness. |
| **7** | **Real Multiplayer Synchronization** | **PASS (Local Lab)** | Fastify `5.12.8` + `@fastify/websocket` + `ws` + `zod` 30 Hz authoritative server under simulated `120ms RTT ±10ms + 3% packet loss` delivered 59/60 inputs, rejected invalid payload via Zod, and restored `lastSeq: 59` via HMAC `reconnectToken`. |
| **8** | **PostgreSQL 18/19 & Backup Recovery** | **NOT TESTED** | No local `docker`, `psql`, or `pg_dump` binary installed; live PG 18.7 vs 19.0 `drizzle-kit` introspection, `sslmode=verify-full`, and `pg_dump` vs `pg_basebackup`/PITR drills remain unverified. |
| **9** | **Hostinger VPS Networking** | **NOT TESTED** | No paid VPS provisioned (prohibited without explicit approval); live regional RTT, Nginx/Caddy WSS concurrency, and firewall verification pending. |
| **10** | **Deployment Portability & Node 26** | **PARTIAL** | Verified on `Node.js v24.22.1` locally; **Node.js 26 Active LTS** and Docker multi-host portability not yet tested locally (`node 26` and `docker` not installed). |

### Readiness Verdict
**Ready for Wave 1A (`3D Drop Four`) vertical-slice implementation**, *provided* that:
1. Wave 1A targets single-player / turn-based WebSocket play (does **not** depend on real-time Rapier determinism or PG 19.0 yet).
2. `ktx` (`KTX-Software`) is installed before authoring textured `.glb` assets in Wave 1A.
3. Live PostgreSQL (`18.7` vs `19.0`), Hostinger VPS, Node 26 LTS, and physical mobile FPS benchmarks are completed before **Wave 1B (`3D Car Football`)** begins.

---

## Detailed Experiment Reports

### Experiment 1 & 2 & 6 — Three.js WebGPU, Forced WebGL2 & GPU Resource Disposal
- **What Was Tested:** `WebGPURenderer` (auto WebGPU + `forceWebGL: true`), TSL `MeshPhysicalNodeMaterial` (`mix`, `oscSine`, `time`), `RoomEnvironment` PMREM IBL, 3-point lighting with shadows, `RenderPipeline` (`pass()`), `GLTFLoader` + `MeshoptDecoder` loading `optimized-token.glb`, and 10-cycle baseline-relative `dispose()`.
- **Exact Package Versions:** `three@^0.187.0` (`REVISION: "187"`).
- **Hardware & Browser:** Apple M2 (`darwin arm64`), `HeadlessChrome/158.0.0.0` (`--enable-unsafe-webgpu`).
- **Methodology:** `spikes/three-renderer/run-chrome.mjs` served `index.html` + `spike.mjs`, rendered 60 frames per backend, then ran 10 create/render/dispose cycles comparing `renderer.info.memory` to pre-cycle baseline.
- **Measured Results:**
  - **WebGPU (`autoBackend`):** `actualBackend: "WebGPU"`, `glbLoaded: true`, `avgFrameMs: 0.37`, `p95FrameMs: 0.2`, `drawCalls: 128`, `triangles: 4021`, `disposalDelta: { geometries: 0, textures: 0 }`, `errors: []`.
  - **Forced WebGL2 (`forceWebGL: true`):** `actualBackend: "WebGL2"`, `glbLoaded: true`, `avgFrameMs: 14.065` (skewed by frame-1 shader compilation), `p95FrameMs: 1.2` warm, `drawCalls: 160`, `triangles: 3964`, `disposalDelta: { geometries: 0, textures: 0 }`, `errors: []`.
- **Errors & Limitations:** Automatic fallback on non-WebGPU browsers (Safari/Firefox/older Android) and `webglcontextlost` recovery were not tested here.
- **Recommended Config:** `three/webgpu` + `three/tsl` wrapped in `@arcade/engine-3d` with `ACESFilmicToneMapping`, explicit `.dispose()`, and CI checks running both `forceWebGL: false` and `forceWebGL: true`.

### Experiment 3 — Rapier3D Standard vs. Deterministic Benchmark
- **What Was Tested:** Identical 24-body rigid-body simulation (spheres + cuboids + periodic impulses) over `3,600` fixed `1/60s` steps with seeded Mulberry32 PRNG.
- **Exact Package Versions:** `@dimforge/rapier3d-compat@0.21.0` (`4.1 MB` `rapier.mjs`), `@dimforge/rapier3d-deterministic-compat@0.21.0` (`4.2 MB` `rapier.mjs`).
- **Hardware & Runtime:** Apple M2 (`darwin arm64`), `Node.js v24.22.1`.
- **Measured Results:**
  - **Standard (`0.21.0`):** `152.45 ms` total (`0.042 ms` avg step, `0.0755 ms` P95, `0.1168 ms` P99), `stateHash: 6bdecc3992e7d8fbe2ada8ad0c54223c5582eae0a0a7604377c347c4b7a44f80`, `repeatRunMatch: true`.
  - **Deterministic (`0.21.0`):** `177.79 ms` total (`0.0492 ms` avg step, `0.0925 ms` P95, `0.1171 ms` P99; `+16.6%` CPU vs standard), identical `stateHash: 6bdecc3992e7d8fbe2ada8ad0c54223c5582eae0a0a7604377c347c4b7a44f80`, `repeatRunMatch: true`, `crossBuildHashMatch: true`.
- **Limitations & Remaining Risk:** Only `darwin arm64` tested; cross-OS (`Linux x86_64` / `Windows` / `Android`) determinism remains unverified until CI runs on x86_64.

### Experiment 5 — Blender to GLB Asset Pipeline
- **What Was Tested:** Headless Blender Python script (`spikes/asset-pipeline/make_asset.py`) authoring beveled PBR `DropFourToken` + `StudioPedestal` with keyframed drop animation → `gltf-transform optimize --compress meshopt` → `gltf-validator`.
- **Exact Versions:** `Blender 5.3.0`, `@gltf-transform/cli` (`glTF-Transform v4.5.1`), `gltf-validator` (`2.0.0-dev.3.10`).
- **Measured Results:** `raw-token.glb` (`30.78 KB`) → `optimized-token.glb` (`9.9 KB`, 67.8% reduction; 700 vertices, 872 triangles, 2 draw calls, 1 animation). `gltf-validator`: `numErrors: 0, numWarnings: 0` (2 info notices for `EXT_meshopt_compression`).
- **Limitations:** `toktx`/`ktx` CLI is not installed locally, so KTX2 (`ETC1S`/`UASTC`) texture transcoding remains **NOT TESTED**.

### Experiment 7 — Authoritative WebSocket Multiplayer Spike
- **What Was Tested:** Fastify 5 + `@fastify/websocket` 30 Hz authoritative loop with Zod input validation, sequence monotonicity, simulated `120ms RTT ±10ms + 3% packet loss`, and HMAC `reconnectToken` rejoin.
- **Exact Versions:** `fastify@^5.12.8`, `@fastify/websocket`, `ws`, `zod@^4.6.7`, `Node.js v24.22.1`.
- **Measured Results:** `59/60` inputs delivered (`1` dropped), `37` snapshots received, `zodRejectedInvalidInput: true`, abrupt socket termination recovered cleanly (`reconnected: true`, `restoredLastSeq: 59`).

### Criteria 4, 8, 9, 10 — Untested / Partially Tested Items
- **Criterion 4 (Mobile FPS):** Not tested (no physical mobile device in headless CLI loop).
- **Criterion 8 (PostgreSQL 18.7 vs 19.0 & Backups):** Not tested (`docker`, `psql`, `pg_dump` absent locally).
- **Criterion 9 (Hostinger VPS Networking):** Not tested (no paid VPS provisioned).
- **Criterion 10 (Node 26 LTS & Docker Portability):** Partially tested (`Node v24.22.1` verified; `Node 26 Active LTS` and Docker untested).
