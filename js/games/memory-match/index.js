import {
  THEMES,
  THEME_IDS,
  DIFFICULTIES,
  DIFFICULTY_IDS,
  createGame,
  flipCard,
  resolveMismatch,
  getPublicState,
  getDailyMemoryPuzzle,
  getUTCDateString
} from './engine.js';

const STYLE_ID = 'mm-duel-styles';
const PEER_PREFIX = 'df-mem-';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const RECORDS_KEY = 'mm_best_records_v1';
const DAILY_KEY = 'mm_daily_v1';
const MUTE_KEY = 'mm_muted_v1';
const MISMATCH_DELAY_MS = 900;

const CSS = `
.mm-root {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--ink, #1e1633);
  font-family: inherit;
  user-select: none;
}

.mm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.mm-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mm-title {
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  margin: 0;
}

.mm-badge {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--soft, #f3ecff);
  color: var(--bd2, #6228d7);
  border: 1px solid var(--line, #ded6f2);
}

.mm-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mm-btn {
  appearance: none;
  border: 1.5px solid var(--line, #ded6f2);
  background: var(--card, #ffffff);
  color: var(--ink, #1e1633);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 14px;
  cursor: pointer;
  touch-action: manipulation;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}

.mm-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: var(--bd, #7c4dff);
}

.mm-btn:active:not(:disabled) {
  transform: translateY(0);
}

.mm-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.mm-btn-primary {
  background: var(--bd, #7c4dff);
  color: #ffffff;
  border-color: var(--bd2, #6228d7);
}

.mm-btn-primary:hover:not(:disabled) {
  background: var(--bd2, #6228d7);
}

.mm-btn-sm {
  padding: 6px 10px;
  font-size: 0.8rem;
  border-radius: 10px;
}

.mm-card-panel {
  background: var(--card, #ffffff);
  border: 1.5px solid var(--line, #ded6f2);
  border-radius: 22px;
  padding: 14px;
  box-shadow: 0 10px 26px -14px rgba(25, 28, 31, 0.18);
}

.mm-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  background: var(--soft, #f3ecff);
  padding: 5px;
  border-radius: 14px;
  border: 1px solid var(--line, #ded6f2);
}

@media (max-width: 560px) {
  .mm-tabs {
    grid-template-columns: repeat(2, 1fr);
  }
}

.mm-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--mute, #63597a);
  font: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  min-height: 42px;
  padding: 8px 10px;
  border-radius: 10px;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}

.mm-tab.is-active {
  background: var(--card, #ffffff);
  color: var(--bd2, #6228d7);
  box-shadow: 0 2px 8px rgba(30, 22, 51, 0.08);
}

.mm-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mm-control-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mm-label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--mute, #63597a);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.mm-select {
  font: inherit;
  font-size: 0.86rem;
  font-weight: 600;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid var(--line, #ded6f2);
  background: var(--card, #ffffff);
  color: var(--ink, #1e1633);
  cursor: pointer;
}

.mm-hud {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.mm-hud-duel {
  grid-template-columns: 1fr auto 1fr;
}

.mm-stat {
  background: var(--soft, #f3ecff);
  border: 1px solid var(--line, #ded6f2);
  border-radius: 14px;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.mm-stat-label {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--mute, #63597a);
  text-transform: uppercase;
}

.mm-stat-val {
  font-size: 1.15rem;
  font-weight: 800;
  line-height: 1.25;
}

.mm-player-pill {
  background: var(--soft, #f3ecff);
  border: 2px solid transparent;
  border-radius: 14px;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  transition: border-color 0.2s ease, background 0.2s ease, transform 0.2s ease;
}

.mm-player-pill.is-turn {
  background: var(--card, #ffffff);
  border-color: var(--bd, #7c4dff);
  box-shadow: 0 4px 14px rgba(124, 77, 255, 0.16);
  transform: translateY(-1px);
}

.mm-player-name {
  font-size: 0.86rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 5px;
}

.mm-player-score {
  font-size: 1.2rem;
  font-weight: 800;
  color: var(--bd2, #6228d7);
}

.mm-turn-banner {
  text-align: center;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--bd2, #6228d7);
  min-height: 20px;
}

.mm-board {
  display: grid;
  gap: 10px;
  width: 100%;
  margin: 0 auto;
}

.mm-board.cols-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  max-width: 460px;
}

.mm-board.cols-6 {
  grid-template-columns: repeat(6, minmax(0, 1fr));
  max-width: 640px;
}

@media (max-width: 520px) {
  .mm-card-panel {
    padding: 12px;
    border-radius: 20px;
  }
  .mm-hud-duel {
    gap: 6px;
  }
  .mm-player-pill {
    padding: 7px 9px;
  }
  .mm-board {
    gap: 7px;
  }
  .mm-board.cols-6 {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    max-width: 420px;
  }
}

.mm-card {
  position: relative;
  aspect-ratio: 1 / 1;
  perspective: 800px;
  cursor: pointer;
  border: none;
  background: transparent;
  padding: 0;
  font: inherit;
}

.mm-card:disabled {
  cursor: default;
}

.mm-card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
  border-radius: 14px;
}

.mm-card.is-flipped .mm-card-inner,
.mm-card.is-matched .mm-card-inner {
  transform: rotateY(180deg);
}

.mm-card-face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--line, #ded6f2);
}

.mm-card-back {
  background: linear-gradient(135deg, var(--bd, #7c4dff), var(--bd2, #6228d7));
  color: rgba(255, 255, 255, 0.85);
  font-size: 1.4rem;
  font-weight: 800;
  box-shadow: 0 4px 10px rgba(30, 22, 51, 0.12);
}

.mm-card:not(:disabled):hover .mm-card-back {
  filter: brightness(1.06);
}

.mm-card-front {
  background: var(--card, #ffffff);
  transform: rotateY(180deg);
  font-size: clamp(1.6rem, 4.5vw, 2.5rem);
  box-shadow: 0 4px 12px rgba(30, 22, 51, 0.08);
}

.mm-card.is-matched .mm-card-front {
  background: #ecfdf5;
  border-color: var(--ok, #12b886);
  box-shadow: 0 0 0 2px rgba(18, 184, 134, 0.2);
}

.mm-card.is-just-matched .mm-card-inner {
  animation: mm-pop 0.42s ease;
}

@keyframes mm-pop {
  0% { transform: rotateY(180deg) scale(1); }
  45% { transform: rotateY(180deg) scale(1.1); }
  100% { transform: rotateY(180deg) scale(1); }
}

.mm-banner {
  background: var(--soft, #f3ecff);
  border: 1px solid var(--line, #ded6f2);
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mm-daily-stats {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 0.85rem;
  font-weight: 700;
}

.mm-calendar {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 5px;
  margin-top: 10px;
}

.mm-cal-head {
  text-align: center;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--mute, #63597a);
  padding-bottom: 4px;
}

.mm-cal-day {
  aspect-ratio: 1 / 1;
  border-radius: 8px;
  border: 1px solid var(--line, #ded6f2);
  background: var(--card, #ffffff);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--ink, #1e1633);
}

.mm-cal-day.is-done {
  background: #d3f9d8;
  border-color: var(--ok, #12b886);
  color: #087f5b;
}

.mm-cal-day.is-selected {
  outline: 2px solid var(--bd, #7c4dff);
  outline-offset: 1px;
}

.mm-cal-day:disabled {
  opacity: 0.35;
  cursor: default;
}

.mm-online-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mm-online-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.mm-input {
  font: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--line, #ded6f2);
  background: var(--card, #ffffff);
  color: var(--ink, #1e1633);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  width: 130px;
}

.mm-code-pill {
  font-size: 1.25rem;
  font-weight: 800;
  letter-spacing: 0.16em;
  padding: 6px 14px;
  border-radius: 12px;
  background: var(--soft, #f3ecff);
  border: 1px dashed var(--bd, #7c4dff);
  color: var(--bd2, #6228d7);
}

.mm-status-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  display: inline-block;
  background: var(--warn, #f59f00);
}

.mm-status-dot.is-ok {
  background: var(--ok, #12b886);
}

.mm-status-dot.is-err {
  background: var(--err, #e03131);
}

.mm-gameover {
  background: linear-gradient(135deg, var(--soft, #f3ecff), #ffffff);
  border: 2px solid var(--bd, #7c4dff);
  border-radius: 18px;
  padding: 18px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  animation: mm-fade-in 0.25s ease;
}

@keyframes mm-fade-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.mm-gameover-title {
  font-size: 1.4rem;
  font-weight: 800;
}

.mm-gameover-sub {
  font-size: 0.92rem;
  color: var(--mute, #63597a);
  font-weight: 600;
}

.mm-actions-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}

.mm-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--ink, #1e1633);
  color: #ffffff;
  padding: 9px 16px;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 700;
  z-index: 9999;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
}
`;

