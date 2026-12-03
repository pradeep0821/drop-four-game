/**
 * Reflex Rush — High-precision reaction speed game module.
 * Exports mount(container, ctx) returning { destroy() }.
 */

import {
  TOTAL_ROUNDS,
  calculateStats,
  compareDuelPlayers,
  formatShareText,
  getDailyReflexConfig,
  getRandomRoundDelay,
  getRatingLabel,
  getUTCDateString,
  isValidReactionMs
} from './engine.js';

const STORAGE_KEY = 'reflex_rush_v1_state';
const MAX_HISTORY = 30;
const DEBOUNCE_AFTER_TAP_MS = 280;

const memoryFallback = new Map();

function readStore() {
  const defaults = {
    bestSingleMs: null,
    bestAvgMs: null,
    bestScore: 0,
    totalRuns: 0,
    dailyStreak: 0,
    bestDailyStreak: 0,
    lastDailyDate: null,
    dailyHistory: {},
    history: []
  };

  try {
    const raw = typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage.getItem(STORAGE_KEY)
      : memoryFallback.get(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      ...defaults,
      ...parsed,
      dailyHistory: parsed.dailyHistory && typeof parsed.dailyHistory === 'object' ? parsed.dailyHistory : {},
      history: Array.isArray(parsed.history) ? parsed.history : []
    };
  } catch {
    return defaults;
  }
}

function writeStore(data) {
  try {
    const serialized = JSON.stringify(data);
    memoryFallback.set(STORAGE_KEY, serialized);
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota or security errors
  }
}

