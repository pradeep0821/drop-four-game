# Changelog

## [4.0.0] - 2026-12-04
### Added
- **Pocket Brawlers** (`js/games/pocket-brawlers/`):
  - Deterministic 60Hz 1v1 fighting engine (`step`, `createSnapshot`, `restoreSnapshot`, `hashState`, `replayMatch`), 8-move frame data, hurtbox/hitbox collision, combo scaling, cancels, throws, armor, counters, and projectiles.
  - 4 original articulated Canvas 2D fighters (**Volt**, **Bront**, **Nyx**, **Sola**) and 3 parallax arenas (**Neon Rooftop**, **Sunken Temple**, **Iron Foundry**).
  - Modes: Quick Versus (Easy/Medium/Hard AI), Local 2P, 4-match Arcade Ladder, Training Dojo (7-step interactive tutorial, hitbox overlay, frame data, input history), UTC Daily Duel, and Online Friend Battle (PeerJS + bounded 8-frame rollback, Beta).
  - Viral & retention tools: KO slow-mo, deterministic replay viewer/export, shareable Canvas PNG Result Card, and WebM highlight clip capture where supported.
  - Documentation & Verification: Added `POCKET_BRAWLERS_GDD.md`, `POCKET_BRAWLERS_TECHNICAL_PLAN.md`, `POCKET_BRAWLERS_TEST_REPORT.md`, and `tests/pocket-brawlers.test.mjs`.
- **Drift Dash** (`js/games/drift-dash/`):
  - Top-down 2D arcade racing across 3 tracks (Sunset Circuit, Neon Speedway, Jungle Run) with Quick Race, Time Trial + Ghost Car, and 2–4P PeerJS Online Rooms (`tests/drift-dash.test.mjs`).
- **PWA & Hub Upgrades**: Sticky thumb-zone bottom nav, above-the-fold XP & daily quest progress, Dark/Light/System theme mode, and network-first service worker (`buildrivo-games-v8`).

## [3.0.0] - 2026-12-03
### Added
- **Unified Arcade Hub** (`js/arcadeRegistry.js`, `index.html`, `css/styles.css`, `js/app.js`):
  - Featured game banner, Daily Challenges (UTC) strip, Recently Played strip, category filter pills, and search bar.
  - Dynamic game stage (`#view-arcadeStage`) with clean `mount(container, ctx)` / `destroy()` lifecycle.
- **Word Hunt** (`js/games/word-hunt/`): 8 themed dictionaries, Daily UTC / Relaxed / Timed modes, 3 difficulties, drag/swipe & tap selection, and spoiler-free sharing.
- **Ultimate Tic Tac Toe** (`js/games/ultimate-tic-tac-toe/`): Full 9×9 nested rules, Local 2P, Easy/Medium/Hard AI, and PeerJS online duels.
- **Reflex Rush** (`js/games/reflex-rush/`): 5-round millisecond reaction test, false-start & tab-backgrounding detection, Daily UTC sequence, and 2P pass-and-play duel.
- **Memory Match Duel** (`js/games/memory-match/`): 5 themes, 3 difficulties, Daily UTC puzzle, 2P local duel, and host-authoritative PeerJS online duel (`getPublicState` strips hidden card symbols).
- **Shared Arcade Progression** (`js/storage.js`, `js/progression.js`): Per-game stats, per-game UTC daily streaks, and 5 new arcade achievements (`arcade_explorer`, `word_hunter`, `uttt_strategist`, `reflex_lightning`, `memory_master`) without resetting existing Drop Four progress.
- **Offline PWA Support** (`sw.js` `drop-four-v4`): Pre-caches all 5 games and daily puzzle modules.
- **Automated Tests** (`tests/arcade.test.mjs`): Added unit tests for all 4 new games and shared arcade progression (12/12 tests passing).

## [2.0.0] - 2026-12-03
### Added
- Modular Drop Four PWA with Practice vs AI, Daily Drop UTC puzzles, 30s default turn timer, XP/achievements, local leaderboard, and upgraded PeerJS room management.
- Saved future server-authoritative architecture in `BACKEND_PLAN.md`.
