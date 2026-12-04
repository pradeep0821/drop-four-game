# Buildrivo Games – 7-in-1 Browser Game Hub

A polished, zero-backend, installable Progressive Web App (PWA) featuring **Drop Four** alongside six integrated arcade games sharing one unified progression, audio, FX, and offline system.

## Included Games
1. **Drop Four** (`index.html`, `js/engine.js`, `js/ai.js`, `js/daily.js`, `js/network.js`):
   - Connect Four for 2–4 players (Pass & Play, Easy/Medium/Hard AI, PeerJS Online Rooms, Daily Drop UTC puzzles, 30s default turn timer).
2. **Word Hunt** (`js/games/word-hunt/`):
   - Word-search across 8 themed dictionaries (Daily UTC, Relaxed, Timed Challenge; Easy/Medium/Hard; pointer drag/swipe & tap selection).
3. **Ultimate Tic Tac Toe** (`js/games/ultimate-tic-tac-toe/`):
   - 9×9 nested Tic Tac Toe (Local 2P, Easy/Medium/Hard AI, PeerJS Online Duel).
4. **Reflex Rush** (`js/games/reflex-rush/`):
   - 5-round millisecond reaction-speed test with false-start & tab-backgrounding detection (Practice, Daily UTC, 2P Pass-and-Play Duel).
5. **Memory Match Duel** (`js/games/memory-match/`):
   - Card-matching across 5 themes and 3 difficulties (Solo, Daily UTC, 2P Local Duel, Host-Authoritative PeerJS Online Duel where hidden cards are never sent to guests).
6. **Drift Dash** (`js/games/drift-dash/`):
   - Top-down 2D arcade racing across 3 original tracks (Quick Race vs AI, Time Trial + Ghost Car, 2–4P PeerJS Online Rooms).
7. **Pocket Brawlers** (`js/games/pocket-brawlers/`):
   - 1v1 competitive 2D fighting game with 4 original fighters (**Volt**, **Bront**, **Nyx**, **Sola**), 3 arenas, deterministic 60Hz combat simulation, combos/specials/ultimates, AI & Arcade Ladder, Training Dojo, Daily Duel (UTC), deterministic replays, shareable result cards, and PeerJS rollback PvP (Beta).

## How Games Are Registered
All arcade games are registered in `js/arcadeRegistry.js` (`ARCADE_GAMES`). Each new game module under `js/games/<game-id>/index.js` exports:
```js
export function mount(container, ctx) {
  // Render into container, attach listeners, use ctx.audio / ctx.fx / ctx.recordArcadeResult / ctx.onExit
  return { destroy() { /* clean up timers, listeners, PeerJS, and DOM */ } };
}
```
To add another game in the future:
1. Create `js/games/<new-game>/engine.js` (pure logic) and `js/games/<new-game>/index.js` (`mount(container, ctx)`).
2. Add its metadata and dynamic `load: () => import(...)` entry to `ARCADE_GAMES` in `js/arcadeRegistry.js`.
3. Add its files to `CORE_ASSETS` in `sw.js` for offline PWA caching.

## Local Development & Testing
Serve the directory with any static HTTP server (`npx serve .` or `python3 -m http.server 8080`) and run the automated test suite:
```bash
node --test tests/*.test.mjs
```

## Deploy on Vercel
1. Push this repository to GitHub.
2. On vercel.com: **Add New → Project** → import the repo.
3. Framework Preset: **Other** (no build step required). Deploy.

## Future Backend Roadmap
See [BACKEND_PLAN.md](./BACKEND_PLAN.md) and [PRODUCT_ROADMAP.md](./PRODUCT_ROADMAP.md) for features requiring backend infrastructure later (server-authoritative matchmaking, global/weekly leaderboards, and cloud profiles).