function addUTCDays(dateStr, deltaDays) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) return dateStr;
  return getUTCDateString(new Date(ms + deltaDays * 86400000));
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SCOPED_CSS = `
.rr-root {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--ink, #1e1b2e);
  font-family: inherit;
}

.rr-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.rr-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rr-title {
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  display: flex;
  align-items: center;
  gap: 6px;
}

.rr-btn {
  appearance: none;
  border: 1.5px solid var(--line, #dcd8eb);
  background: var(--card, #ffffff);
  color: var(--ink, #1e1b2e);
  font: inherit;
  font-weight: 700;
  font-size: 0.92rem;
  min-height: 44px;
  padding: 10px 16px;
  border-radius: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
  touch-action: manipulation;
}

.rr-btn:hover {
  border-color: var(--bd, #6c5ce7);
}

.rr-btn:active {
  transform: scale(0.97);
}

.rr-btn-primary {
  background: var(--bd, #6c5ce7);
  border-color: var(--bd, #6c5ce7);
  color: #ffffff;
}

.rr-btn-primary:hover {
  background: var(--bd2, #5849d6);
}

.rr-btn-sm {
  padding: 6px 11px;
  font-size: 0.82rem;
  border-radius: 10px;
}

.rr-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  background: var(--card, #ffffff);
  border: 1px solid var(--line, #dcd8eb);
  padding: 5px;
  border-radius: 14px;
}

.rr-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--mute, #6b6880);
  font: inherit;
  font-weight: 700;
  font-size: 0.88rem;
  min-height: 42px;
  padding: 8px 10px;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
  touch-action: manipulation;
}

.rr-tab.active {
  background: var(--bd, #6c5ce7);
  color: #ffffff;
}

.rr-card {
  background: var(--card, #ffffff);
  border: 1.5px solid var(--line, #dcd8eb);
  border-radius: 22px;
  padding: 16px;
  box-shadow: 0 10px 26px -14px rgba(25, 28, 31, 0.18);
}

.rr-modes {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

@media (max-width: 560px) {
  .rr-modes {
    grid-template-columns: 1fr;
  }
}

.rr-mode-btn {
  appearance: none;
  text-align: left;
  border: 2px solid var(--line, #dcd8eb);
  background: var(--card, #ffffff);
  color: var(--ink, #1e1b2e);
  border-radius: 14px;
  padding: 12px 13px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font: inherit;
  transition: border-color 0.15s ease, background 0.15s ease, transform 0.12s ease;
  touch-action: manipulation;
}

.rr-mode-btn:hover {
  border-color: var(--bd, #6c5ce7);
}

.rr-mode-btn.active {
  border-color: var(--bd, #6c5ce7);
  background: var(--soft, #f3f0ff);
}

.rr-mode-title {
  font-weight: 800;
  font-size: 0.95rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.rr-mode-sub {
  font-size: 0.78rem;
  color: var(--mute, #6b6880);
}

.rr-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.72rem;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--soft, #f3f0ff);
  color: var(--bd2, #5849d6);
}

.rr-badge-ok {
  background: #e6fcf5;
  color: #099268;
}

.rr-badge-warn {
  background: #fff3bf;
  color: #d9480f;
}

.rr-progress-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.rr-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.rr-pill {
  min-width: 54px;
  padding: 5px 9px;
  border-radius: 10px;
  font-size: 0.78rem;
  font-weight: 800;
  text-align: center;
  background: var(--bg, #f6f7fc);
  border: 1px solid var(--line, #dcd8eb);
  color: var(--mute, #6b6880);
}

.rr-pill.current {
  border-color: var(--bd, #6c5ce7);
  color: var(--bd2, #5849d6);
  background: var(--soft, #f3f0ff);
}

.rr-pill.done {
  background: #e6fcf5;
  border-color: #63e6be;
  color: #087f5b;
}

.rr-pad {
  position: relative;
  min-height: 290px;
  border-radius: 22px;
  padding: 24px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  touch-action: manipulation;
  transition: transform 0.08s ease, box-shadow 0.15s ease;
  box-shadow: 0 12px 30px rgba(18, 16, 40, 0.12);
}

.rr-pad:active {
  transform: scale(0.992);
}

.rr-pad.state-ready,
.rr-pad.state-round_result {
  background: linear-gradient(135deg, #4c3fb8, #6c5ce7);
  color: #ffffff;
}

.rr-pad.state-waiting {
  background: linear-gradient(135deg, #c92a2a, #e67700);
  color: #ffffff;
  animation: rr-pulse 1.2s ease-in-out infinite alternate;
}

.rr-pad.state-signal {
  background: linear-gradient(135deg, #099268, #12b886);
  color: #ffffff;
}

.rr-pad.state-false_start,
.rr-pad.state-invalid_tap {
  background: linear-gradient(135deg, #b91c1c, #dc2626);
  color: #ffffff;
}

.rr-pad.state-interrupted {
  background: linear-gradient(135deg, #495057, #343a40);
  color: #ffffff;
}

@keyframes rr-pulse {
  from { filter: brightness(1); }
  to { filter: brightness(1.07); }
}

.rr-pad-icon {
  font-size: 2.6rem;
  line-height: 1;
}

.rr-pad-main {
  font-size: clamp(1.55rem, 4.5vw, 2.3rem);
  font-weight: 900;
  letter-spacing: -0.02em;
}

.rr-pad-sub {
  font-size: 0.98rem;
  opacity: 0.92;
  max-width: 420px;
}

.rr-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

@media (max-width: 520px) {
  .rr-stat-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.rr-stat-box {
  background: var(--bg, #f6f7fc);
  border: 1px solid var(--line, #dcd8eb);
  border-radius: 12px;
  padding: 10px;
  text-align: center;
}

.rr-stat-val {
  font-size: 1.2rem;
  font-weight: 900;
  color: var(--ink, #1e1b2e);
}

.rr-stat-lbl {
  font-size: 0.74rem;
  color: var(--mute, #6b6880);
  font-weight: 700;
}

.rr-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.rr-duel-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

@media (max-width: 500px) {
  .rr-duel-grid {
    grid-template-columns: 1fr;
  }
}

.rr-duel-card {
  border: 2px solid var(--line, #dcd8eb);
  border-radius: 14px;
  padding: 12px;
  background: var(--bg, #f6f7fc);
}

.rr-duel-card.winner {
  border-color: #12b886;
  background: #e6fcf5;
}

.rr-cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  margin-top: 10px;
}

.rr-cal-head {
  text-align: center;
  font-size: 0.72rem;
  font-weight: 800;
  color: var(--mute, #6b6880);
}

.rr-cal-day {
  aspect-ratio: 1;
  border-radius: 10px;
  border: 1px solid var(--line, #dcd8eb);
  background: var(--bg, #f6f7fc);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: 700;
}

.rr-cal-day.empty {
  border-color: transparent;
  background: transparent;
}

.rr-cal-day.today {
  border-color: var(--bd, #6c5ce7);
  box-shadow: inset 0 0 0 1px var(--bd, #6c5ce7);
}

.rr-cal-day.done {
  background: #12b886;
  border-color: #099268;
  color: #ffffff;
}

.rr-cal-ms {
  font-size: 0.62rem;
  font-weight: 800;
  opacity: 0.92;
}

.rr-history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.rr-history-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--bg, #f6f7fc);
  border: 1px solid var(--line, #dcd8eb);
  font-size: 0.86rem;
}

.rr-toast {
  position: fixed;
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  background: #1e1b2e;
  color: #ffffff;
  padding: 9px 16px;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 700;
  z-index: 9999;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}
`;

/**
 * Mounts Reflex Rush into `container`.
 * @param {HTMLElement} container
 * @param {object} [ctx={}]
 * @returns {{ destroy: () => void }}
 */
