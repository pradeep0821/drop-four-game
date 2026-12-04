# Pocket Brawlers — Technical Architecture Plan

## 1. Platform & Non-Negotiable Constraints
- **Frontend-Only Static PWA**: Vanilla HTML, CSS, and JavaScript ES Modules. No backend, no database, no auth, no build step.
- **Engine Decision**: Drift Dash (`js/games/drift-dash/`) uses pure HTML5 Canvas 2D (no Phaser). Pocket Brawlers follows the exact same zero-dependency Canvas 2D + procedural WebAudio pattern so no duplicate framework is introduced.
- **Host Integration**: Registered in `js/arcadeRegistry.js` (`id: 'pocket-brawlers'`), cached in `sw.js`, and integrated with `js/storage.js` / `js/progression.js` (`recordArcadeResult`).

---

## 2. Module Architecture (`js/games/pocket-brawlers/`)
```text
js/games/pocket-brawlers/
  index.js              # mount(container, ctx) -> { destroy() } + scene router
  config.js             # Constants: 60Hz tick, stage bounds, scaling, input buffer
  engine/
    framedata.js        # Data-driven move tables (startup, active, recovery, hitbox, stun, cancels)
    input.js            # Bitmask input encoding, 6-frame input buffer, directional helpers
    hitboxes.js         # AABB hurtboxes, facing-aware hitboxes, collision & priority resolution
    simulation.js       # Pure deterministic step(state, p1Input, p2Input), snapshots, stateHash, replay
  characters/
    roster.js           # Volt, Bront, Nyx, Sola definitions, stats, bios, movesets, palettes
  arenas/
    arenas.js           # Neon Rooftop, Sunken Temple, Iron Foundry parallax & stage rendering
  ui/
    renderer.js         # Articulated 2D Canvas fighter rigs, hit sparks, KO slow-mo, hitbox overlay
    audio-fx.js         # Procedural WebAudio combat SFX (light/heavy/block/special/KO) reusing ctx.audio
    results-card.js     # Shareable Canvas PNG Result Card + WebM MediaRecorder highlight helper
  modes/
    ai.js               # Fair reaction-delayed Easy/Medium/Hard AI + Arcade Ladder
    training.js         # Training Dojo controls + 7-lesson interactive tutorial
    daily.js            # Deterministic UTC Daily Duel generator & local completion store
  network/
    transport.js        # PeerJS reliable control + unreliable data channel + ping/disconnect
    rollback.js         # Deterministic input-sync + bounded 8-frame rollback + desync hash check
```

---

## 3. Deterministic 60 Hz Simulation & Rollback
- **Fixed Timestep**: `1000 / 60` ms (`16.6667 ms`), integer/rounded fixed-point coordinates (`100` sub-units or integer pixels with `Math.round` / integer arithmetic) so `step(state, p1Input, p2Input)` produces bit-identical results across browsers and Node.
- **Seeded PRNG**: Mulberry32 seeded per match (`state.rngSeed`); zero `Math.random()` inside simulation.
- **Single-Hit Guarantee**: Each active move carries a monotonically incrementing `attackId`; `defender.lastHitAttackId === attacker.attackId` prevents multi-frame duplicate hits from the same swing.
- **Combo Scaling & Anti-Infinite**: Combo damage scales `[1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]` (floor `0.35`); hitstun decays slightly on long combos (`>= 6` hits) and knockdown triggers clean wake-up invulnerability frames.
- **Rollback & Desync Detection**:
  - `createSnapshot(state)` / `restoreSnapshot(snap)` deep-clone deterministic state.
  - `hashState(state)` computes a fast FNV-1a 32-bit hash of positions, HP, meter, frame, and round score.
  - Remote inputs use `seq`/frame numbers with 3-frame input redundancy and bounded 8-frame rollback resimulation; if PeerJS WebRTC experiences excessive latency or a hash mismatch, it surfaces diagnostics and marks Online PvP clearly as **Beta**.

---

## 4. Verification Strategy
1. **Unit & Determinism Tests** (`tests/pocket-brawlers.test.mjs`):
   - Movement, facing, jump/crouch, block, light/heavy/special/ultimate, throw, combo scaling, cancel windows, KO, timeout, tiebreaker.
   - Determinism: identical inputs -> identical `hashState`, snapshot restore -> identical `hashState`, replay -> identical final state, rollback resimulation -> matches uninterrupted simulation.
   - Rollback unit test with out-of-order/delayed/duplicate packets.
   - Daily Duel UTC determinism & AI difficulty behavior.
2. **Existing Regression Tests**: `node --test tests/*.test.mjs` ensuring Drop Four, Word Hunt, UTTT, Reflex Rush, Memory Match, and Drift Dash remain 100% green.
