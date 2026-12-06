# Drop Four — 3D Game Portfolio Audit & Production Roadmap

**Status:** Approved Portfolio Strategy & Wave Order — See [`ARCHITECTURE_DECISION_RECORD.md`](../architecture/ARCHITECTURE_DECISION_RECORD.md)  
**Audited Baseline:** `apps/web/src/lib/gamesRegistry.ts` (9 registered titles)  
**Companion Docs:** [`3D_FIRST_PRODUCT_VISION.md`](../architecture/3D_FIRST_PRODUCT_VISION.md), [`3D_GAME_PRODUCTION_STANDARDS.md`](../architecture/3D_GAME_PRODUCTION_STANDARDS.md)

---

## 1. Honest Audit of All 9 Existing Titles

**Legacy Preservation Rule:** Keep all existing working games available until their approved replacements are successfully developed and tested. **Never delete existing player data or remove functional games prematurely.**

| # | Current Title | Current Tech | Strategic Verdict | Rationale & Player Data Continuity |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`drop-four`** | Vanilla JS Canvas/DOM + PeerJS (`js/engine.js`) | **WAVE 1A: REIMAGINE IN 3D** *(Initial Vertical Slice)* | Keep exact deterministic `7×6` / 4-player ruleset & Daily Drop; elevate into a tactile 3D Tabletop Kinetic Arena (PBR materials, lighting, camera, `.glb` assets). Preserves all legacy wins/streaks/XP. |
| 2 | **`drift-dash`** | 2D Canvas2D (`games/drift-dash`, 990 LOC engine) | **WAVE 2 CANDIDATE: REIMAGINE IN 3D** | Top-down 2D limits speed sensation and sightlines. Evaluate for Wave 2 chase-cam 3D kart racing after Wave 1A/1B prove the foundation. |
| 3 | **`pocket-brawlers`** | 2D Canvas2D (`games/pocket-brawlers`, 1,043 LOC sim) | **WAVE 2 CANDIDATE: REIMAGINE IN 3D / 2.5D** | Fighting games thrive on silhouette clarity, hitstop, and character charisma. Evaluate rigged glTF/GLB 3D/2.5D arena brawler for Wave 2 while preserving frame-data rigor. |
| 4 | **`word-hunt`** | Vanilla JS DOM (`js/games/word-hunt/`) | **KEEP AS LEGACY 2D** | Pointer-swipe letter grids require zero-parallax, pixel-crisp typography. 3D perspective harms touch accuracy. Retain as a low-maintenance daily casual hook. |
| 5 | **`ultimate-tic-tac-toe`** | Vanilla JS DOM (`js/games/ultimate-tic-tac-toe/`) | **KEEP AS LEGACY 2D** | Nested 9×9 boards already carry high cognitive load; 3D perspective obscures active sub-board constraints. Keep cleanly in 2D. |
| 6 | **`memory-match`** | Vanilla JS DOM (`js/games/memory-match/`) | **KEEP AS LEGACY 2D** | 4×4 / 6×4 pattern scanning needs instant flat legibility; full WebGL 3D adds battery drain with zero gameplay upside. |
| 7 | **`reflex-rush`** | Vanilla JS DOM (`js/games/reflex-rush/`) | **REPLACE / RETIRE AFTER REPLACEMENT** | 5-round reaction timer has a trivial autoclicker cheat surface and shallow replayability. Keep playable until a 3D arcade micro-game replaces its slot. |
| 8 | **`sky-hopper-2d`** | Phaser 4.2.1 (`games/sky-hopper-2d/`) | **RETIRE AFTER WAVE 1 LAUNCHES** | Phaser 4 reference prototype with oversaturated endless-hop loop. Keep available until Wave 1 3D titles are live, then retire from public catalog. |
| 9 | **`cube-runner-3d`** | Three.js r187 (`games/cube-runner-3d/`) | **GRADUATE PATTERNS & RETIRE PROTOTYPE** | Useful Three.js lifecycle/disposal reference, but bare primitive cubes violate studio standards. Graduate its adapter patterns into `@arcade/engine-3d`, then retire once Wave 1A ships. |

---

## 2. Approved Production Sequence (Sequential — Never Simultaneous)

Do **not** attempt to develop all games simultaneously. Advance one wave at a time:

### Wave 1A — `3D Drop Four` (Technical & Visual Vertical Slice)
- **Purpose:** Validate `@arcade/engine-3d` (WebGPU + WebGL2 fallback), the Blender → `.glb` → KTX2 asset pipeline, PBR lighting & materials, spring camera systems, input/UI integration, and the 17-Point Production Quality Gates.
- **Visual Gate:** Requires one approved **Visual Direction Board** and one **production-quality visual target** before scaling the art pipeline.
- **Legacy Continuity:** Preserves 100% of existing Drop Four stats, streaks, and UTC Daily Drop data.

### Wave 1B — `3D Car Football` (First Major Real-Time Multiplayer 3D Game)
- **Prerequisite:** Wave 1A (`3D Drop Four`) must prove the 3D foundation first.
- **Scope:** Competitive 2v2 / 3v3 vehicular soccer powered by **authoritative Node.js WebSockets** and Rapier3D physics (evaluating deterministic vs. standard Rapier benchmarks), validating real-time client prediction, reconciliation, and entity interpolation.

### Wave 2 — `3D Action Portfolio` (Sequential Evaluation)
Evaluate **Pocket Brawlers**, **Drift Dash**, and **3D Obstacle Party Royale** one at a time based on:
1. Gameplay potential & fun-factor prototype validation.
2. Production & rigged-asset complexity.
3. Networking requirements (authoritative WebSocket tick rate / rollback / lobby scale).
4. Visual differentiation (distinct world identity under Tactile Kineticism).

---

## 3. Pre-Implementation Gate

All implementation remains **paused** until the 10 pre-implementation validation acceptance criteria in [`ARCHITECTURE_DECISION_RECORD.md`](../architecture/ARCHITECTURE_DECISION_RECORD.md) are reviewed and explicit implementation approval is granted.