export function mount(container, ctx = {}) {
  if (!container) {
    throw new Error('Reflex Rush mount(container, ctx) requires a container element.');
  }

  let destroyed = false;
  let store = readStore();
  let activeTab = 'play'; // 'play' | 'daily' | 'records'
  let mode = (ctx?.initialMode === 'daily' || ctx?.initialMode === 'duel' || ctx?.initialMode === 'practice')
    ? ctx.initialMode
    : 'practice'; // 'practice' | 'daily' | 'duel'
  let padState = 'ready'; // 'ready' | 'waiting' | 'signal' | 'round_result' | 'false_start' | 'invalid_tap' | 'interrupted' | 'handoff' | 'summary'
  let waitTimer = null;
  let toastTimer = null;
  let signalAt = 0;
  let lastTransitionAt = 0;
  let lastRoundMs = null;
  let lastInvalidReason = '';
  let shareBannerMsg = '';

  // Active session state
  let currentRoundIndex = 0; // 0..TOTAL_ROUNDS-1
  let rounds = []; // valid ms numbers for active player
  let falseStarts = 0;
  let dailyConfig = getDailyReflexConfig(getUTCDateString());
  let duelPlayer = 1; // 1 | 2
  let duelResults = { 1: null, 2: null };
  let lastSummary = null;
  let calDate = new Date();

  const styleEl = document.createElement('style');
  styleEl.setAttribute('data-reflex-rush-style', 'true');
  styleEl.textContent = SCOPED_CSS;
  document.head.appendChild(styleEl);

  function clearWaitTimer() {
    if (waitTimer !== null) {
      clearTimeout(waitTimer);
      waitTimer = null;
    }
  }

  function showLocalToast(msg) {
    shareBannerMsg = msg;
    const existing = container.querySelector('.rr-toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'rr-toast';
    el.textContent = msg;
    container.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (!destroyed && el.parentNode) el.remove();
    }, 2400);
  }

  function resetRunState(newMode = mode) {
    clearWaitTimer();
    mode = newMode;
    padState = 'ready';
    currentRoundIndex = 0;
    rounds = [];
    falseStarts = 0;
    duelPlayer = 1;
    duelResults = { 1: null, 2: null };
    lastRoundMs = null;
    lastSummary = null;
    lastInvalidReason = '';
    dailyConfig = getDailyReflexConfig(getUTCDateString());
  }

  function startWaitingRound() {
    clearWaitTimer();
    padState = 'waiting';
    lastTransitionAt = performance.now();
    render();

    const delayMs = mode === 'daily'
      ? (dailyConfig.delays[currentRoundIndex] ?? getRandomRoundDelay())
      : getRandomRoundDelay();

    waitTimer = setTimeout(() => {
      waitTimer = null;
      if (destroyed || padState !== 'waiting' || document.hidden) return;
      padState = 'signal';
      signalAt = performance.now();
      render();
    }, delayMs);
  }

  function recordSoloResult(stats, isOfficialDaily) {
    store = readStore();
    const todayUTC = getUTCDateString();
    const prevBestSingle = store.bestSingleMs;
    const prevBestAvg = store.bestAvgMs;

    const isNewBestSingle = stats.bestMs !== null && (prevBestSingle === null || stats.bestMs < prevBestSingle);
    const isNewBestAvg = stats.avgMs !== null && (prevBestAvg === null || stats.avgMs < prevBestAvg);

    if (isNewBestSingle) store.bestSingleMs = stats.bestMs;
    if (isNewBestAvg) store.bestAvgMs = stats.avgMs;
    if (stats.score > store.bestScore) store.bestScore = stats.score;
    store.totalRuns += 1;

    if (isOfficialDaily && !store.dailyHistory[todayUTC]) {
      const yesterdayUTC = addUTCDays(todayUTC, -1);
      if (store.lastDailyDate === yesterdayUTC) {
        store.dailyStreak += 1;
      } else if (store.lastDailyDate !== todayUTC) {
        store.dailyStreak = 1;
      }
      store.bestDailyStreak = Math.max(store.bestDailyStreak, store.dailyStreak);
      store.lastDailyDate = todayUTC;
      store.dailyHistory[todayUTC] = {
        ...stats,
        rounds: [...rounds],
        completedAt: new Date().toISOString()
      };
    }

    store.history.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode: isOfficialDaily ? 'daily' : 'practice',
      dateStr: todayUTC,
      ...stats,
      rounds: [...rounds],
      timestamp: new Date().toISOString()
    });
    if (store.history.length > MAX_HISTORY) {
      store.history.length = MAX_HISTORY;
    }
    writeStore(store);

    try {
      ctx?.recordArcadeResult?.({
        gameId: 'reflex-rush',
        mode: isOfficialDaily ? 'daily' : 'practice',
        result: 'win',
        xpBase: isOfficialDaily ? 45 : 25,
        statsPatch: {
          bestMs: stats.bestMs,
          avgMs: stats.avgMs,
          bestScore: stats.score,
        },
        dailyDateStr: isOfficialDaily ? todayUTC : null,
        dailyPayload: isOfficialDaily ? { bestMs: stats.bestMs, avgMs: stats.avgMs, score: stats.score } : null,
      });
    } catch {
      // Ignore host callback errors
    }

    return { isNewBestSingle, isNewBestAvg };
  }

  function finishPlayerSet() {
    const stats = calculateStats(rounds, falseStarts);

    if (mode === 'duel') {
      duelResults[duelPlayer] = {
        ...stats,
        rounds: [...rounds]
      };
      if (duelPlayer === 1) {
        padState = 'handoff';
        render();
        return;
      }

      const comparison = compareDuelPlayers(duelResults[1], duelResults[2]);
      lastSummary = {
        mode: 'duel',
        p1: duelResults[1],
        p2: duelResults[2],
        comparison
      };
      padState = 'summary';

      store = readStore();
      store.totalRuns += 1;
      store.history.unshift({
        id: `${Date.now()}-duel`,
        mode: 'duel',
        dateStr: getUTCDateString(),
        bestMs: Math.min(duelResults[1].bestMs ?? 9999, duelResults[2].bestMs ?? 9999),
        avgMs: comparison.winner === 2 ? duelResults[2].avgMs : duelResults[1].avgMs,
        score: Math.max(duelResults[1].score, duelResults[2].score),
        ratingLabel: comparison.winner === 0 ? 'Tie' : `P${comparison.winner} Won`,
        falseStarts: duelResults[1].falseStarts + duelResults[2].falseStarts,
        timestamp: new Date().toISOString()
      });
      if (store.history.length > MAX_HISTORY) store.history.length = MAX_HISTORY;
      writeStore(store);

      try {
        ctx?.recordArcadeResult?.({
          gameId: 'reflex-rush',
          mode: 'duel',
          result: comparison.winner === 0 ? 'draw' : (comparison.winner === 1 ? 'win' : 'loss'),
          xpBase: 30,
          statsPatch: {
            bestScore: Math.max(duelResults[1].score, duelResults[2].score),
            bestMs: Math.min(duelResults[1].bestMs ?? 9999, duelResults[2].bestMs ?? 9999),
            avgMs: comparison.winner === 2 ? duelResults[2].avgMs : duelResults[1].avgMs,
          },
        });
      } catch {
        // Ignore host callback errors
      }

      render();
      return;
    }

    const todayUTC = getUTCDateString();
    const isOfficialDaily = mode === 'daily' && !store.dailyHistory[todayUTC];
    const pbFlags = recordSoloResult(stats, isOfficialDaily);

    lastSummary = {
      mode,
      isDaily: mode === 'daily',
      dateStr: dailyConfig.dateStr,
      streak: store.dailyStreak,
      rounds: [...rounds],
      ...stats,
      ...pbFlags
    };
    padState = 'summary';
    render();
  }

  function handlePadPointerDown(e) {
    if (destroyed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    const now = performance.now();

    if (padState === 'waiting') {
      clearWaitTimer();
      falseStarts += 1;
      padState = 'false_start';
      lastTransitionAt = now;
      render();
      return;
    }

    if (padState === 'signal') {
      const reactionMs = Math.round(now - signalAt);
      if (!isValidReactionMs(reactionMs)) {
        lastInvalidReason = reactionMs < 60
          ? `Measured ${reactionMs} ms (< 60 ms) — looks like an accidental double-tap. Retry round!`
          : `Measured ${reactionMs} ms (> 5000 ms) — round timed out. Retry round!`;
        padState = 'invalid_tap';
        lastTransitionAt = now;
        render();
        return;
      }

      rounds.push(reactionMs);
      lastRoundMs = reactionMs;
      lastTransitionAt = now;

      if (rounds.length >= TOTAL_ROUNDS) {
        finishPlayerSet();
      } else {
        currentRoundIndex = rounds.length;
        padState = 'round_result';
        render();
      }
      return;
    }

    // Prevent accidental double-tap from immediately arming the next round
    if (now - lastTransitionAt < DEBOUNCE_AFTER_TAP_MS) {
      return;
    }

    if (
      padState === 'ready' ||
      padState === 'round_result' ||
      padState === 'false_start' ||
      padState === 'invalid_tap' ||
      padState === 'interrupted'
    ) {
      startWaitingRound();
    }
  }

  async function handleShare(text) {
    try {
      if (typeof ctx?.shareText === 'function') {
        await ctx.shareText(text);
        showLocalToast('Results shared!');
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: 'Reflex Rush', text });
        showLocalToast('Results shared!');
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showLocalToast('Copied summary to clipboard!');
        return;
      }
    } catch {
      // Fall through to clipboard fallback
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showLocalToast('Copied summary to clipboard!');
        return;
      }
    } catch {
      // Ignore
    }
    showLocalToast('Copy not available in this browser');
  }

  function onVisibilityChange() {
    if (destroyed) return;
    if (document.hidden && (padState === 'waiting' || padState === 'signal')) {
      clearWaitTimer();
      padState = 'interrupted';
      lastTransitionAt = performance.now();
      render();
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  function renderPills(activeRounds, activeIndex) {
    const items = [];
    for (let i = 0; i < TOTAL_ROUNDS; i++) {
      const val = activeRounds[i];
      if (typeof val === 'number') {
        items.push(`<span class="rr-pill done">R${i + 1}: ${val}ms</span>`);
      } else if (i === activeIndex) {
        items.push(`<span class="rr-pill current">R${i + 1}</span>`);
      } else {
        items.push(`<span class="rr-pill">R${i + 1}</span>`);
      }
    }
    return items.join('');
  }

  function renderPlayView() {
    const todayUTC = getUTCDateString();
    const dailyDone = Boolean(store.dailyHistory[todayUTC]);
    const isRoundActive = padState === 'waiting' || padState === 'signal';

    const modeSelectorHtml = isRoundActive ? '' : `
      <div class="rr-modes" role="radiogroup" aria-label="Game mode">
        <button type="button" class="rr-mode-btn ${mode === 'practice' ? 'active' : ''}" data-mode="practice">
          <div class="rr-mode-title">⚡ Practice</div>
          <div class="rr-mode-sub">5 randomized rounds</div>
        </button>
        <button type="button" class="rr-mode-btn ${mode === 'daily' ? 'active' : ''}" data-mode="daily">
          <div class="rr-mode-title">
            <span>📅 Daily</span>
            ${dailyDone ? '<span class="rr-badge rr-badge-ok">Done ✓</span>' : '<span class="rr-badge">UTC</span>'}
          </div>
          <div class="rr-mode-sub">Daily #${dailyConfig.puzzleNumber} (${todayUTC})</div>
        </button>
        <button type="button" class="rr-mode-btn ${mode === 'duel' ? 'active' : ''}" data-mode="duel">
          <div class="rr-mode-title">⚔️ 2P Duel</div>
          <div class="rr-mode-sub">Pass &amp; Play (5 rounds each)</div>
        </button>
      </div>
    `;

    let bodyHtml = '';

    if (padState === 'handoff') {
      const p1 = duelResults[1];
      bodyHtml = `
        <div class="rr-card" style="text-align:center; display:flex; flex-direction:column; gap:14px;">
          <div style="font-size:2rem;">🤝</div>
          <h3 style="font-size:1.3rem; font-weight:900;">Player 1 Finished!</h3>
          <p style="color:var(--mute);">
            Player 1 posted <strong>${p1.avgMs ?? '--'} ms</strong> avg
            (Best: <strong>${p1.bestMs ?? '--'} ms</strong>, False Starts: ${p1.falseStarts}).
          </p>
          <p style="font-weight:700;">Pass the device to <strong>Player 2</strong>.</p>
          <div class="rr-actions">
            <button type="button" class="rr-btn rr-btn-primary" id="rrStartP2">Start Player 2's 5 Rounds</button>
          </div>
        </div>
      `;
    } else if (padState === 'summary' && lastSummary) {
      if (lastSummary.mode === 'duel') {
        const { p1, p2, comparison } = lastSummary;
        const winText = comparison.winner === 0
          ? '🤝 Match Draw!'
          : `🏆 Player ${comparison.winner} Wins!`;
        const duelShare = [
          '⚔️ Reflex Rush — 2P Duel',
          `${winText} (${comparison.reason})`,
          `P1: ${p1.avgMs ?? '--'} ms avg | ${p1.bestMs ?? '--'} ms best`,
          `P2: ${p2.avgMs ?? '--'} ms avg | ${p2.bestMs ?? '--'} ms best`
        ].join('\n');

        bodyHtml = `
          <div class="rr-card" style="display:flex; flex-direction:column; gap:14px;">
            <div style="text-align:center;">
              <div style="font-size:1.6rem; font-weight:900;">${winText}</div>
              <div style="color:var(--mute); font-weight:700;">${escapeHtml(comparison.reason)}</div>
            </div>
            <div class="rr-duel-grid">
              <div class="rr-duel-card ${comparison.winner === 1 ? 'winner' : ''}">
                <div style="font-weight:900; margin-bottom:6px;">Player 1 ${comparison.winner === 1 ? '👑' : ''}</div>
                <div>Avg: <strong>${p1.avgMs ?? '--'} ms</strong></div>
                <div>Best: <strong>${p1.bestMs ?? '--'} ms</strong></div>
                <div>Score: <strong>${p1.score} pts</strong></div>
                <div>False Starts: <strong>${p1.falseStarts}</strong></div>
              </div>
              <div class="rr-duel-card ${comparison.winner === 2 ? 'winner' : ''}">
                <div style="font-weight:900; margin-bottom:6px;">Player 2 ${comparison.winner === 2 ? '👑' : ''}</div>
                <div>Avg: <strong>${p2.avgMs ?? '--'} ms</strong></div>
                <div>Best: <strong>${p2.bestMs ?? '--'} ms</strong></div>
                <div>Score: <strong>${p2.score} pts</strong></div>
                <div>False Starts: <strong>${p2.falseStarts}</strong></div>
              </div>
            </div>
            <div class="rr-actions">
              <button type="button" class="rr-btn rr-btn-primary" id="rrPlayAgain">Rematch</button>
              <button type="button" class="rr-btn" id="rrShareBtn" data-share="${escapeHtml(duelShare)}">Share Duel</button>
            </div>
          </div>
        `;
      } else {
        const s = lastSummary;
        const shareStr = formatShareText({
          bestMs: s.bestMs,
          avgMs: s.avgMs,
          score: s.score,
          isDaily: s.isDaily,
          dateStr: s.dateStr,
          streak: s.streak,
          ratingLabel: s.ratingLabel,
          falseStarts: s.falseStarts
        });

        bodyHtml = `
          <div class="rr-card" style="display:flex; flex-direction:column; gap:14px;">
            <div style="text-align:center;">
              <div style="font-size:1.5rem; font-weight:900;">
                ${s.isDaily ? `📅 Daily #${dailyConfig.puzzleNumber} Complete!` : '⚡ 5-Round Sprint Complete!'}
              </div>
              <div style="margin-top:4px; display:flex; justify-content:center; gap:6px; flex-wrap:wrap;">
                <span class="rr-badge">${escapeHtml(s.ratingLabel)}</span>
                ${s.isNewBestAvg ? '<span class="rr-badge rr-badge-ok">🏆 New Best Avg!</span>' : ''}
                ${s.isNewBestSingle ? '<span class="rr-badge rr-badge-ok">⚡ New Best Single!</span>' : ''}
              </div>
            </div>

            <div class="rr-stat-grid">
              <div class="rr-stat-box">
                <div class="rr-stat-val">${s.avgMs ?? '--'} ms</div>
                <div class="rr-stat-lbl">Average</div>
              </div>
              <div class="rr-stat-box">
                <div class="rr-stat-val">${s.bestMs ?? '--'} ms</div>
                <div class="rr-stat-lbl">Best</div>
              </div>
              <div class="rr-stat-box">
                <div class="rr-stat-val">${s.score}</div>
                <div class="rr-stat-lbl">Score</div>
              </div>
              <div class="rr-stat-box">
                <div class="rr-stat-val">${s.falseStarts}</div>
                <div class="rr-stat-lbl">False Starts</div>
              </div>
            </div>

            <div class="rr-pills" style="justify-content:center;">
              ${renderPills(s.rounds, -1)}
            </div>

            <div class="rr-actions">
              <button type="button" class="rr-btn rr-btn-primary" id="rrPlayAgain">Play Again</button>
              <button type="button" class="rr-btn" id="rrShareBtn" data-share="${escapeHtml(shareStr)}">Share Results</button>
            </div>
          </div>
        `;
      }
    } else {
      const roundNum = currentRoundIndex + 1;
      const playerLabel = mode === 'duel' ? `Player ${duelPlayer} • ` : '';
      let icon = '⚡';
      let mainText = `${playerLabel}Tap to Start Round ${roundNum}/${TOTAL_ROUNDS}`;
      let subText = mode === 'daily'
        ? `Daily #${dailyConfig.puzzleNumber} — Wait for green, then tap as fast as you can.`
        : 'Wait for the pad to turn green, then tap immediately.';

      if (padState === 'waiting') {
        icon = '⏳';
        mainText = 'Wait for green…';
        subText = 'Do not tap until the screen flashes green!';
      } else if (padState === 'signal') {
        icon = '🟢';
        mainText = 'TAP NOW!';
        subText = 'React!';
      } else if (padState === 'round_result') {
        icon = lastRoundMs < 200 ? '🔥' : '🎯';
        mainText = `${lastRoundMs} ms`;
        subText = `${getRatingLabel(lastRoundMs)} • Tap anywhere on pad for Round ${roundNum}/${TOTAL_ROUNDS}`;
      } else if (padState === 'false_start') {
        icon = '⚠️';
        mainText = 'Too Soon! False Start';
        subText = `False starts: ${falseStarts} • Tap to retry Round ${roundNum}/${TOTAL_ROUNDS}`;
      } else if (padState === 'invalid_tap') {
        icon = '🛑';
        mainText = 'Invalid Measurement';
        subText = `${lastInvalidReason} Tap to retry Round ${roundNum}/${TOTAL_ROUNDS}`;
      } else if (padState === 'interrupted') {
        icon = '⏸️';
        mainText = 'Round Paused';
        subText = `Tab was backgrounded so timings stay honest. Tap to retry Round ${roundNum}/${TOTAL_ROUNDS}`;
      }

      bodyHtml = `
        <div class="rr-progress-row">
          <div style="font-weight:800; font-size:0.9rem;">
            ${mode === 'duel' ? `⚔️ Player ${duelPlayer} • ` : ''}Round ${roundNum} of ${TOTAL_ROUNDS}
          </div>
          <div class="rr-pills">${renderPills(rounds, currentRoundIndex)}</div>
        </div>

        <div class="rr-pad state-${padState}" id="rrPad" role="button" tabindex="0" aria-label="Reaction pad">
          <div class="rr-pad-icon">${icon}</div>
          <div class="rr-pad-main">${escapeHtml(mainText)}</div>
          <div class="rr-pad-sub">${escapeHtml(subText)}</div>
        </div>
      `;
    }

    return `${modeSelectorHtml}${bodyHtml}`;
  }

  function renderDailyView() {
    const todayUTC = getUTCDateString();
    const todayEntry = store.dailyHistory[todayUTC];
    const year = calDate.getUTCFullYear();
    const month = calDate.getUTCMonth();
    const monthName = new Date(Date.UTC(year, month, 1)).toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    });
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    const cells = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push('<div class="rr-cal-day empty"></div>');
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const entry = store.dailyHistory[ds];
      const isToday = ds === todayUTC;
      cells.push(`
        <div class="rr-cal-day ${entry ? 'done' : ''} ${isToday ? 'today' : ''}" title="${ds}${entry ? `: ${entry.avgMs} ms avg` : ''}">
          <span>${d}</span>
          ${entry ? `<span class="rr-cal-ms">${entry.avgMs}ms</span>` : ''}
        </div>
      `);
    }

    return `
      <div class="rr-card" style="display:flex; flex-direction:column; gap:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <h3 style="font-size:1.15rem; font-weight:900;">📅 Daily Reflex Challenge</h3>
            <div style="font-size:0.84rem; color:var(--mute);">
              Daily #${dailyConfig.puzzleNumber} (${todayUTC} UTC) • Streak: <strong>${store.dailyStreak}</strong> (Best: ${store.bestDailyStreak})
            </div>
          </div>
          <button type="button" class="rr-btn rr-btn-primary rr-btn-sm" id="rrGoDaily">
            ${todayEntry ? 'Replay Daily' : "Play Today's Daily"}
          </button>
        </div>

        ${todayEntry ? `
          <div class="rr-stat-grid">
            <div class="rr-stat-box"><div class="rr-stat-val">${todayEntry.avgMs} ms</div><div class="rr-stat-lbl">Today Avg</div></div>
            <div class="rr-stat-box"><div class="rr-stat-val">${todayEntry.bestMs} ms</div><div class="rr-stat-lbl">Today Best</div></div>
            <div class="rr-stat-box"><div class="rr-stat-val">${todayEntry.score}</div><div class="rr-stat-lbl">Score</div></div>
            <div class="rr-stat-box"><div class="rr-stat-val">${store.dailyStreak}🔥</div><div class="rr-stat-lbl">Streak</div></div>
          </div>
        ` : ''}

        <div>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <button type="button" class="rr-btn rr-btn-sm" id="rrCalPrev">◀</button>
            <strong>${monthName} (UTC)</strong>
            <button type="button" class="rr-btn rr-btn-sm" id="rrCalNext">▶</button>
          </div>
          <div class="rr-cal-grid">
            <div class="rr-cal-head">Su</div><div class="rr-cal-head">Mo</div><div class="rr-cal-head">Tu</div>
            <div class="rr-cal-head">We</div><div class="rr-cal-head">Th</div><div class="rr-cal-head">Fr</div><div class="rr-cal-head">Sa</div>
            ${cells.join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderRecordsView() {
    const historyRows = store.history.length === 0
      ? '<div style="color:var(--mute); font-size:0.9rem; padding:8px 0;">No runs recorded yet. Complete a 5-round set!</div>'
      : store.history.slice(0, 15).map((h) => `
          <div class="rr-history-item">
            <div>
              <strong>${h.mode === 'daily' ? '📅 Daily' : h.mode === 'duel' ? '⚔️ 2P Duel' : '⚡ Practice'}</strong>
              <span style="color:var(--mute); font-size:0.78rem; margin-left:6px;">${escapeHtml(h.dateStr || '')}</span>
            </div>
            <div style="text-align:right;">
              <strong>${h.avgMs ?? '--'} ms avg</strong>
              <span style="color:var(--mute); font-size:0.78rem; margin-left:6px;">Best ${h.bestMs ?? '--'} ms • ${h.score} pts</span>
            </div>
          </div>
        `).join('');

    return `
      <div class="rr-card" style="display:flex; flex-direction:column; gap:14px;">
        <h3 style="font-size:1.15rem; font-weight:900;">🏆 Personal Records</h3>
        <div class="rr-stat-grid">
          <div class="rr-stat-box">
            <div class="rr-stat-val">${store.bestSingleMs !== null ? `${store.bestSingleMs} ms` : '--'}</div>
            <div class="rr-stat-lbl">Best Single</div>
          </div>
          <div class="rr-stat-box">
            <div class="rr-stat-val">${store.bestAvgMs !== null ? `${store.bestAvgMs} ms` : '--'}</div>
            <div class="rr-stat-lbl">Best 5-Rd Avg</div>
          </div>
          <div class="rr-stat-box">
            <div class="rr-stat-val">${store.bestScore}</div>
            <div class="rr-stat-lbl">High Score</div>
          </div>
          <div class="rr-stat-box">
            <div class="rr-stat-val">${store.totalRuns}</div>
            <div class="rr-stat-lbl">Total Runs</div>
          </div>
        </div>
        <div>
          <h4 style="font-size:0.98rem; font-weight:800;">Recent History</h4>
          <div class="rr-history-list">${historyRows}</div>
        </div>
      </div>
    `;
  }

  function render() {
    if (destroyed) return;
    store = readStore();

    const pbBadge = store.bestAvgMs !== null
      ? `<span class="rr-badge">PB Avg: ${store.bestAvgMs} ms</span>`
      : '';

    let contentHtml = '';
    if (activeTab === 'play') contentHtml = renderPlayView();
    else if (activeTab === 'daily') contentHtml = renderDailyView();
    else contentHtml = renderRecordsView();

    container.innerHTML = `
      <div class="rr-root">
        <div class="rr-header">
          <div class="rr-header-left">
            ${typeof ctx?.onExit === 'function' ? '<button type="button" class="rr-btn rr-btn-sm" id="rrExitBtn">← Hub</button>' : ''}
            <div class="rr-title">⚡ Reflex Rush ${pbBadge}</div>
          </div>
        </div>

        <div class="rr-tabs" role="tablist">
          <button type="button" class="rr-tab ${activeTab === 'play' ? 'active' : ''}" data-tab="play">Play</button>
          <button type="button" class="rr-tab ${activeTab === 'daily' ? 'active' : ''}" data-tab="daily">Daily Calendar</button>
          <button type="button" class="rr-tab ${activeTab === 'records' ? 'active' : ''}" data-tab="records">Records</button>
        </div>

        ${contentHtml}
      </div>
    `;

    // Bind events
    const exitBtn = container.querySelector('#rrExitBtn');
    if (exitBtn) {
      exitBtn.addEventListener('click', () => {
        ctx?.onExit?.();
      });
    }

    container.querySelectorAll('.rr-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearWaitTimer();
        if (padState === 'waiting' || padState === 'signal') {
          padState = 'ready';
        }
        activeTab = btn.dataset.tab;
        render();
      });
    });

    container.querySelectorAll('.rr-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        resetRunState(btn.dataset.mode);
        render();
      });
    });

    const pad = container.querySelector('#rrPad');
    if (pad) {
      pad.addEventListener('pointerdown', handlePadPointerDown);
      pad.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handlePadPointerDown({ pointerType: 'keyboard', button: 0, preventDefault() {} });
        }
      });
    }

    const startP2Btn = container.querySelector('#rrStartP2');
    if (startP2Btn) {
      startP2Btn.addEventListener('click', () => {
        duelPlayer = 2;
        currentRoundIndex = 0;
        rounds = [];
        falseStarts = 0;
        padState = 'ready';
        lastTransitionAt = performance.now();
        render();
      });
    }

    const playAgainBtn = container.querySelector('#rrPlayAgain');
    if (playAgainBtn) {
      playAgainBtn.addEventListener('click', () => {
        resetRunState(mode);
        render();
      });
    }

    const shareBtn = container.querySelector('#rrShareBtn');
    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        handleShare(shareBtn.dataset.share || '');
      });
    }

    const goDailyBtn = container.querySelector('#rrGoDaily');
    if (goDailyBtn) {
      goDailyBtn.addEventListener('click', () => {
        activeTab = 'play';
        resetRunState('daily');
        render();
      });
    }

    const calPrev = container.querySelector('#rrCalPrev');
    if (calPrev) {
      calPrev.addEventListener('click', () => {
        calDate = new Date(Date.UTC(calDate.getUTCFullYear(), calDate.getUTCMonth() - 1, 1));
        render();
      });
    }

    const calNext = container.querySelector('#rrCalNext');
    if (calNext) {
      calNext.addEventListener('click', () => {
        calDate = new Date(Date.UTC(calDate.getUTCFullYear(), calDate.getUTCMonth() + 1, 1));
        render();
      });
    }
  }

  render();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearWaitTimer();
      clearTimeout(toastTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (styleEl.parentNode) styleEl.remove();
      container.innerHTML = '';
    }
  };
}
