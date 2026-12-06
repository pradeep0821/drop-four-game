# Drop Four — 3D Creative & Art Direction Guidelines ("Tactile Kineticism")

**Status:** Approved Creative Direction (with Per-Game Differentiation Gate) — See [`ARCHITECTURE_DECISION_RECORD.md`](./ARCHITECTURE_DECISION_RECORD.md)  
**Companion Docs:** [`3D_FIRST_PRODUCT_VISION.md`](./3D_FIRST_PRODUCT_VISION.md), [`3D_ASSET_PIPELINE.md`](./3D_ASSET_PIPELINE.md)

---

## 1. Brand Identity & Design Philosophy

Drop Four's overarching platform creative direction is **Tactile Kineticism**: the precision of industrial hardware, architectural scale models, and tournament tabletop design fused with kinetic arcade energy.

- **Cohesive Platform, Distinct Game Worlds:** The Obsidian Studio platform shell frames every experience with consistent typography, lighting discipline, and UI polish, **but each game must establish its own creative identity, color language, environment, characters, and atmosphere**. The platform must feel like one premium studio brand without making every game look identical.
- **Pre-Scale Visual Gate:** Require **one Visual Direction Board** and **one production-quality visual target** for the first flagship game (**Wave 1A: 3D Drop Four**) before scaling the art pipeline to Wave 1B or Wave 2.
- **Anti-Patterns Explicitly Banned:**
  - Generic `#12082e` neon-purple gradients and pill-shaped toy dashboards.
  - Default `Fredoka` bubble typography or emoji-driven UI badges.
  - Bare primitive-geometry characters (`BoxGeometry` / `SphereGeometry` placeholders) in any shipped release.
  - Unmotivated bloom/glow ("rainbow soup") that obscures gameplay silhouettes.

---

## 2. Color System & Contrast Discipline

### Platform Shell Tokens (Shared Chrome)
| Token | Hex | Role |
| :--- | :--- | :--- |
| `--surface-void` | `#0B0D10` | Primary backdrop, stage void, deep framing |
| `--surface-obsidian` | `#14171C` | Elevated panels, modal drawers, HUD backplates (`rgba(20, 23, 28, 0.78)` + blur) |
| `--surface-graphite` | `#1C2028` | Interactive containers, subtle `1px solid rgba(255,255,255,0.08)` hairlines |
| `--text-alabaster` | `#F2F0EC` | Primary editorial & HUD text (warm off-white to avoid harsh `#FFFFFF` halation) |
| `--text-slate` | `#9CA3AF` | Secondary metadata, hints, captions |
| `--accent-kinetic` | `#FF5A36` | Primary CTA, active selection, live competition |
| `--accent-telemetry` | `#00D2B8` | Ready states, verified sync, daily challenge active |
| `--accent-gold` | `#EAB308` | Rank badges, podium, championship accents |

### Per-Game World Color Language (60-30-10)
Each 3D title authors its own bespoke **3-tier color script** (e.g., warm walnut/anodized brass for *3D Drop Four* vs. sun-bleached stadium concrete/turf/cobalt-amber teams for *3D Car Football*):
- **60% Environment Grounds:** Low-to-mid saturation architectural or natural surfaces so characters and objectives pop effortlessly.
- **30% Structural Accents:** Mid-saturation arena framing, track barriers, and props defining the game's unique atmosphere.
- **10% High-Chroma Gameplay Signals:** Saturated team colors, projectiles, boost pads, and hazards—reserved strictly for interactive/competitive elements and paired with shape/icon redundancy for colorblind accessibility.

---

## 3. Typography & Editorial Hierarchy

| Role | Font Family | Usage |
| :--- | :--- | :--- |
| **Display / World Titles** | `Space Grotesk` (600–700, tight tracking `-0.02em`) | Game titles, round announcements, podium headers |
| **UI / Body** | `Inter` (400–600) | Menus, settings, matchmaking, tooltips |
| **Telemetry / Timers / Scores** | `JetBrains Mono` (`tabular-nums`) | Lap timers, ping/FPS, MMR deltas, countdowns (zero layout jitter) |

