# Backend, PostgreSQL & Multiplayer Architecture

> **Status**: Proposed Architecture (Planning Only — Do Not Implement Until Approved)

---

## 1. Modular Monolith Design (`apps/server`) & Hostinger Deployment Split
Start with a **single modular Node.js 24 + Fastify 5 codebase** (`apps/server`) with no microservices and no initial Redis. Because **Hostinger Business Web Hosting** supports Node.js `24.x` REST APIs and outbound TLS (`5432`) to external PostgreSQL 17, **but does not support inbound WebSockets or native PostgreSQL**:
- **REST API (`apps/server` HTTP mode)**: Runs on **Hostinger Business Web Hosting** (`apps/server/dist/index.js`) + external **PostgreSQL 17** (Neon / Supabase over TLS).
- **Authoritative WebSockets (`ws`)**: Runs on a **Hostinger VPS** (or Fly.io/Railway) when real-time authoritative rooms are enabled; **PeerJS WebRTC** remains the zero-cost private friend-room transport until then.
- **Client-Only Capabilities**: Local audio/haptics, reduced motion, offline AI practice, cached UTC daily puzzles, Pass & Play.
- **Backend-Dependent Capabilities**: Registered accounts & guest-to-account conversion, cloud profile/progression sync, global/seasonal leaderboards, friend lists, tournaments, authoritative matchmaking & ranked rooms.
- **Services Matrix**:
  - `auth` (Needed Stage 6): Guest token issuance, email/OAuth sign-in, Argon2id, 15m JWT + `HttpOnly` refresh cookie, guest merge.
  - `profile` & `progression` (Needed Stage 6): Profile CRUD, XP/level/achievement validation (server-authoritative for online/daily), GDPR export/delete.
  - `daily` (Needed Stage 6): Canonical UTC daily challenge seeds & verified completions.
  - `rooms` & `multiplayer` (Needed Stage 6): Private room codes, WebSocket authoritative game loop importing `games/*/engine`, reconnect grace tokens, rate-limited chat.
  - `leaderboard` (Needed Stage 6): ELO ratings & seasonal rankings.
  - `friends` & `tournaments` (Can wait until Stage 6b+): Friend requests, bracket/Swiss tournaments.

---

## 2. PostgreSQL-First Database Architecture (`PostgreSQL 17 + Drizzle ORM + pg`)

### Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ user_auth_identities : has
    users ||--o{ sessions : owns
    users ||--|| user_preferences : configures
    users ||--|| user_progression : tracks
    users ||--o{ friendships : initiates
    users ||--o{ user_achievements : unlocks
    achievements ||--o{ user_achievements : defines
    users ||--o{ user_cosmetics : owns
    cosmetics ||--o{ user_cosmetics : defines

    games ||--o{ user_game_stats : aggregates
    users ||--o{ user_game_stats : records
    games ||--o{ matches : hosts
    matches ||--|{ match_participants : includes
    users ||--o{ match_participants : plays
    games ||--o{ daily_challenges : schedules
    users ||--o{ daily_completions : solves
    games ||--o{ daily_completions : tracks

    games ||--o{ leaderboard_ratings : ranks
    users ||--o{ leaderboard_ratings : holds
    games ||--o{ tournaments : runs
    tournaments ||--o{ tournament_entries : enrolls
    users ||--o{ tournament_entries : competes

    games ||--o{ multiplayer_rooms : opens
    multiplayer_rooms ||--o{ room_members : seats
    users ||--o{ room_members : joins
    games ||--o{ matchmaking_tickets : queues
    users ||--o{ matchmaking_tickets : requests
```

### Core Schema Highlights
- **Shared Platform Identity**: Every player has one UUID `users.id` across all games (`account_type`: `'guest' | 'registered' | 'deleted'`, optional `guest_code` for legacy `DF-XXXX` linking).
- **Multi-Game Stats & Matches**: `user_game_stats(user_id, game_id)` stores shared columns (`games_played`, `wins`, `losses`, `draws`, `best_score`, `daily_streak`) plus `extra_stats JSONB` for game-specific metrics (`wordsFound`, `bestMs`, `aiBestDifficulty`). `matches` stores discrete move logs/results—**never** 60fps real-time frames.
- **Security & Data Hygiene**: Parameterized Drizzle queries only; DB credentials only in server env vars; `DELETE /api/v1/account` runs a transaction deleting PII (`user_auth_identities`, `sessions`, `user_preferences`, `friendships`) and anonymizing `users` (`account_type = 'deleted'`).
- **Pooling, Migrations & Backups**: `pg.Pool` (`max: 20`) + PgBouncer (`transaction` mode); immutable `drizzle-kit` SQL migrations run in CI/CD before deploy; managed PG17 PITR + daily `pg_basebackup`.
- **Redis Evaluation**: **Deferred**. Single-instance Node memory (`Map<roomCode, RoomState>`) handles active rooms and rate limiting at launch. Introduce Redis/Valkey only when scaling horizontally to 2+ WebSocket server instances (for pub/sub fan-out and shared matchmaking queues).

---

## 3. Multi-Tier Real-Time Networking Strategy

| Genre | Primary Model & Transport | Tick / Sync Pattern | Transitional / Fallback |
| :--- | :--- | :--- | :--- |
| **Turn-Based / Board** (`Drop Four`, `UTTT`) | **Authoritative Server** via **Socket.IO / `ws`** | Event-driven moves, `mv` sequence + `requestId` idempotency, 30s reconnect token | **PeerJS** (`createRoomTransport`) for casual friend rooms |
| **Puzzle / Hidden-Info** (`Memory Match`, `Word Hunt`) | **Authoritative Server** (REST + WS) | Server holds hidden deck (`getPublicState` projection); REST daily seeds | **PeerJS** host-projected state |
| **Racing** (e.g., `Drift Dash`) | **Authoritative Server** (`uWebSockets.js`) | 20–30 Hz snapshots + client prediction & interpolation | Async ghost replay over HTTPS |
| **Fighting** (e.g., `Pocket Brawlers`) | **Deterministic Input-Sync + Rollback** (`RTCDataChannel` unreliable) | 60 Hz fixed-step, 1–2f input delay, 8f rollback, state hashes | WS-relayed inputs if NAT/ICE fails |
| **Arena / Action** (`Reflex Rush`) | **Authoritative Server** (`uWebSockets.js` / `ws`) | Server-verified timestamps/state, 100ms entity interpolation | Local pass-and-play |
