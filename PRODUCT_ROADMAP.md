# Drop Four Arcade — Product Roadmap

## Current Release (v4.0 — Frontend-Only 7-in-1 Arcade PWA)
- **7 Playable Games**: Drop Four, Word Hunt, Ultimate Tic Tac Toe, Reflex Rush, Memory Match Duel, Drift Dash, and Pocket Brawlers.
- **Unified Arcade Hub**: Featured game, UTC Daily Challenges strip, Recently Played strip, category filters, search, sticky mobile bottom nav, and Dark/Light/System theme mode.
- **Shared Local Progression**: Unified XP, levels, achievements (`drift_champion`, `brawler_ko`, `brawler_daily`, etc.), per-game stats, and UTC daily streaks persisted in `localStorage`.
- **Offline-First PWA**: Service worker caching (`buildrivo-games-v8`) for all 7 games and their daily puzzles.
- **Zero-Backend Online Play**: PeerJS WebRTC rooms for Drop Four, Ultimate Tic Tac Toe, Memory Match Duel, Drift Dash, and Pocket Brawlers (8-frame rollback Beta).

## Future Phases Requiring Backend Infrastructure
(See [BACKEND_PLAN.md](./BACKEND_PLAN.md) for technical architecture)
- **Authoritative WebSocket Rooms**: Eliminates host-tab dependency, enables seamless reconnection and host migration across Drop Four, Ultimate Tic Tac Toe, and Memory Match Duel.
- **Quick Play Matchmaking**: Real-time skill/queue-based matchmaking for all multiplayer games.
- **Global & Weekly Leaderboards**: Server-validated rankings, anti-cheat verification for Reflex Rush / Daily scores, and cross-device friend challenges.
- **Optional Cloud Accounts**: Sync XP, achievements, and daily streaks across devices while keeping instant guest play.
