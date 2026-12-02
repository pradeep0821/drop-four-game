# Changelog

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
