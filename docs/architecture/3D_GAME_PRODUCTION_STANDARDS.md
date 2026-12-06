# 3D Game Production Standards & Quality Gates

**Status:** Approved Studio Standard — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md)  
**Companion Docs:** [`3D_ART_DIRECTION_GUIDELINES.md`](./3D_ART_DIRECTION_GUIDELINES.md), [`3D_PERFORMANCE_STANDARDS.md`](./3D_PERFORMANCE_STANDARDS.md)

---

## 1. Mandatory Game Design Document (GDD) Template

Before any 3D prototype enters production, the game lead must submit a concise GDD covering:

1. **Identity & Fantasy:** Working title, 1-sentence player fantasy, target session length (`1.5–4 min` arcade sweet spot).
2. **Core Loop & Rules:** Input → Action → Feedback → Reward loop, win/loss/draw rules, tiebreakers, and deterministic simulation boundary (`packages/game-sdk` / pure `engine.ts`).
3. **3D Justification:** Why 3D makes this game measurably better than 2D (camera, depth physics, verticality, spatial readability).
4. **World & Visual Script:** Visual Direction Board, bespoke 60-30-10 color script, arena/level layout, lighting mood, and camera rig behavior.
5. **Controls & Accessibility:** Desktop keyboard/mouse, mobile touch layout (`>= 44×44px` targets), gamepad mapping, colorblind & reduced-motion support.
6. **Multiplayer & Progression:** Sync model (turn-based, authoritative WebSocket server, or deterministic rollback), AI/bot backfill rules, XP/achievement hooks, daily seeded mode.
7. **Asset & Performance Budget:** Target `.glb` count, max draw calls, max triangles, and target tier FPS.

---

## 2. 17-Point Production Quality Gates

**No 3D title or major release ships to production without passing all 17 gates:**

| # | Gate | Verification Criteria |
| :-: | :--- | :--- |
| **1** | **GDD & Core Loop Sign-Off** | Approved GDD with clear rules, <4 min session pacing, and progression hooks. |
| **2** | **Approved Art Direction** | Locked Visual Direction Board, distinct world color script, lighting mood, camera framing, and vertical-slice sign-off. |
| **3** | **Original Rigged glTF/GLB Assets** | Exported `.glb` with Meshopt/Draco + KTX2 textures, ORM packing, `gltf-validator` = 0 errors, LODs where needed. |
| **4** | **Finished Animations** | Complete state machine (`Idle`, `Move`, `Action`, `Hit`, `Victory/Defeat`) with smooth crossfades—zero T-poses or foot sliding. |
| **5** | **Game Feel ("Juice")** | Spring-damped camera, controlled trauma/hitstop, particle bursts, input buffering/coyote time, responsive UI micro-feedback. |
| **6** | **Audio & Mixing** | Spatial SFX coverage, adaptive looping music stems, and working Master / SFX / Music mute & volume persistence. |
| **7** | **Deterministic Core & Unit Tests** | Pure simulation decoupled from Three.js rendering with `> 80%` unit test coverage on rules, scoring, and edge cases. |
| **8** | **Multiplayer & Netcode QA** | Tested under simulated `120ms RTT + 3% packet loss`; verified reconnect tokens, tab-background recovery, and bot backfill/forfeit. |
| **9** | **FPS & Memory Benchmarks** | Meets measurable tier FPS targets (`60 FPS` Desktop, `>= 45 FPS target / 30 FPS floor` Mobile-Mid, `>= 30 FPS` Low-End) in [`3D_PERFORMANCE_STANDARDS.md`](./3D_PERFORMANCE_STANDARDS.md) on **both WebGPU and forced WebGL2**. |
| **10** | **Asset Budget & Disposal** | Initial game bundle `< 5 MB` compressed; **baseline-relative** GPU geometry/material/texture/RT disposal verified across 10 mount/unmount cycles. |
| **11** | **Context Loss & Error Recovery** | Verified `webglcontextlost` / `webglcontextrestored` (and WebGPU `device.lost`) recovery + React `GameErrorBoundary` fallback. |
| **12** | **Cross-Browser & Input Parity** | Verified on Chrome, Safari (macOS & iOS), Firefox, Edge; full parity across keyboard/mouse, touch controls, and gamepad. |
| **13** | **Accessibility (A11y)** | Colorblind-safe shape/icon redundancy, Reduced Motion toggle (disables shake/FOV kicks), `>= 44×44px` touch targets, legible HUD scaling. |
| **14** | **Security & Anti-Cheat** | Server-authoritative score/match validation for ranked/daily play, Zod payload validation, rate limiting, XSS-safe handles. |
| **15** | **Asset Licensing & Provenance** | Every model, texture, HDRI, font, and audio file logged in `assets-manifest.json` with verified commercial/CC0 license. |
| **16** | **Hub, Progression & Daily Sync** | Verified XP awards, achievements, UTC daily challenge seeding, and `@arcade/storage` + PostgreSQL (`18.7`/`19.0`) sync. |
| **17** | **Privacy, Legal & PWA Compliance** | Offline/graceful degradation verified, zero PII in telemetry/logs, and `privacy.html` / `terms.html` compliance checked. |

---

## 3. Pre-Implementation Technical Validation Acceptance Criteria

*Full sign-off gates required before scaling implementation are consolidated in [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md#6-technical-validation-required-before-implementation).*
