# Drop Four — 3D-First Product Vision & Studio Positioning

**Status:** Architectural Direction Approved (Conditional — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md))  
**Branch:** `development/react-node-migration`  
**Related Docs:** [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md), [`3D_ART_DIRECTION_GUIDELINES.md`](./3D_ART_DIRECTION_GUIDELINES.md), [`3D_GAME_PORTFOLIO_ROADMAP.md`](../migration/3D_GAME_PORTFOLIO_ROADMAP.md)

---

## 1. Executive Summary

Drop Four is evolving from a lightweight 2D browser arcade into a **3D-first, studio-grade gaming platform**. The React 19 + Node.js (Fastify 5) + PostgreSQL (**18.7 baseline / 19.0 evaluation candidate**) monorepo foundation remains intact, while the game runtime, creative direction, asset pipeline, and multiplayer architecture are elevated to commercial studio standards.

| Pillar | Previous Direction | New 3D-First Direction |
| :--- | :--- | :--- |
| **Core Medium** | Lightweight 2D Canvas / Phaser games | **Genuinely 3D** WebGPU (progressive) / WebGL2 (guaranteed fallback) experiences with PBR materials, lighting, physics, and spatial audio |
| **Visual Identity** | Generic `#12082e` purple-pill arcade, `Fredoka` font, emoji UI | **Tactile Kineticism** — cohesive obsidian/alabaster platform shell framing distinct, individually art-directed 3D game worlds |
| **Asset Standard** | Procedural 2D shapes & bare primitive cubes | Authored **Blender → glTF/GLB** models (Meshopt/Draco + KTX2/BasisU), rigged animations, baked textures |
| **Legacy 2D Policy** | Expand 2D catalog | **Freeze new 2D development.** Keep existing working games playable until approved replacements are tested; preserve all player data |
| **Onboarding** | Guest-first (zero forced signup) | **Preserved:** Instant guest play with seamless upgrade to persistent cloud progression |

---

## 2. Strategic Non-Negotiables

1. **All New Games Are Genuinely 3D:** No new 2D Canvas or Phaser arcade games will be greenlit. Every new title must justify its 3D space through camera work, depth-aware gameplay, physically grounded materials, and spatial feedback.
2. **Respect Legacy Players & Playability:** Existing working games (`drop-four`, `word-hunt`, `ultimate-tic-tac-toe`, `memory-match`, `reflex-rush`, `drift-dash`, `pocket-brawlers`, `sky-hopper-2d`) must remain available until their replacements are successfully developed and tested. Player stats, XP, streaks, and daily completions remain preserved in `@arcade/storage` and PostgreSQL.
3. **Never Force 3D Where It Hurts Gameplay:** Pure 2D spatial-legibility puzzles (e.g., `word-hunt`, `ultimate-tic-tac-toe`) stay 2D as low-maintenance legacy retention hooks rather than being degraded by unnecessary perspective skew.
4. **Visual Target Gate Before Scaling:** One **Visual Direction Board** and one **production-quality visual target** must be approved for the first flagship (**Wave 1A: 3D Drop Four**) before scaling the 3D art pipeline across additional titles.
5. **Zero "Placeholder Shipments":** No bare geometric primitives, T-pose characters, unlit flat colors, or unmixed audio may ship to production. Every title must clear the **17-Point Production Quality Gates** ([`3D_GAME_PRODUCTION_STANDARDS.md`](./3D_GAME_PRODUCTION_STANDARDS.md)).

---

## 3. Platform Experience Architecture

- **Diegetic Hub Presentation:** Replace flat, repetitive 2D gradient cards with an interactive **3D Showcase Stage / Diorama Carousel** (with lightweight 2D fallback for low-power/reduced-motion devices) where hovering or selecting a game previews a live-lit 3D centerpiece, ambient audio cue, and crisp editorial typography (`Space Grotesk` + `Inter` + `JetBrains Mono`).
- **One Brand, Distinct Worlds:** The platform chrome ("Obsidian Studio" `#0B0D10` / `#14171C` / `#1C2028` and "Gallery Alabaster" `#F2F0EC`) stays restrained and architectural while **each game defines its own creative identity, color language, environment, characters, and atmosphere**.
- **Guest-First, Cross-Device Continuity:** Players enter any 3D world immediately without a login wall, while `@arcade/progression` and PostgreSQL seamlessly preserve guest-to-registered progression.

---

## 4. Approved Production Sequence (Summary)

*Detailed per-title verdicts and evaluation criteria live in [`3D_GAME_PORTFOLIO_ROADMAP.md`](../migration/3D_GAME_PORTFOLIO_ROADMAP.md).*

1. **Wave 1A — `3D Drop Four` (Initial Technical & Visual Vertical Slice):**
   - Professionally polished 3D tabletop version of Drop Four.
   - Purpose: validate `@arcade/engine-3d`, the Blender → `.glb` asset pipeline, lighting/materials, camera systems, input/UI integration, and studio production standards.
2. **Wave 1B — `3D Car Football` (First Major Real-Time Multiplayer 3D Game):**
   - Developed *only after* Wave 1A proves the 3D foundation; validates authoritative Node.js WebSocket multiplayer and 3D vehicle/ball physics sync.
3. **Wave 2 — 3D Action Portfolio (Sequential Evaluation):**
   - Evaluate **Pocket Brawlers**, **Drift Dash**, and **3D Obstacle Party Royale** sequentially based on gameplay potential, production complexity, networking requirements, and visual differentiation. Never develop all games simultaneously.
