# Baseline Test & Code Health Report (`origin/main`)

- **Date**: 2026-12-05
- **Branch**: `development/react-node-migration` (branched from `origin/main` @ `85cca0f`)
- **Command**: `node --test tests/*.test.mjs`
- **Environment**: Node.js `v24.22.1`, macOS

---

## 1. Automated Test Results
- **Total Tests**: `12`
- **Passed**: `12`
- **Failed**: `0`
- **Skipped**: `0`
- **Duration**: `747.27 ms`

| Suite | Test Case | Status | Duration |
| :--- | :--- | :---: | :---: |
| `arcade.test.mjs` | Word Hunt generates valid deterministic daily puzzles and validates forward/reverse selections | PASS | `25.64 ms` |
| `arcade.test.mjs` | Ultimate Tic Tac Toe enforces activeBoard, free-choice, macro win, and valid AI moves | PASS | `651.28 ms` |
| `arcade.test.mjs` | Reflex Rush validates reaction bounds, daily determinism, stats, and 2P duel comparison | PASS | `0.49 ms` |
| `arcade.test.mjs` | Memory Match Duel strips hidden symbols in getPublicState and handles matching/mismatching | PASS | `0.40 ms` |
| `arcade.test.mjs` | Arcade Registry & Shared Progression integration | PASS | `1.48 ms` |
| `engine.test.mjs` | 2-player, 3-player, and 4-player board dimensions and turn switching | PASS | `0.69 ms` |
| `engine.test.mjs` | Horizontal, vertical, and diagonal wins | PASS | `0.65 ms` |
| `engine.test.mjs` | Full column, invalid moves, and draw condition | PASS | `0.13 ms` |
| `features.test.mjs` | AI chooses immediate winning move and blocks opponent win on Medium/Hard | PASS | `0.73 ms` |
| `features.test.mjs` | AI returns valid moves for 4-player 8x7 boards | PASS | `43.95 ms` |
| `features.test.mjs` | Daily Drop generates deterministic, valid, solvable UTC puzzles | PASS | `1.46 ms` |
| `features.test.mjs` | Progression XP, levels, streaks, and achievements | PASS | `4.93 ms` |

---

## 2. Pre-Existing Baseline Findings (Not Modified)
1. **Friend Addition Bug (`js/app.js:1479` vs `js/storage.js:364-366`)**: `app.js` calls `addFriend({ name: val, ... })` without an `id`, which throws in `storage.js`.
2. **Leaderboard Self-Highlight Mismatch (`js/app.js:1455` vs `js/storage.js:419`)**: `app.js` checks `r.isMe`, while `storage.js` emits `r.isSelf`.
3. **Browser E2E / Live PeerJS Coverage**: Current baseline has zero browser E2E tests (Playwright) and zero live multi-session WebRTC tests.
