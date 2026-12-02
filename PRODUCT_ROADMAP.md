# Drop Four Arcade — Product Roadmap

## Current Release (v3.0 — Frontend-Only Multi-Game Arcade PWA)
- **5 Playable Games**: Drop Four, Word Hunt, Ultimate Tic Tac Toe, Reflex Rush, and Memory Match Duel.
- **Unified Arcade Hub**: Featured game, UTC Daily Challenges strip, Recently Played strip, category filters, and search.
- **Shared Local Progression**: Unified XP, levels, 14 achievements, per-game stats, and UTC daily streaks persisted in `localStorage`.
- **Offline-First PWA**: Service worker caching (`drop-four-v4`) for all 5 games and their daily puzzles.
- **Zero-Backend Online Play**: PeerJS WebRTC rooms for Drop Four, Ultimate Tic Tac Toe, and Memory Match Duel.

## Future Phases Requiring Backend Infrastructure
(See [BACKEND_PLAN.md](./BACKEND_PLAN.md) for technical architecture)
- **Authoritative WebSocket Rooms**: Eliminates host-tab dependency, enables seamless reconnection and host migration across Drop Four, Ultimate Tic Tac Toe, and Memory Match Duel.
- **Quick Play Matchmaking**: Real-time skill/queue-based matchmaking for all multiplayer games.
- **Global & Weekly Leaderboards**: Server-validated rankings, anti-cheat verification for Reflex Rush / Daily scores, and cross-device friend challenges.
- **Optional Cloud Accounts**: Sync XP, achievements, and daily streaks across devices while keeping instant guest play.
