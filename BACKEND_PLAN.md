# Drop Four — Future Backend & Authoritative Multiplayer Plan

> Saved for future implementation. Currently, Drop Four runs as a zero-backend static PWA with local pass-and-play, AI opponents, Daily Drop, localStorage progression, and PeerJS (WebRTC) online rooms.

## 1. Why Add a Backend Later?
- **Server-Authoritative Multiplayer**: Eliminates host-browser dependency (game continues if host closes tab), supports seamless reconnection, host migration, and prevents client state tampering.
- **Quick Play Matchmaking**: Real-time matchmaking queue for 2–4 player public matches.
- **Global & Weekly Leaderboards**: Server-validated ELO/rating, match results, and anti-cheat protection.
- **Cloud Profiles & Cross-Device Sync**: Optional accounts (preserving instant guest play) with synced XP, achievements, Daily Drop streaks, and friend lists.

## 2. Recommended Stack
- **Runtime**: Node.js 24+ (ES Modules)
- **WebSockets**: `ws` for low-latency bidirectional game state & matchmaking
- **Database**: `node:sqlite` (built-in) for single-instance / small-scale, or PostgreSQL (Supabase/Neon) for multi-instance horizontal scaling
- **Hosting**: Fly.io, Railway, Render, or Dockerized VPS (supports persistent WebSockets; Vercel Serverless does not support long-lived WebSocket servers)

## 3. Database Schema (SQL)
- `players (id, username, avatar, xp, level, wins, losses, draws, current_streak, best_streak, daily_streak, best_daily_streak, created_at, updated_at)`
- `matches (id, mode, player_count, winner_seat, moves_json, duration_ms, created_at)`
- `match_players (match_id, player_id, seat, result, xp_earned)`
- `daily_completions (player_id, date_utc, attempts, solved_in_moves, time_ms, completed_at)`
- `friendships (player_id, friend_id, status, created_at)`
- `analytics_events (id, event_name, payload_json, created_at)`

## 4. WebSocket & REST API Contract
### REST Endpoints
- `GET /api/health` — Health check
- `GET/POST/DELETE /api/profile` — Guest/cloud profile CRUD & GDPR-style deletion
- `GET /api/leaderboard?scope=global|weekly|friends` — Paginated rankings
- `GET /api/daily` & `POST /api/daily/complete` — Server-verified Daily Drop submissions
- `GET/POST /api/friends` — Friend code lookup & friend list management

### WebSocket Messages
- Client → Server: `create_room`, `join_room`, `reconnect_room`, `queue_matchmaking`, `set_ready`, `start_game`, `make_move { col, requestId }`, `request_rematch`, `leave_room`
- Server → Client: `room_state`, `game_state`, `move_rejected`, `player_disconnected`, `player_reconnected`, `host_migrated`, `match_found`, `error`

## 5. Security & Reliability Checklist
- Rate-limit room creation, join attempts, and move requests per IP/session.
- Validate every move server-side using shared `engine.js` rules; enforce idempotency via `requestId`.
- Issue short-lived reconnection tokens per seat so a dropped client can reclaim their seat within a grace window (e.g., 60s).
- Expire idle lobbies after 30 minutes and finished rooms after 15 minutes.
- Never trust client-submitted XP, win counts, or leaderboard scores.