function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function prevUTCDate(dateStr) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  return getUTCDateString(new Date(ms - 86400000));
}

function createSoundPlayer() {
  let audioCtx = null;

  function playTone(freq, duration = 0.08, type = 'sine', gainVal = 0.08, delay = 0) {
    try {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Audio unavailable
    }
  }

  return {
    flip() {
      playTone(420, 0.055, 'triangle', 0.06);
    },
    match(streak = 1) {
      const base = 523.25 + Math.min(streak, 6) * 40;
      playTone(base, 0.11, 'sine', 0.09, 0);
      playTone(base * 1.25, 0.14, 'sine', 0.09, 0.07);
    },
    mismatch() {
      playTone(220, 0.12, 'triangle', 0.06, 0);
      playTone(185, 0.14, 'triangle', 0.05, 0.08);
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        playTone(f, 0.18, 'sine', 0.09, i * 0.09);
      });
    },
    close() {
      if (audioCtx && typeof audioCtx.close === 'function') {
        audioCtx.close().catch(() => {});
      }
      audioCtx = null;
    }
  };
}

/**
 * Mounts Memory Match Duel inside `container`.
 * @param {HTMLElement} container
 * @param {object} [ctx]
 * @returns {{ destroy: () => void }}
 */
export function mount(container, ctx = {}) {
  if (!container) throw new Error('Memory Match Duel requires a container element');

  let destroyed = false;

  // Inject scoped stylesheet once
  let styleEl = document.getElementById(STYLE_ID);
  let createdStyle = false;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
    createdStyle = true;
  }

  const sfx = createSoundPlayer();
  let muted = Boolean(loadJSON(MUTE_KEY, false));
  if (typeof ctx.isMuted === 'function' && ctx.isMuted()) {
    muted = true;
  }

  // Persistent records & daily progress
  let records = loadJSON(RECORDS_KEY, {});
  let dailyData = loadJSON(DAILY_KEY, {
    currentStreak: 0,
    bestStreak: 0,
    lastCompletedDate: null,
    completed: {}
  });

  // UI & game state
  let activeMode = (ctx.initialMode === 'daily' || ctx.initialMode === 'online' || ctx.initialMode === 'duel' || ctx.initialMode === 'solo')
    ? ctx.initialMode
    : 'solo';
  let selectedTheme = 'emoji';
  let selectedDifficulty = 'medium';
  let dailyDate = getUTCDateString();
  let showCalendar = false;
  let calendarMonthOffset = 0;

  let gameState = null; // Authoritative state (or sanitized publicState for guest)
  let isNewBest = false;
  let justMatchedIndices = new Set();

  // Timer state
  let startTimeMs = null;
  let elapsedMs = 0;
  let timerInterval = null;
  let mismatchTimeout = null;
  let toastTimeout = null;
  let toastMsg = '';

  // PeerJS Online Duel state
  let peer = null;
  let conn = null;
  let onlineRole = null; // 'host' | 'guest' | null
  let roomCode = '';
  let joinInput = '';
  let onlineStatus = 'idle'; // 'idle' | 'hosting' | 'connecting' | 'connected' | 'error'
  let onlineStatusText = 'Create a room or enter a friend’s 4-letter code.';

  function showToast(msg) {
    toastMsg = msg;
    clearTimeout(toastTimeout);
    render();
    toastTimeout = setTimeout(() => {
      toastMsg = '';
      if (!destroyed) render();
    }, 2200);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function startTimerIfNeeded() {
    if (timerInterval || (gameState && gameState.over)) return;
    if (!startTimeMs) {
      startTimeMs = Date.now() - elapsedMs;
    }
    timerInterval = setInterval(() => {
      if (destroyed || !gameState || gameState.over) {
        stopTimer();
        return;
      }
      elapsedMs = Date.now() - startTimeMs;
      const el = container.querySelector('[data-mm-timer]');
      if (el) el.textContent = formatTime(elapsedMs);
    }, 250);
  }

  function clearMismatchTimer() {
    if (mismatchTimeout) {
      clearTimeout(mismatchTimeout);
      mismatchTimeout = null;
    }
  }

  function cleanupPeer() {
    if (conn) {
      try { conn.close(); } catch {}
      conn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    onlineRole = null;
    roomCode = '';
    onlineStatus = 'idle';
    onlineStatusText = 'Create a room or enter a friend’s 4-letter code.';
  }

  function recordSoloWin() {
    if (activeMode === 'solo') {
      const key = `${gameState.theme}:${gameState.difficulty}`;
      const prev = records[key];
      const beatTime = !prev || elapsedMs < prev.bestTimeMs;
      const beatMoves = !prev || gameState.moves < prev.bestMoves;
      if (beatTime) isNewBest = true;
      records[key] = {
        bestTimeMs: beatTime ? elapsedMs : prev.bestTimeMs,
        bestMoves: beatMoves ? gameState.moves : prev.bestMoves
      };
      saveJSON(RECORDS_KEY, records);
    } else if (activeMode === 'daily') {
      const today = getUTCDateString();
      const alreadyDone = Boolean(dailyData.completed[dailyDate]);
      if (!alreadyDone || elapsedMs < dailyData.completed[dailyDate].timeMs) {
        dailyData.completed[dailyDate] = {
          timeMs: elapsedMs,
          moves: gameState.moves,
          theme: gameState.theme,
          difficulty: gameState.difficulty
        };
      }
      if (dailyDate === today && !alreadyDone) {
        const yesterday = prevUTCDate(today);
        if (dailyData.lastCompletedDate === yesterday) {
          dailyData.currentStreak += 1;
        } else if (dailyData.lastCompletedDate !== today) {
          dailyData.currentStreak = 1;
        }
        dailyData.lastCompletedDate = today;
        dailyData.bestStreak = Math.max(dailyData.bestStreak, dailyData.currentStreak);
      }
      saveJSON(DAILY_KEY, dailyData);
    }

    try {
      ctx?.recordArcadeResult?.({
        gameId: 'memory-match',
        mode: activeMode,
        result: 'win',
        xpBase: activeMode === 'daily' ? 45 : 30,
        statsPatch: {
          matchesFound: gameState?.totalPairs || 0,
          bestTimeSec: Math.max(1, Math.round(elapsedMs / 1000)),
          moves: gameState?.moves || 0,
        },
        dailyDateStr: activeMode === 'daily' ? dailyDate : null,
        dailyPayload: activeMode === 'daily' ? { timeMs: elapsedMs, moves: gameState?.moves || 0 } : null,
      });
    } catch {
      // Ignore host callback errors
    }
  }

  function startNewGame() {
    clearMismatchTimer();
    stopTimer();
    startTimeMs = null;
    elapsedMs = 0;
    isNewBest = false;
    justMatchedIndices = new Set();

    if (activeMode === 'daily') {
      const puzzle = getDailyMemoryPuzzle(dailyDate);
      selectedTheme = puzzle.theme;
      selectedDifficulty = puzzle.difficulty;
      gameState = createGame({
        mode: 'daily',
        theme: puzzle.theme,
        difficulty: puzzle.difficulty,
        seed: puzzle.seed
      });
    } else if (activeMode === 'online') {
      if (onlineRole === 'host' && conn && conn.open) {
        gameState = createGame({
          mode: 'online',
          theme: selectedTheme,
          difficulty: selectedDifficulty
        });
        broadcastHostState();
      } else {
        gameState = null;
      }
    } else {
      gameState = createGame({
        mode: activeMode,
        theme: selectedTheme,
        difficulty: selectedDifficulty
      });
    }

    render();
  }

  function broadcastHostState() {
    if (onlineRole !== 'host' || !conn || !conn.open || !gameState) return;
    // CRITICAL SECURITY RULE: only send getPublicState(gameState) to guest
    conn.send({
      type: 'state',
      state: getPublicState(gameState),
      elapsedMs
    });
  }

  function handleLocalOrHostFlip(index, actorTurn = null) {
    if (!gameState || gameState.over || mismatchTimeout) return;
    if (activeMode === 'online') {
      if (onlineRole !== 'host') return;
      if (actorTurn !== null && gameState.turn !== actorTurn) return;
    }

    const res = flipCard(gameState, index);
    if (!res.flipped) return;

    startTimerIfNeeded();
    if (!muted) sfx.flip();

    if (res.pairResolved) {
      if (res.matched) {
        const last = gameState.lastMatch;
        if (last) {
          justMatchedIndices = new Set(last.indices);
        }
        if (!muted) sfx.match(gameState.streaks[gameState.turn]);
        if (res.over) {
          stopTimer();
          if (startTimeMs) elapsedMs = Date.now() - startTimeMs;
          if (!muted) sfx.win();
          recordSoloWin();
        }
      } else {
        if (!muted) sfx.mismatch();
        mismatchTimeout = setTimeout(() => {
          mismatchTimeout = null;
          if (destroyed || !gameState) return;
          resolveMismatch(gameState);
          if (activeMode === 'online' && onlineRole === 'host') {
            broadcastHostState();
          }
          render();
        }, MISMATCH_DELAY_MS);
      }
    }

    if (activeMode === 'online' && onlineRole === 'host') {
      broadcastHostState();
    }
    render();
  }

  function onCardClick(index) {
    if (!gameState || gameState.over || mismatchTimeout) return;

    if (activeMode === 'online') {
      if (onlineRole === 'host') {
        if (gameState.turn !== 0) return;
        handleLocalOrHostFlip(index, 0);
      } else if (onlineRole === 'guest') {
        if (gameState.turn !== 1 || !conn || !conn.open) return;
        const card = gameState.cards[index];
        if (!card || card.matched || gameState.flipped.includes(index) || gameState.flipped.length >= 2) {
          return;
        }
        conn.send({ type: 'flip', index });
      }
      return;
    }

    handleLocalOrHostFlip(index);
  }

  function getPeerConstructor() {
    return ctx.getPeerClass?.() || globalThis.Peer || null;
  }

  function setupHostPeer() {
    const PeerClass = getPeerConstructor();
    if (!PeerClass) {
      onlineStatus = 'error';
      onlineStatusText = 'PeerJS is not available in this environment.';
      render();
      return;
    }

    cleanupPeer();
    onlineRole = 'host';
    roomCode = generateRoomCode();
    onlineStatus = 'hosting';
    onlineStatusText = `Waiting for friend to join room ${roomCode}...`;
    render();

    try {
      peer = new PeerClass(`${PEER_PREFIX}${roomCode}`);
    } catch (err) {
      onlineStatus = 'error';
      onlineStatusText = `Could not start host: ${err?.message || 'Unknown error'}`;
      render();
      return;
    }

    peer.on('open', () => {
      if (destroyed) return;
      onlineStatus = 'hosting';
      onlineStatusText = `Room ready! Share code ${roomCode} with your friend.`;
      render();
    });

    peer.on('connection', (incoming) => {
      if (destroyed) return;
      if (conn && conn.open) {
        incoming.close();
        return;
      }
      conn = incoming;
      conn.on('open', () => {
        if (destroyed) return;
        onlineStatus = 'connected';
        onlineStatusText = 'Friend connected! You are Player 1 (Host).';
        startNewGame();
      });
      conn.on('data', (msg) => {
        if (destroyed || !msg || typeof msg !== 'object') return;
        if (msg.type === 'chat' && msg.message && typeof msg.message.text === 'string') {
          window.dispatchEvent(new CustomEvent('dropfour:chat', { detail: { gameId: 'memory-match', ...msg.message } }));
          if (conn?.open) { try { conn.send({ type: 'chat', message: msg.message }); } catch {} }
        } else if (msg.type === 'flip' && Number.isInteger(msg.index)) {
          handleLocalOrHostFlip(msg.index, 1);
        } else if (msg.type === 'rematch') {
          startNewGame();
        }
      });
      conn.on('close', () => {
        if (destroyed) return;
        onlineStatus = 'error';
        onlineStatusText = 'Friend disconnected.';
        stopTimer();
        render();
      });
    });

    peer.on('disconnected', () => {
      if (destroyed || !peer || peer.destroyed) return;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try { peer.reconnect(); } catch {}
      }
    });

    peer.on('error', (err) => {
      if (destroyed) return;
      onlineStatus = 'error';
      onlineStatusText = `Connection error: ${err?.type || err?.message || 'Peer error'}`;
      render();
    });
  }

  function joinGuestPeer() {
    const code = joinInput.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (code.length !== 4) {
      showToast('Enter a 4-letter room code');
      return;
    }

    const PeerClass = getPeerConstructor();
    if (!PeerClass) {
      onlineStatus = 'error';
      onlineStatusText = 'PeerJS is not available in this environment.';
      render();
      return;
    }

    cleanupPeer();
    onlineRole = 'guest';
    roomCode = code;
    onlineStatus = 'connecting';
    onlineStatusText = `Connecting to room ${code}...`;
    render();

    try {
      peer = new PeerClass();
    } catch (err) {
      onlineStatus = 'error';
      onlineStatusText = `Could not start client: ${err?.message || 'Unknown error'}`;
      render();
      return;
    }

    peer.on('open', () => {
      if (destroyed) return;
      conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
      conn.on('open', () => {
        if (destroyed) return;
        onlineStatus = 'connected';
        onlineStatusText = 'Connected! You are Player 2 (Guest).';
        render();
      });
      conn.on('data', (msg) => {
        if (destroyed || !msg || typeof msg !== 'object') return;
        if (msg.type === 'chat' && msg.message && typeof msg.message.text === 'string') {
          window.dispatchEvent(new CustomEvent('dropfour:chat', { detail: { gameId: 'memory-match', ...msg.message } }));
        } else if (msg.type === 'state' && msg.state) {
          const prevFlippedLen = gameState?.flipped?.length || 0;
          const prevMatchedLen = gameState?.matchedIds?.length || 0;
          gameState = msg.state;
          elapsedMs = msg.elapsedMs || elapsedMs;
          if (!gameState.over && gameState.moves > 0 && !timerInterval) {
            startTimerIfNeeded();
          }
          if (gameState.over) stopTimer();

          if (gameState.matchedIds.length > prevMatchedLen) {
            justMatchedIndices = new Set(gameState.lastMatch?.indices || []);
            if (!muted) {
              if (gameState.over) sfx.win();
              else sfx.match(gameState.streaks?.[gameState.turn] || 1);
            }
          } else if (gameState.flipped.length > prevFlippedLen) {
            if (!muted) sfx.flip();
          }
          render();
        }
      });
      conn.on('close', () => {
        if (destroyed) return;
        onlineStatus = 'error';
        onlineStatusText = 'Host disconnected.';
        stopTimer();
        render();
      });
    });

    peer.on('disconnected', () => {
      if (destroyed || !peer || peer.destroyed) return;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try { peer.reconnect(); } catch {}
      }
    });

    peer.on('error', (err) => {
      if (destroyed) return;
      onlineStatus = 'error';
      onlineStatusText = `Could not connect: ${err?.type || err?.message || 'Peer error'}`;
      render();
    });
  }

  function shareResults() {
    if (!gameState) return;
    const themeLabel = THEMES[gameState.theme]?.label || gameState.theme;
    const diffLabel = DIFFICULTIES[gameState.difficulty]?.label || gameState.difficulty;
    let text = '';

    if (activeMode === 'daily') {
      const puzzle = getDailyMemoryPuzzle(dailyDate);
      text = `Memory Match Duel 🧠\nDaily #${puzzle.puzzleNumber} (${puzzle.dateStr})\n⏱️ ${formatTime(elapsedMs)} • 🎯 ${gameState.moves} moves • 🔥 ${dailyData.currentStreak}-day streak`;
    } else if (activeMode === 'local' || activeMode === 'online') {
      const winnerLabel =
        gameState.winner === 'draw'
          ? "It's a Draw!"
          : gameState.winner === 0
            ? 'Player 1 Wins!'
            : 'Player 2 Wins!';
      text = `Memory Match Duel 🧠 (${themeLabel})\n${winnerLabel} (${gameState.scores[0]}–${gameState.scores[1]}) in ${gameState.moves} moves`;
    } else {
      text = `Memory Match Duel 🧠\n${themeLabel} • ${diffLabel}\n⏱️ ${formatTime(elapsedMs)} • 🎯 ${gameState.moves} moves`;
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast('Results copied to clipboard!'),
        () => showToast('Could not copy results')
      );
    } else {
      showToast('Clipboard unavailable');
    }
  }

  function renderCalendarHTML() {
    const todayStr = getUTCDateString();
    const [yStr, mStr] = todayStr.split('-');
    const baseDate = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + calendarMonthOffset, 1));
    const year = baseDate.getUTCFullYear();
    const month = baseDate.getUTCMonth();
    const monthName = baseDate.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const firstWeekday = baseDate.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    let cells = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
      .map((d) => `<div class="mm-cal-head">${d}</div>`)
      .join('');

    for (let i = 0; i < firstWeekday; i++) {
      cells += '<div></div>';
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isFuture = dStr > todayStr;
      const isDone = Boolean(dailyData.completed[dStr]);
      const isSel = dStr === dailyDate;
      cells += `<button type="button" class="mm-cal-day ${isDone ? 'is-done' : ''} ${isSel ? 'is-selected' : ''}" data-cal-date="${dStr}" ${isFuture ? 'disabled' : ''}>${day}</button>`;
    }

    return `
      <div class="mm-card-panel">
        <div class="mm-controls">
          <button type="button" class="mm-btn mm-btn-sm" data-cal-nav="-1">◀ Prev</button>
          <strong>${monthName} (UTC)</strong>
          <button type="button" class="mm-btn mm-btn-sm" data-cal-nav="1" ${calendarMonthOffset >= 0 ? 'disabled' : ''}>Next ▶</button>
        </div>
        <div class="mm-calendar">${cells}</div>
      </div>
    `;
  }

  function render() {
    if (destroyed) return;

    const isDuel = activeMode === 'local' || activeMode === 'online';
    const currentRecord = records[`${selectedTheme}:${selectedDifficulty}`];
    const puzzle = activeMode === 'daily' ? getDailyMemoryPuzzle(dailyDate) : null;

    let controlsHTML = '';
    if (activeMode === 'solo' || activeMode === 'local') {
      controlsHTML = `
        <div class="mm-card-panel mm-controls">
          <div class="mm-control-group">
            <span class="mm-label">Theme</span>
            <select class="mm-select" data-mm-theme>
              ${THEME_IDS.map((id) => `<option value="${id}" ${id === selectedTheme ? 'selected' : ''}>${THEMES[id].icon} ${THEMES[id].label}</option>`).join('')}
            </select>
            <span class="mm-label">Size</span>
            <select class="mm-select" data-mm-diff>
              ${DIFFICULTY_IDS.map((id) => `<option value="${id}" ${id === selectedDifficulty ? 'selected' : ''}>${DIFFICULTIES[id].label}</option>`).join('')}
            </select>
          </div>
          <div class="mm-control-group">
            ${activeMode === 'solo' && currentRecord ? `<span class="mm-badge">Best: ${formatTime(currentRecord.bestTimeMs)} · ${currentRecord.bestMoves}m</span>` : ''}
            <button type="button" class="mm-btn mm-btn-primary mm-btn-sm" data-mm-restart>New Deal</button>
          </div>
        </div>
      `;
    } else if (activeMode === 'daily') {
      const doneInfo = dailyData.completed[dailyDate];
      controlsHTML = `
        <div class="mm-banner">
          <div>
            <strong>Daily Puzzle #${puzzle.puzzleNumber}</strong>
            <span class="mm-badge">${puzzle.dateStr} UTC</span>
            <span class="mm-badge">${THEMES[puzzle.theme].icon} ${THEMES[puzzle.theme].label} · ${DIFFICULTIES[puzzle.difficulty].label}</span>
          </div>
          <div class="mm-daily-stats">
            <span>🔥 Streak: ${dailyData.currentStreak}</span>
            <span>🏆 Best: ${dailyData.bestStreak}</span>
            ${doneInfo ? `<span>✅ ${formatTime(doneInfo.timeMs)}</span>` : ''}
            <button type="button" class="mm-btn mm-btn-sm" data-mm-toggle-cal>${showCalendar ? 'Hide Calendar' : '📅 Calendar'}</button>
          </div>
        </div>
        ${showCalendar ? renderCalendarHTML() : ''}
      `;
    } else if (activeMode === 'online') {
      const dotClass = onlineStatus === 'connected' ? 'is-ok' : onlineStatus === 'error' ? 'is-err' : '';
      controlsHTML = `
        <div class="mm-card-panel mm-online-box">
          <div class="mm-online-row">
            <span class="mm-status-dot ${dotClass}"></span>
            <strong>${onlineStatusText}</strong>
          </div>
          ${onlineStatus !== 'connected' ? `
            <div class="mm-online-row">
              <select class="mm-select" data-mm-theme>
                ${THEME_IDS.map((id) => `<option value="${id}" ${id === selectedTheme ? 'selected' : ''}>${THEMES[id].icon} ${THEMES[id].label}</option>`).join('')}
              </select>
              <select class="mm-select" data-mm-diff>
                ${DIFFICULTY_IDS.map((id) => `<option value="${id}" ${id === selectedDifficulty ? 'selected' : ''}>${DIFFICULTIES[id].label}</option>`).join('')}
              </select>
              <button type="button" class="mm-btn mm-btn-primary" data-mm-host>Create Room</button>
              ${roomCode && onlineRole === 'host' ? `<span class="mm-code-pill">${roomCode}</span><button type="button" class="mm-btn mm-btn-sm" data-mm-copy-code>Copy</button>` : ''}
            </div>
            <div class="mm-online-row">
              <input class="mm-input" type="text" maxlength="4" placeholder="CODE" value="${joinInput}" data-mm-join-input />
              <button type="button" class="mm-btn" data-mm-join>Join Room</button>
            </div>
          ` : `
            <div class="mm-online-row" style="justify-content: space-between;">
              <span class="mm-badge">Room ${roomCode} · ${onlineRole === 'host' ? 'Host (P1)' : 'Guest (P2)'}</span>
              <button type="button" class="mm-btn mm-btn-sm" data-mm-leave-room>Leave Room</button>
            </div>
          `}
        </div>
      `;
    }

    let hudHTML = '';
    if (gameState) {
      if (isDuel) {
        const p1Label = activeMode === 'online' ? (onlineRole === 'host' ? 'You (P1)' : 'Host (P1)') : 'Player 1';
        const p2Label = activeMode === 'online' ? (onlineRole === 'guest' ? 'You (P2)' : 'Friend (P2)') : 'Player 2';
        const myTurnOnline = activeMode === 'online' && ((onlineRole === 'host' && gameState.turn === 0) || (onlineRole === 'guest' && gameState.turn === 1));
        const turnMsg = gameState.over
          ? ''
          : activeMode === 'online'
            ? (myTurnOnline ? 'Your turn — flip 2 cards!' : 'Opponent is thinking…')
            : `${gameState.turn === 0 ? p1Label : p2Label}'s turn`;

        hudHTML = `
          <div class="mm-hud mm-hud-duel">
            <div class="mm-player-pill ${!gameState.over && gameState.turn === 0 ? 'is-turn' : ''}">
              <span class="mm-player-name">🔵 ${p1Label}</span>
              <span class="mm-player-score">${gameState.scores[0]}</span>
            </div>
            <div class="mm-stat">
              <span class="mm-stat-label">Time</span>
              <span class="mm-stat-val" data-mm-timer>${formatTime(elapsedMs)}</span>
            </div>
            <div class="mm-player-pill ${!gameState.over && gameState.turn === 1 ? 'is-turn' : ''}">
              <span class="mm-player-name">🟣 ${p2Label}</span>
              <span class="mm-player-score">${gameState.scores[1]}</span>
            </div>
          </div>
          <div class="mm-turn-banner">${turnMsg}</div>
        `;
      } else {
        const pairsFound = gameState.matchedIds.length / 2;
        hudHTML = `
          <div class="mm-hud">
            <div class="mm-stat">
              <span class="mm-stat-label">Pairs</span>
              <span class="mm-stat-val">${pairsFound} / ${gameState.totalPairs}</span>
            </div>
            <div class="mm-stat">
              <span class="mm-stat-label">Moves</span>
              <span class="mm-stat-val">${gameState.moves}</span>
            </div>
            <div class="mm-stat">
              <span class="mm-stat-label">Time</span>
              <span class="mm-stat-val" data-mm-timer>${formatTime(elapsedMs)}</span>
            </div>
          </div>
        `;
      }
    }

    let boardHTML = '';
    if (gameState) {
      const flippedSet = new Set(gameState.flipped);
      const canClickOnline =
        activeMode !== 'online' ||
        (onlineRole === 'host' && gameState.turn === 0) ||
        (onlineRole === 'guest' && gameState.turn === 1);

      const cardsHTML = gameState.cards
        .map((card, idx) => {
          const isFlipped = flippedSet.has(idx);
          const isMatched = card.matched;
          const isJustMatched = justMatchedIndices.has(idx);
          const disabled =
            gameState.over ||
            isMatched ||
            isFlipped ||
            Boolean(mismatchTimeout) ||
            !canClickOnline;
          const cls = [
            'mm-card',
            isFlipped ? 'is-flipped' : '',
            isMatched ? 'is-matched' : '',
            isJustMatched ? 'is-just-matched' : ''
          ]
            .filter(Boolean)
            .join(' ');

          return `
            <button type="button" class="${cls}" data-card-idx="${idx}" aria-label="Card ${idx + 1}" ${disabled ? 'disabled' : ''}>
              <div class="mm-card-inner">
                <div class="mm-card-face mm-card-back">?</div>
                <div class="mm-card-face mm-card-front">${card.symbol || ''}</div>
              </div>
            </button>
          `;
        })
        .join('');

      boardHTML = `
        <div class="mm-card-panel">
          <div class="mm-board cols-${gameState.cols}">${cardsHTML}</div>
        </div>
      `;
    }

    let gameOverHTML = '';
    if (gameState && gameState.over) {
      let title = '🎉 Puzzle Complete!';
      if (isDuel) {
        if (gameState.winner === 'draw') {
          title = '🤝 It’s a Draw!';
        } else if (activeMode === 'online') {
          const iWon = (onlineRole === 'host' && gameState.winner === 0) || (onlineRole === 'guest' && gameState.winner === 1);
          title = iWon ? '🏆 You Won the Duel!' : '😅 Opponent Won!';
        } else {
          title = gameState.winner === 0 ? '🏆 Player 1 Wins!' : '🏆 Player 2 Wins!';
        }
      }

      const accuracy = gameState.moves > 0 ? Math.round((gameState.totalPairs / gameState.moves) * 100) : 100;
      const sub = isDuel
        ? `Final Score: ${gameState.scores[0]} – ${gameState.scores[1]} · ${gameState.moves} moves · ${formatTime(elapsedMs)}`
        : `Completed in ${formatTime(elapsedMs)} · ${gameState.moves} moves (${accuracy}% accuracy)${isNewBest ? ' · 🌟 New Best!' : ''}`;

      gameOverHTML = `
        <div class="mm-gameover">
          <div class="mm-gameover-title">${title}</div>
          <div class="mm-gameover-sub">${sub}</div>
          <div class="mm-actions-row">
            <button type="button" class="mm-btn mm-btn-primary" data-mm-rematch>🔁 Rematch</button>
            <button type="button" class="mm-btn" data-mm-share>📤 Share Results</button>
          </div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="mm-root">
        <div class="mm-header">
          <div class="mm-title-wrap">
            <h2 class="mm-title">🧠 Memory Match Duel</h2>
          </div>
          <div class="mm-header-actions">
            <button type="button" class="mm-btn mm-btn-sm" data-mm-mute aria-label="Toggle sound">${muted ? '🔇 Muted' : '🔊 Sound'}</button>
            ${typeof ctx.onExit === 'function' ? '<button type="button" class="mm-btn mm-btn-sm" data-mm-exit>← Hub</button>' : ''}
          </div>
        </div>

        <div class="mm-tabs" role="tablist">
          <button type="button" class="mm-tab ${activeMode === 'solo' ? 'is-active' : ''}" data-mm-mode="solo">🎯 Solo</button>
          <button type="button" class="mm-tab ${activeMode === 'daily' ? 'is-active' : ''}" data-mm-mode="daily">📅 Daily</button>
          <button type="button" class="mm-tab ${activeMode === 'local' ? 'is-active' : ''}" data-mm-mode="local">👥 2P Local</button>
          <button type="button" class="mm-tab ${activeMode === 'online' ? 'is-active' : ''}" data-mm-mode="online">🌐 Online Duel</button>
        </div>

        ${controlsHTML}
        ${hudHTML}
        ${gameOverHTML}
        ${boardHTML}
      </div>
      ${toastMsg ? `<div class="mm-toast" role="status">${toastMsg}</div>` : ''}
    `;

    justMatchedIndices = new Set();
  }

  function handleContainerClick(e) {
    const target = e.target.closest('button');
    if (!target) return;

    if (target.hasAttribute('data-mm-exit')) {
      ctx.onExit?.();
      return;
    }

    if (target.hasAttribute('data-mm-mute')) {
      muted = !muted;
      saveJSON(MUTE_KEY, muted);
      render();
      return;
    }

    if (target.hasAttribute('data-mm-mode')) {
      const nextMode = target.getAttribute('data-mm-mode');
      if (nextMode && nextMode !== activeMode) {
        if (activeMode === 'online') cleanupPeer();
        activeMode = nextMode;
        showCalendar = false;
        startNewGame();
      }
      return;
    }

    if (target.hasAttribute('data-mm-restart')) {
      startNewGame();
      return;
    }

    if (target.hasAttribute('data-mm-rematch')) {
      if (activeMode === 'online') {
        if (onlineRole === 'host') startNewGame();
        else if (onlineRole === 'guest' && conn?.open) conn.send({ type: 'rematch' });
      } else {
        startNewGame();
      }
      return;
    }

    if (target.hasAttribute('data-mm-share')) {
      shareResults();
      return;
    }

    if (target.hasAttribute('data-mm-toggle-cal')) {
      showCalendar = !showCalendar;
      render();
      return;
    }

    if (target.hasAttribute('data-cal-nav')) {
      const delta = Number(target.getAttribute('data-cal-nav'));
      calendarMonthOffset = Math.min(0, calendarMonthOffset + delta);
      render();
      return;
    }

    if (target.hasAttribute('data-cal-date')) {
      dailyDate = target.getAttribute('data-cal-date');
      startNewGame();
      return;
    }

    if (target.hasAttribute('data-mm-host')) {
      setupHostPeer();
      return;
    }

    if (target.hasAttribute('data-mm-copy-code')) {
      if (navigator.clipboard?.writeText && roomCode) {
        navigator.clipboard.writeText(roomCode).then(
          () => showToast(`Copied room code ${roomCode}`),
          () => showToast(`Room code: ${roomCode}`)
        );
      }
      return;
    }

    if (target.hasAttribute('data-mm-join')) {
      joinGuestPeer();
      return;
    }

    if (target.hasAttribute('data-mm-leave-room')) {
      cleanupPeer();
      gameState = null;
      stopTimer();
      render();
      return;
    }

    if (target.hasAttribute('data-card-idx')) {
      const idx = Number(target.getAttribute('data-card-idx'));
      onCardClick(idx);
    }
  }

  function handleContainerChange(e) {
    const target = e.target;
    if (target.hasAttribute('data-mm-theme')) {
      selectedTheme = target.value;
      if (activeMode !== 'online') startNewGame();
      return;
    }
    if (target.hasAttribute('data-mm-diff')) {
      selectedDifficulty = target.value;
      if (activeMode !== 'online') startNewGame();
      return;
    }
  }

  function handleContainerInput(e) {
    const target = e.target;
    if (target.hasAttribute('data-mm-join-input')) {
      joinInput = target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      target.value = joinInput;
    }
  }

  container.addEventListener('click', handleContainerClick);
  container.addEventListener('change', handleContainerChange);
  container.addEventListener('input', handleContainerInput);

  startNewGame();

  function onVisibilityReconnect() {
    if (destroyed || !peer || peer.destroyed) return;
    if (document.visibilityState === 'visible' && peer.disconnected) {
      try { peer.reconnect(); } catch {}
    }
  }
  document.addEventListener('visibilitychange', onVisibilityReconnect);

  function onGameChatSend(event) {
    if (event.detail?.gameId === 'memory-match' && activeMode === 'online' && conn?.open) {
      try { conn.send({ type: 'chat', message: event.detail.message }); } catch {}
    }
  }
  window.addEventListener('gamechat:send', onGameChatSend);

  return {
    destroy() {
      destroyed = true;
      window.removeEventListener('gamechat:send', onGameChatSend);
      document.removeEventListener('visibilitychange', onVisibilityReconnect);
      stopTimer();
      clearMismatchTimer();
      clearTimeout(toastTimeout);
      cleanupPeer();
      sfx.close();
      container.removeEventListener('click', handleContainerClick);
      container.removeEventListener('change', handleContainerChange);
      container.removeEventListener('input', handleContainerInput);
      container.innerHTML = '';
      if (createdStyle && styleEl && styleEl.parentNode) {
        styleEl.parentNode.removeChild(styleEl);
      }
    }
  };
}
