# Current Architecture Audit (`origin/main` Baseline)

> **Baseline Commit**: `85cca0f` (`origin/main` — *Merge pull request #1 from pradeep0821/feature/vercel*)  
> **Branch**: `development/react-node-migration`  
> **Status**: Verified against repository files on `85cca0f`.  
> **Note on Unmerged Work**: Two newer games (`Drift Dash` and `Pocket Brawlers`) exist on `origin/feature/arcade-drift-brawlers` (`b1406b5`) and have **not** been merged into `origin/main` yet. This audit covers the `origin/main` baseline as instructed.

---

## 1. Repository & Build Model (Verified Facts)
- **Zero-Build Static PWA**: Vanilla HTML, CSS, and browser-native JavaScript ES Modules (`<script type="module" src="./js/app.js">`).
- **No `package.json`, No Bundler, No Backend**: All dependencies are either vanilla JS/CSS or loaded via CDN (`peerjs@1.5.4` in `index.html:21`).
- **Total Baseline Size**: `15,180` lines across `index.html`, `css/styles.css`, `js/*.js`, `js/games/*/*.js`, `sw.js`, and `tests/*.mjs`.
- **Static Hosting**: Configured for static deployment (Vercel Framework Preset: `Other`, `README.md:36-39`).

---

## 2. Frontend Shell Inventory
- **Entry Point**: `index.html` (`524` lines) — Single-page shell with:
  - Sticky `.topbar`, slide-out `.nav-drawer`, `.offline-banner`, global `<canvas id="fx">`, `#win` live region.
  - `<main>` containing 11 `<section id="view-*">` views toggled via `hidden` (`menu`, `arcadeStage`, `localSetup`, `aiSetup`, `friendsSetup`, `lobby`, `game`, `daily`, `leaderboard`, `profile`, `settings`).
  - Mobile `.bottom-nav`, 4 modals (`#resultsModal`, `#leaveModal`, `#joinLoader`, `#howToModal`), `#toast`.
- **CSS Architecture**: `css/styles.css` (`1,270` lines) — CSS custom properties (`--h`, `--bd`, `--bg`, `--card`, `--cs`), `data-theme="dark"|"light"`, responsive breakpoints (`980px`, `900px`, `899px`, `760px`, `600px`), `@media (prefers-reduced-motion: reduce)`, safe-area-inset padding, and fixed chat docks.
- **Router & Orchestrator**: `js/app.js` (`1,776` lines) — Imperative DOM manipulation (`$`, `$$`), hash routing (`#/drop-four`, `#/daily`, `#/<game-id>`, `#/lobby`), and query/hash invite links (`?uttt=`, `?mem=`, `#CODE`).
- **Shared Services**:
  - `js/arcadeRegistry.js` (`75` lines): Frozen `ARCADE_GAMES` metadata + dynamic `import()` loaders.
  - `js/audio.js` (`497` lines): Procedural WebAudio SFX/music engine, ducking, haptics, visibility suspension.
  - `js/fx.js` (`315` lines): Full-viewport Canvas 2D confetti/particle engine + win banner.
  - `js/gameChat.js` (`134` lines): In-game chat UI + `localStorage` (`dropfour_game_chat_v1`) + `storage` / `dropfour:chat` events.
- **PWA**:
  - `manifest.json`: Standalone PWA (`start_url: "./index.html"`, `display_override: ["standalone", "minimal-ui"]`, SVG `any` + `maskable` icons).
  - `sw.js` (`143` lines): Cache `buildrivo-games-v8` / `buildrivo-games-runtime-v8`, hardcoded 29-entry `CORE_ASSETS`, `networkFirstSameOrigin` with `./index.html` / `./404.html` offline fallback.

---

## 3. Existing Games Inventory (`origin/main`)

| Game | Location | Rendering | Logic Architecture | Networking | External Deps | Tests | Migration Complexity |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Drop Four** | `index.html`, `js/app.js`, `js/engine.js`, `js/ai.js`, `js/daily.js`, `js/network.js` | DOM Grid + CSS disc drop animations | Pure `engine.js` (`253`L), `ai.js` (`404`L), `daily.js` (`494`L); UI coupled in `app.js` | PeerJS (`df4-`, host-authoritative, heartbeats, `requestId` dedup) | PeerJS CDN | `engine.test.mjs`, `features.test.mjs` | **High** (UI tightly coupled to `app.js`) |
| **Word Hunt** | `js/games/word-hunt/` (`engine.js` `434`L, `index.js` `1,084`L) | DOM Grid + Scoped `<style>` | Pure `engine.js` (seeded UTC puzzles, line snap); pointer drag/tap in `index.js` | None (Solo / Daily UTC) | None | `arcade.test.mjs` | **Low–Medium** (clean `mount`/`destroy` + `AbortController`) |
| **Ultimate Tic Tac Toe** | `js/games/ultimate-tic-tac-toe/` (`engine.js` `503`L, `index.js` `1,267`L) | DOM 9×9 Grid + Scoped `<style>` | Pure `engine.js` (`createGame`, `playMove`, `chooseAIMove`) | Standalone PeerJS (`df-uttt-`, 1v1, no heartbeat/dedup) | PeerJS CDN | `arcade.test.mjs` | **Medium** (duplicates PeerJS & chat handling) |
| **Reflex Rush** | `js/games/reflex-rush/` (`engine.js` `275`L, `index.js` `1,327`L) | DOM Tap Pad + Scoped `<style>` | Pure `engine.js` (bounds, daily seed, stats, 2P duel) | None (Solo / Daily / Pass-and-Play) | None | `arcade.test.mjs` | **Low** (clean `mount`/`destroy`) |
| **Memory Match Duel** | `js/games/memory-match/` (`engine.js` `334`L, `index.js` `1,588`L) | DOM 3D Flip Cards + Scoped `<style>` | Pure `engine.js` (`getPublicState` strips hidden symbols) | Standalone PeerJS (`df-mem-`, 1v1, no heartbeat/dedup) | PeerJS CDN | `arcade.test.mjs` | **Medium** (duplicates PeerJS & audio player) |

- **Rendering Summary**: All 5 games on `origin/main` are **Pure JavaScript + DOM-rendered** (global `#fx` uses Canvas 2D). None use Phaser or Three.js yet.

---

## 4. Multiplayer, Persistence & Deployment Audit
- **Multiplayer**: Zero backend; relies on `peerjs@1.5.4` CDN global (`window.Peer`). `js/network.js` (`1,001` lines) is robust for friend rooms (heartbeats, `requestId` dedup, rate limit, `sessionStorage` room recovery), whereas `ultimate-tic-tac-toe` and `memory-match` duplicate PeerJS boilerplate without those safeguards. Host-star topology cannot prevent host-cheating or symmetric-NAT failures without TURN.
- **Persistence**: `localStorage` only (no IndexedDB). `js/storage.js` (`622` lines) manages 12 `dropfour_v1_*` keys (`exportAllData` / `deleteAllData`), while 5+ keys (`bg_theme_mode_v1`, `dropfour_game_chat_v1`, `wh-daily-history-v1`, `mm_*`, `reflex_rush_v1_state`) are written outside `storage.js`.
- **Testing**: `node --test tests/*.test.mjs` runs 12 zero-dependency tests; all 12 pass on `85cca0f`.
