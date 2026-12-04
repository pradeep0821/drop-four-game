# Pocket Brawlers — Game Design Document (GDD)

**Platform**: Drop Four / Buildrivo Games Arcade (Frontend-Only Static PWA)  
**Genre**: 2D Side-View Competitive Arcade Fighting Game  
**Tagline**: *Easy to enter. Difficult to master. Impossible to forget.*

---

## 1. Core Match Format
- **Format**: 1v1 Best-of-Three Rounds (first to 2 round wins).
- **Round Timer**: Configurable (`45s`, `60s` default, `90s`, or `Infinite` in Training).
- **Win Conditions**:
  - **KO**: Reduce opponent HP to `0` → instant KO slow-motion + dramatic finish.
  - **Time Over**: Player with higher remaining HP% wins; equal HP% results in a fair Draw round (extra round if tied at match point, or Draw if sudden death).
- **Meters**:
  - **Health Bar**: `1000` base HP (scaled per archetype: e.g., Bront `1150`, Volt `940`, Nyx `960`, Sola `1000`).
  - **Special Meter (`0–100`)**: Builds on landing/blocking attacks and taking hits; `50` meter powers EX/Enhanced Specials, `100` meter unleashes **Ultimate**.

---

## 2. Combat Philosophy & Controls
- **No Motion-Command Barriers**: Every attack, special, and ultimate is accessible via directional + single button presses with a 6-frame input buffer.
- **Simple & Advanced Schemes**:
  - **Desktop**: `A/D` or `←/→` Move, `W/↑` Jump, `S/↓` Crouch, `J/Z` Light, `K/X` Heavy, `L/C` Special, `U/V` Block (or hold Back), `I/Shift` Dash, `Space` Ultimate (when meter = 100, or `L+K`).
  - **Mobile (Landscape-First)**: Responsive virtual D-pad / Left-Right-Jump-Crouch + large tactile `LIGHT`, `HEAVY`, `SPECIAL`, `BLOCK`, `DASH`, `ULT` buttons with portrait rotation prompt.

---

## 3. Playable Roster (4 Original Fighters)

| Fighter | Archetype | HP | Speed | Signature Special | Ultimate |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **VOLT** | Fast Rushdown | 940 | Very Fast | **Chain Lightning** — High-speed electric dash & multi-hit shock | **Volt Overdrive** — Blinding blitz combo into sky-drop thunder strike |
| **BRONT** | Heavy Grappler | 1150 | Slow | **Earthbreaker Slam** — Armored ground pound / command grab | **Tectonic Crater** — Massive seismic slam launching shockwaves |
| **NYX** | Trickster / Counter | 960 | Fast | **Shadow Shift** — Instant evade dash + counter-slash punish | **Phantom Eclipse** — Deceptive cross-up slashes ending in a counter finisher |
| **SOLA** | Balanced Energy | 1000 | Medium | **Solar Burst** — Mid-range energy projectile & rising anti-air | **Solar Nova** — Concentrated beam / burst finisher |

Each fighter has a unique silhouette, color palette, custom vector/canvas rig, and distinct animations for: Idle, Walk, Dash, Jump, Land, Crouch, Light, Heavy, Directional/Air, Special, Guard, Hitstun, Knockdown, Recovery, Ultimate, Victory, and Defeat.

---

## 4. Arenas (3 Original Stages)
1. **Neon Rooftop**: Futuristic skyline at night, glowing cyan/magenta billboards, animated rain/lights, electric atmosphere.
2. **Sunken Temple**: Ancient submerged stone ruins, shafts of underwater light, swaying kelp, floating dust motes.
3. **Iron Foundry**: Industrial furnace hall, molten metal glow, rising embers, heavy steel girders.

All arenas share consistent competitive floor boundaries (`x: 60..900`, `floorY: 420`) so stage visuals never interfere with combat fairness.

---

## 5. Game Modes & Growth Loops
- **Quick Versus (vs AI)**: Easy, Medium, and Hard AI with realistic reaction delays (no input reading).
- **Local 2P Duel**: Shared-keyboard 2-player local versus.
- **Arcade Ladder**: Fight through all 4 opponents with escalating difficulty to earn the Arcade Champion crown.
- **Online Friend Battle (PeerJS — Beta)**: Private 4-letter room code & `?pb=CODE` invite link, deterministic input sync + 8-frame bounded rollback.
- **Training Dojo**: Stationary/blocking dummy, reset positions, infinite HP/meter, live frame-data & damage HUD, hitbox/hurtbox visualization toggle, input history, and 7-step interactive tutorial.
- **Daily Duel (UTC)**: Deterministic daily challenge with fixed opponent, arena, difficulty, and objective—playable offline once cached.
- **Viral & Replay Loop**: Epic KO slow-motion, deterministic match replay playback + JSON replay export, shareable Canvas PNG Result Card, and WebM highlight clip capture where browser `MediaRecorder` is supported.
