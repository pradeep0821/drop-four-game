# Wave 1A Implementation Plan — `3D Drop Four` Vertical Slice

**Status:** Proposed Final Plan — **Awaiting Explicit User Approval to Begin**  
**Branch Target:** `development/react-node-migration` (do NOT merge `validation/3d-foundation-spikes`)  
**Prerequisite:** [`VALIDATION_REPORT.md`](../architecture/VALIDATION_REPORT.md) & [`ARCHITECTURE_DECISION_RECORD.md`](../architecture/ARCHITECTURE_DECISION_RECORD.md)

---

## 1. Wave 1A Objectives

Build **`3D Drop Four`** as the studio's first production-grade 3D vertical slice to prove:
1. `@arcade/engine-3d` (Imperative Three.js r187+ `WebGPURenderer` + TSL + forced WebGL2 parity + baseline-relative disposal).
2. Blender → `.glb` → `gltf-transform` (Meshopt + KTX2) → `gltf-validator` asset pipeline (requires installing `KTX-Software` / `toktx` first).
3. **Tactile Kineticism** Visual Direction Board & 1 production-quality visual target (Obsidian Studio shell + bespoke tournament tabletop walnut/brass/acrylic board).
4. Deterministic rules reuse (`js/engine.js` / shared pure rules engine) + existing player stats, streaks, and UTC Daily Drop preservation.
5. Turn-based authoritative WebSocket / PeerJS room support + 17-Point Production Quality Gates.

---

## 2. Sequenced Implementation Phases

### Phase A — Visual Target & Tooling Prep (Gate 0)
1. Install `KTX-Software` (`toktx`) locally and verify KTX2 (`ETC1S` albedo + `UASTC` ORM/normal) end-to-end.
2. Author and approve **1 Visual Direction Board** and **1 production-quality vertical-slice render** for *3D Drop Four* (camera angle, 60-30-10 tabletop color script, 3-point lighting + PMREM IBL).

### Phase B — `@arcade/engine-3d` Shared Package
1. Scaffold `packages/engine-3d` with strict React 19 isolation (`mount(canvas)`, `resize()`, `destroy()`).
2. Implement `createRenderer()` wrapper (`WebGPURenderer` auto + `forceWebGL` toggle for CI), TSL material helpers, `RenderPipeline` post-processing, `PMREMGenerator` IBL rig, `GLTFLoader` (Meshopt + KTX2), quality-tier detection + DRS, and baseline-relative disposal audit helper.
3. Add spatial WebAudio (`PannerNode` HRTF) + Master/SFX/Music gain bus controller.

### Phase C — `games/drop-four-3d` & Blender Assets
1. Author tournament board, column rail, and beveled player tokens in Blender → export `.glb` → `gltf-transform` (Meshopt + KTX2) → `gltf-validator` (`0` errors) + `assets-manifest.json`.
2. Implement spring-damped orbit/action camera, physically grounded token drop/bounce (using standard `@dimforge/rapier3d-compat` or deterministic cosmetic curve—no cross-OS Rapier determinism needed for turn-based board state), win-line spotlight/rack-release animation, and Reduced Motion toggle.
3. Connect existing deterministic Drop Four rules, AI, UTC Daily Drop, and `@arcade/storage` progression so **zero legacy player data is lost**.

### Phase D — Verification & 17-Point Quality Gate Sign-Off
1. Run automated unit tests (`> 80%` rules coverage), 10-cycle baseline-relative GPU disposal test, and WebGPU + forced WebGL2 visual parity checks.
2. Benchmark on Desktop High/Mid and real Mobile-Mid devices against measurable tier FPS budgets before retiring `cube-runner-3d` demo or starting **Wave 1B (`3D Car Football`)**.