---

## 4. 3D Environment, Character, Material & Lighting Standards

### Material & Surface Language
- **PBR Metallic-Roughness Only:** Every authored surface uses calibrated roughness (`0.15` polished acrylic/lacquer to `0.85` raw stone/matte rubber) and packed **ORM** (Occlusion/Roughness/Metallic) maps.
- **Silhouette & Micro-Bevels:** Hard-surface props and arenas must feature chamfered/beveled edges (`>= 2–3mm` equivalent) to catch specular rim highlights—never razor-sharp 90° CG edges.
- **Character & Vehicle Design Philosophy:** Stylized, readable proportions (exaggerated silhouettes, clear head/limb/chassis separation at camera distance) with **custom rigged glTF/GLB skeletons**, expressive idle/locomotion/impact animations, and zero floating geometric primitives.

### Lighting & Tone Mapping Standard
- **Tone Mapping:** `THREE.ACESFilmicToneMapping` with calibrated exposure (`1.0`–`1.15`) and `SRGBColorSpace` output.
- **Image-Based Lighting (IBL):** Pre-filtered environment maps via `PMREMGenerator` for believable metallic reflections and ambient fill.
- **Three-Point Studio Rig (Baseline):**
  1. **Key Light** (directional, shadow-casting on Desktop/Mobile-Mid, tuned to the game's mood).
  2. **Ambient Fill / Hemisphere Light** (sky-to-ground bounce contrast).
  3. **Rim / Backlight** to carve moving characters, tokens, and vehicles cleanly off the background.
- **Grounding:** Contact shadows (soft shadow maps on high/mid tiers; baked blob/contact decals on low-end WebGL2) so no object ever appears to float.

---

## 5. Camera Direction & Animation Principles

### Camera Standards
- **Spring-Damped Follow & Look-Ahead:** Never hard-parent a camera to a moving physics body. Use critically damped springs for position/target smoothing plus velocity-based look-ahead.
- **Dynamic FOV & Framing:** Subtle FOV widening (`+4°` to `+8°`) during nitro boosts or high-speed dashes; controlled trauma/shake (`<= 150ms` decay) on heavy impacts with a user **Reduced Motion** toggle that disables camera shake.
- **Collision Prevention:** Third-person cameras must run raycast/sphere-cast spring-arm checks against arena geometry so walls never occlude the player.

### Animation & Game Feel ("Juice")
- **State Machine Discipline:** Every character/vehicle exposes clean transitions (`Idle` ↔ `Move` ↔ `Action/Attack` ↔ `Hit/Stun` ↔ `Victory/Defeat`) with `0.1s`–`0.2s` crossfades—no foot sliding or T-poses.
- **Anticipation, Hitstop & Follow-Through:** Pair decisive actions (disc drops, tackles, strikes, jumps) with brief wind-up, `30–60ms` hitstop on heavy impacts, squash-and-stretch or suspension compression, and directional particle bursts.

---

## 6. Spatial Audio & UI System

- **Spatial WebAudio (`PannerNode` HRTF):** 3D positional sound sources for engines, ball impacts, footsteps, token clacks, and arena hazards, routed through **Master / SFX / Music / UI** gain buses with user mute & volume persistence.
- **Adaptive Stems:** Layered music (Menu / Ambient → Active Match → Final 30s / Sudden Death) with seamless beat-synced crossfades.
- **Diegetic Edge-Anchored HUD:** Keep `>= 85%` of the viewport unobstructed during active 3D play. Anchor scores, timers, and abilities to screen edges using translucent obsidian backplates (`rgba(20, 23, 28, 0.72)`), `tabular-nums`, and minimum `44×44px` touch targets on mobile.
