/**
 * Word Hunt — UI & Game Controller
 * Exports mount(container, ctx) returning { destroy() }.
 */

import {
  THEME_NAMES,
  DIFFICULTIES,
  generatePuzzle,
  getDailyWordHunt,
  getUtcDateStr,
  snapLineCells,
  checkSelection,
  formatTime,
  formatShareText,
} from './engine.js';

const STYLE_ID = 'word-hunt-scoped-styles';
const DAILY_STORAGE_KEY = 'wh-daily-history-v1';

const WORD_COLORS = [
  { bg: 'rgba(124, 92, 255, 0.24)', border: '#7c5cff', text: '#4c2fd6' },
  { bg: 'rgba(18, 184, 134, 0.24)', border: '#12b886', text: '#087f5b' },
  { bg: 'rgba(255, 77, 109, 0.22)', border: '#ff4d6d', text: '#c92a49' },
  { bg: 'rgba(58, 134, 255, 0.22)', border: '#3a86ff', text: '#1864ab' },
  { bg: 'rgba(245, 159, 0, 0.24)', border: '#f59f00', text: '#b36b00' },
  { bg: 'rgba(174, 62, 201, 0.22)', border: '#ae3ec9', text: '#862e9c' },
  { bg: 'rgba(16, 152, 173, 0.22)', border: '#1098ad', text: '#0b7285' },
  { bg: 'rgba(247, 103, 7, 0.22)', border: '#f76707', text: '#bd4600' },
];

const SCOPED_CSS = `
.wh-root {
  --wh-accent: var(--bd, #7c5cff);
  --wh-accent-dark: var(--bd2, #5f3dc4);
  --wh-card: var(--card, #ffffff);
  --wh-ink: var(--ink, #1f1638);
  --wh-mute: var(--mute, #6b6382);
  --wh-line: var(--line, #e3dff0);
  --wh-soft: var(--soft, #f3efff);
  width: 100%;
  max-width: 640px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--wh-ink);
  font-family: inherit;
}

.wh-card {
  background: var(--wh-card);
  border: 1.5px solid var(--wh-line);
  border-radius: 22px;
  padding: 16px;
  box-shadow: 0 10px 26px -14px rgba(25, 28, 31, 0.18);
}

.wh-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.wh-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.wh-title {
  font-size: 1.25rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.wh-btn {
  appearance: none;
  border: 1.5px solid var(--wh-line);
  background: var(--wh-card);
  color: var(--wh-ink);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 14px;
  cursor: pointer;
  touch-action: manipulation;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
}

.wh-btn:hover {
  border-color: var(--wh-accent);
  background: var(--wh-soft);
}

.wh-btn:active {
  transform: scale(0.97);
}

.wh-btn-primary {
  background: var(--wh-accent);
  border-color: var(--wh-accent);
  color: #fff;
}

.wh-btn-primary:hover {
  background: var(--wh-accent-dark);
  border-color: var(--wh-accent-dark);
}

.wh-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wh-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.wh-seg {
  display: inline-flex;
  background: var(--wh-soft);
  padding: 3px;
  border-radius: 12px;
  gap: 3px;
  flex-wrap: wrap;
}

.wh-seg-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--wh-mute);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  min-height: 38px;
  padding: 7px 12px;
  border-radius: 10px;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.15s ease, color 0.15s ease;
}

.wh-seg-btn.active {
  background: var(--wh-card);
  color: var(--wh-ink);
  box-shadow: 0 2px 6px rgba(31, 22, 56, 0.08);
}

.wh-select {
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--wh-ink);
  background: var(--wh-soft);
  border: 1.5px solid var(--wh-line);
  border-radius: 12px;
  min-height: 40px;
  padding: 6px 12px;
  cursor: pointer;
}

.wh-hud {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.wh-stat {
  background: var(--wh-soft);
  border-radius: 12px;
  padding: 8px 10px;
  text-align: center;
}

.wh-stat-lbl {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--wh-mute);
}

.wh-stat-val {
  font-size: 1rem;
  font-weight: 700;
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

.wh-stat-val.warn {
  color: var(--err, #e03131);
  animation: wh-pulse 0.8s ease-in-out infinite;
}

@keyframes wh-pulse {
  50% { opacity: 0.6; }
}

.wh-daily-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wh-daily-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.85rem;
  font-weight: 600;
}

.wh-calendar {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 5px;
}

.wh-cal-day {
  height: 26px;
  border-radius: 7px;
  background: var(--wh-soft);
  border: 1px solid var(--wh-line);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--wh-mute);
}

.wh-cal-day.done {
  background: var(--ok, #12b886);
  border-color: var(--ok, #12b886);
  color: #fff;
}

.wh-cal-day.today {
  outline: 2px solid var(--wh-accent);
  outline-offset: 1px;
  color: var(--wh-ink);
}

.wh-cal-day.today.done {
  color: #fff;
}

.wh-board-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.wh-grid {
  width: 100%;
  max-width: 460px;
  aspect-ratio: 1;
  display: grid;
  grid-template-columns: repeat(var(--wh-size, 10), 1fr);
  gap: 4px;
  padding: 8px;
  background: var(--wh-soft);
  border: 1.5px solid var(--wh-line);
  border-radius: 16px;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  position: relative;
}

.wh-grid.shake {
  animation: wh-shake 0.28s ease;
}

@keyframes wh-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-5px); }
  75% { transform: translateX(5px); }
}

.wh-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--wh-card);
  border: 1.5px solid transparent;
  border-radius: 8px;
  font-weight: 700;
  font-size: clamp(0.85rem, 3.2vw, 1.25rem);
  color: var(--wh-ink);
  cursor: pointer;
  transition: transform 0.1s ease, background 0.12s ease, border-color 0.12s ease;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.wh-grid[data-size="12"] .wh-cell {
  font-size: clamp(0.74rem, 2.6vw, 1.05rem);
  border-radius: 6px;
}

.wh-cell.found {
  background: var(--wh-found-bg);
  border-color: var(--wh-found-border);
  color: var(--wh-found-text);
}

.wh-cell.tap-anchor {
  border-color: var(--wh-accent);
  box-shadow: 0 0 0 2px rgba(124, 92, 255, 0.25);
}

.wh-cell.selecting {
  background: var(--wh-accent);
  border-color: var(--wh-accent-dark);
  color: #fff;
  transform: scale(1.06);
  z-index: 2;
}

.wh-selection-preview {
  min-height: 24px;
  font-size: 0.92rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--wh-accent-dark);
  text-align: center;
}

.wh-words {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}

.wh-word-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 0.82rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  background: var(--wh-soft);
  border: 1.5px solid var(--wh-line);
  color: var(--wh-ink);
  transition: opacity 0.2s ease, transform 0.15s ease;
}

.wh-word-chip.found {
  text-decoration: line-through;
  opacity: 0.75;
  background: var(--wh-found-bg);
  border-color: var(--wh-found-border);
  color: var(--wh-found-text);
}

.wh-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  background: linear-gradient(135deg, rgba(124, 92, 255, 0.1), rgba(18, 184, 134, 0.1));
  border: 1.5px solid var(--wh-accent);
}

.wh-banner h3 {
  font-size: 1.2rem;
}

.wh-banner-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.wh-hint {
  font-size: 0.78rem;
  color: var(--wh-mute);
  text-align: center;
}

@media (max-width: 460px) {
  .wh-card {
    padding: 13px 12px;
    border-radius: 20px;
  }
  .wh-hud {
    grid-template-columns: repeat(2, 1fr);
  }
  .wh-grid {
    gap: 3px;
    padding: 5px;
    border-radius: 14px;
  }
  .wh-word-chip {
    padding: 6px 11px;
    font-size: 0.84rem;
  }
}
`;

function loadDailyHistory() {
  try {
    const raw = localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDailyCompletion(dateStr, score, timeSec) {
  try {
    const history = loadDailyHistory();
    history[dateStr] = {
      completedAt: new Date().toISOString(),
      score,
      timeSec,
    };
    localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function shiftUtcDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function computeDailyStreak(history, todayStr) {
  let streak = 0;
  let cursor = history[todayStr] ? todayStr : shiftUtcDate(todayStr, -1);
  while (history[cursor]) {
    streak++;
    cursor = shiftUtcDate(cursor, -1);
  }
  return streak;
}

function injectStyles() {
  let styleEl = document.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = SCOPED_CSS;
    document.head.appendChild(styleEl);
  }
  return styleEl;
}

/**
 * Mount the Word Hunt game inside `container`.
 * @param {HTMLElement} container
 * @param {object} [ctx]
 * @returns {{ destroy: () => void }}
 */
export function mount(container, ctx = {}) {
  if (!container) {
    throw new Error('Word Hunt mount() requires a valid container element');
  }

  const styleEl = injectStyles();
  const ac = new AbortController();
  const { signal } = ac;

  let mode = (ctx?.initialMode === 'relaxed' || ctx?.initialMode === 'timed' || ctx?.initialMode === 'daily')
    ? ctx.initialMode
    : 'daily'; // 'daily' | 'relaxed' | 'timed'
  let difficulty = 'medium'; // 'easy' | 'medium' | 'hard'
  let themeFilter = 'random';
  let timedDuration = 90; // 90 | 120

  let puzzle = null;
  let foundWords = new Map(); // word -> { colorIdx, cells }
  let cellColors = new Map(); // cellIdx -> colorIdx
  let score = 0;
  let elapsedSec = 0;
  let remainingSec = 90;
  let status = 'playing'; // 'playing' | 'won' | 'lost'
  let timerId = null;

  // Pointer & tap selection state
  let dragging = false;
  let activePointerId = null;
  let dragStartIdx = null;
  let selectedCells = [];
  let tapStartIdx = null;
  let didDragMove = false;

  // Build static shell
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'wh-root';
  root.innerHTML = `
    <div class="wh-card wh-controls">
      <div class="wh-topbar">
        <div class="wh-title-wrap">
          <button type="button" class="wh-btn" data-action="exit">← Hub</button>
          <h2 class="wh-title">🔎 Word Hunt</h2>
        </div>
        <button type="button" class="wh-btn" data-action="new">New Puzzle</button>
      </div>
      <div class="wh-row">
        <div class="wh-seg" role="tablist" aria-label="Game Mode">
          <button type="button" class="wh-seg-btn" data-mode="daily">Daily</button>
          <button type="button" class="wh-seg-btn" data-mode="relaxed">Relaxed</button>
          <button type="button" class="wh-seg-btn" data-mode="timed">Timed</button>
        </div>
        <div class="wh-seg" data-role="diff-group" aria-label="Difficulty">
          <button type="button" class="wh-seg-btn" data-diff="easy">Easy</button>
          <button type="button" class="wh-seg-btn" data-diff="medium">Medium</button>
          <button type="button" class="wh-seg-btn" data-diff="hard">Hard</button>
        </div>
      </div>
      <div class="wh-row" data-role="extra-controls">
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.82rem;font-weight:600;">
          Theme:
          <select class="wh-select" data-role="theme-select">
            <option value="random">Random</option>
            ${THEME_NAMES.map((t) => `<option value="${t}">${t}</option>`).join('')}
          </select>
        </label>
        <div class="wh-seg" data-role="timed-group" hidden aria-label="Timer Duration">
          <button type="button" class="wh-seg-btn" data-dur="90">90s</button>
          <button type="button" class="wh-seg-btn" data-dur="120">120s</button>
        </div>
      </div>
    </div>

    <div class="wh-card wh-hud">
      <div class="wh-stat">
        <div class="wh-stat-lbl">Theme</div>
        <div class="wh-stat-val" data-hud="theme">—</div>
      </div>
      <div class="wh-stat">
        <div class="wh-stat-lbl">Found</div>
        <div class="wh-stat-val" data-hud="found">0/0</div>
      </div>
      <div class="wh-stat">
        <div class="wh-stat-lbl" data-hud="time-lbl">Time</div>
        <div class="wh-stat-val" data-hud="time">00:00</div>
      </div>
      <div class="wh-stat">
        <div class="wh-stat-lbl">Score</div>
        <div class="wh-stat-val" data-hud="score">0</div>
      </div>
    </div>

    <div class="wh-card wh-daily-panel" data-role="daily-panel" hidden>
      <div class="wh-daily-head">
        <span data-role="streak-text">🔥 Streak: 0 days</span>
        <span style="color:var(--wh-mute);font-size:0.78rem;">Last 21 UTC Days</span>
      </div>
      <div class="wh-calendar" data-role="daily-calendar"></div>
    </div>

    <div class="wh-card wh-banner" data-role="banner" hidden>
      <h3 data-role="banner-title">Puzzle Complete!</h3>
      <p data-role="banner-sub" style="font-size:0.9rem;color:var(--wh-mute);"></p>
      <div class="wh-banner-actions">
        <button type="button" class="wh-btn wh-btn-primary" data-action="play-again">Play Again</button>
        <button type="button" class="wh-btn" data-action="share">Share Results</button>
      </div>
    </div>

    <div class="wh-card wh-board-wrap">
      <div class="wh-selection-preview" data-role="preview" aria-live="polite"></div>
      <div class="wh-grid" data-role="grid" role="grid" aria-label="Word Hunt Letter Grid"></div>
      <div class="wh-words" data-role="words"></div>
      <div class="wh-hint">Drag across letters or tap start &amp; end letters to select a word.</div>
    </div>
  `;
  container.appendChild(root);

  const gridEl = root.querySelector('[data-role="grid"]');
  const wordsEl = root.querySelector('[data-role="words"]');
  const previewEl = root.querySelector('[data-role="preview"]');
  const bannerEl = root.querySelector('[data-role="banner"]');
  const bannerTitleEl = root.querySelector('[data-role="banner-title"]');
  const bannerSubEl = root.querySelector('[data-role="banner-sub"]');
  const dailyPanelEl = root.querySelector('[data-role="daily-panel"]');
  const dailyCalendarEl = root.querySelector('[data-role="daily-calendar"]');
  const streakTextEl = root.querySelector('[data-role="streak-text"]');
  const diffGroupEl = root.querySelector('[data-role="diff-group"]');
  const extraControlsEl = root.querySelector('[data-role="extra-controls"]');
  const timedGroupEl = root.querySelector('[data-role="timed-group"]');
  const themeSelectEl = root.querySelector('[data-role="theme-select"]');
  const newBtnEl = root.querySelector('[data-action="new"]');

  const hudThemeEl = root.querySelector('[data-hud="theme"]');
  const hudFoundEl = root.querySelector('[data-hud="found"]');
  const hudTimeLblEl = root.querySelector('[data-hud="time-lbl"]');
  const hudTimeEl = root.querySelector('[data-hud="time"]');
  const hudScoreEl = root.querySelector('[data-hud="score"]');

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      if (status !== 'playing') return;
      elapsedSec += 1;
      if (mode === 'timed') {
        remainingSec = Math.max(0, remainingSec - 1);
        if (remainingSec <= 10 && remainingSec > 0) {
          ctx?.audio?.tick?.();
        }
        if (remainingSec === 0) {
          handleTimeUp();
        }
      }
      renderHud();
    }, 1000);
  }

  function renderDailyPanel() {
    const showDaily = mode === 'daily';
    dailyPanelEl.hidden = !showDaily;
    if (!showDaily) return;

    const todayStr = getUtcDateStr();
    const history = loadDailyHistory();
    const streak = computeDailyStreak(history, todayStr);
    streakTextEl.textContent = `🔥 Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`;

    dailyCalendarEl.innerHTML = '';
    for (let offset = -20; offset <= 0; offset++) {
      const dStr = shiftUtcDate(todayStr, offset);
      const dayNum = Number(dStr.slice(8, 10));
      const cell = document.createElement('div');
      cell.className = 'wh-cal-day';
      if (history[dStr]) cell.classList.add('done');
      if (offset === 0) cell.classList.add('today');
      cell.title = `${dStr}${history[dStr] ? ' (Completed)' : ''}`;
      cell.textContent = String(dayNum);
      dailyCalendarEl.appendChild(cell);
    }
  }

  function renderControls() {
    root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    root.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === difficulty);
      btn.disabled = mode === 'daily';
      btn.style.opacity = mode === 'daily' ? '0.55' : '1';
    });
    root.querySelectorAll('[data-dur]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.dur) === timedDuration);
    });

    const isDaily = mode === 'daily';
    diffGroupEl.title = isDaily ? 'Daily puzzle is always Medium (10×10)' : '';
    extraControlsEl.hidden = isDaily;
    timedGroupEl.hidden = mode !== 'timed';
    newBtnEl.hidden = isDaily;
  }

  function renderHud() {
    hudThemeEl.textContent = puzzle ? puzzle.theme : '—';
    hudFoundEl.textContent = `${foundWords.size}/${puzzle ? puzzle.words.length : 0}`;
    hudScoreEl.textContent = String(score);

    if (mode === 'timed') {
      hudTimeLblEl.textContent = 'Left';
      hudTimeEl.textContent = formatTime(remainingSec);
      hudTimeEl.classList.toggle('warn', status === 'playing' && remainingSec <= 15);
    } else {
      hudTimeLblEl.textContent = 'Time';
      hudTimeEl.textContent = formatTime(elapsedSec);
      hudTimeEl.classList.remove('warn');
    }
  }

  function renderGrid() {
    if (!puzzle) return;
    gridEl.style.setProperty('--wh-size', String(puzzle.size));
    gridEl.dataset.size = String(puzzle.size);
    gridEl.innerHTML = '';

    for (let i = 0; i < puzzle.grid.length; i++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'wh-cell';
      cell.dataset.idx = String(i);
      cell.setAttribute('role', 'gridcell');
      cell.textContent = puzzle.grid[i];
      gridEl.appendChild(cell);
    }
    updateCellHighlights();
  }

  function updateCellHighlights() {
    const selectedSet = new Set(selectedCells);
    const cells = gridEl.children;
    for (let i = 0; i < cells.length; i++) {
      const el = cells[i];
      const fIdx = cellColors.get(i);
      const isFound = fIdx !== undefined;
      el.classList.toggle('found', isFound);
      if (isFound) {
        const pal = WORD_COLORS[fIdx % WORD_COLORS.length];
        el.style.setProperty('--wh-found-bg', pal.bg);
        el.style.setProperty('--wh-found-border', pal.border);
        el.style.setProperty('--wh-found-text', pal.text);
      } else {
        el.style.removeProperty('--wh-found-bg');
        el.style.removeProperty('--wh-found-border');
        el.style.removeProperty('--wh-found-text');
      }

      el.classList.toggle('selecting', selectedSet.has(i));
      el.classList.toggle('tap-anchor', tapStartIdx === i && !dragging);
    }

    if (selectedCells.length > 0 && puzzle) {
      previewEl.textContent = selectedCells.map((idx) => puzzle.grid[idx]).join('');
    } else if (tapStartIdx !== null && puzzle) {
      previewEl.textContent = `${puzzle.grid[tapStartIdx]}…`;
    } else {
      previewEl.textContent = '';
    }
  }

  function renderWords() {
    if (!puzzle) return;
    wordsEl.innerHTML = '';
    for (const entry of puzzle.words) {
      const chip = document.createElement('span');
      chip.className = 'wh-word-chip';
      const foundInfo = foundWords.get(entry.word);
      if (foundInfo) {
        const pal = WORD_COLORS[foundInfo.colorIdx % WORD_COLORS.length];
        chip.classList.add('found');
        chip.style.setProperty('--wh-found-bg', pal.bg);
        chip.style.setProperty('--wh-found-border', pal.border);
        chip.style.setProperty('--wh-found-text', pal.text);
      }
      chip.textContent = entry.word;
      wordsEl.appendChild(chip);
    }
  }

  function finishGame(won) {
    status = won ? 'won' : 'lost';
    stopTimer();

    const totalWords = puzzle.words.length;
    const wordsFoundCount = foundWords.size;

    if (won) {
      // Time bonus on win
      const timeBonus = mode === 'timed'
        ? remainingSec * 5
        : Math.max(0, 180 - elapsedSec);
      score += timeBonus;

      if (mode === 'daily') {
        saveDailyCompletion(puzzle.dateStr, score, elapsedSec);
        renderDailyPanel();
        ctx?.audio?.dailyComplete?.();
      } else {
        ctx?.audio?.win?.();
      }
      ctx?.fx?.celebrate?.('#7c5cff', gridEl);
    } else {
      ctx?.audio?.lose?.();
    }

    renderHud();

    ctx?.recordArcadeResult?.({
      gameId: 'word-hunt',
      mode,
      result: won ? 'win' : 'loss',
      xpBase: won ? (mode === 'daily' ? 45 : 30) : 10,
      statsPatch: {
        wordsFound: wordsFoundCount,
        bestScore: score,
        bestTimeSec: won ? elapsedSec : null,
        durationSec: elapsedSec,
      },
      dailyDateStr: won && mode === 'daily' ? (puzzle.dateStr || null) : null,
      dailyPayload: won && mode === 'daily' ? { score, timeSec: elapsedSec } : null,
    });

    bannerEl.hidden = false;
    bannerTitleEl.textContent = won
      ? (mode === 'daily' ? '🎉 Daily Word Hunt Complete!' : '🎉 All Words Found!')
      : '⏱ Time’s Up!';
    bannerSubEl.textContent = `${wordsFoundCount}/${totalWords} words • ${formatTime(elapsedSec)} • ${score} pts`;
  }

  function handleTimeUp() {
    if (status !== 'playing') return;
    finishGame(false);
  }

  function submitSelection(cells) {
    if (status !== 'playing' || !puzzle || cells.length < 2) {
      return;
    }

    const res = checkSelection(puzzle, cells, foundWords.keys());
    if (res.valid) {
      const colorIdx = foundWords.size;
      foundWords.set(res.word, { colorIdx, cells: res.cells });
      for (const idx of res.cells) {
        if (!cellColors.has(idx)) {
          cellColors.set(idx, colorIdx);
        }
      }
      const diffMult = puzzle.difficulty === 'hard' ? 1.5 : puzzle.difficulty === 'easy' ? 1 : 1.25;
      score += Math.round(res.word.length * 20 * diffMult);
      ctx?.audio?.pop?.();
      ctx?.audio?.vibrate?.(18);
      renderWords();
      renderHud();
      updateCellHighlights();

      if (foundWords.size === puzzle.words.length) {
        finishGame(true);
      }
    } else {
      ctx?.audio?.err?.();
      gridEl.classList.remove('shake');
      void gridEl.offsetWidth;
      gridEl.classList.add('shake');
    }
  }

  function startNewPuzzle() {
    stopTimer();
    foundWords = new Map();
    cellColors = new Map();
    score = 0;
    elapsedSec = 0;
    remainingSec = timedDuration;
    status = 'playing';
    dragging = false;
    activePointerId = null;
    dragStartIdx = null;
    selectedCells = [];
    tapStartIdx = null;
    bannerEl.hidden = true;

    if (mode === 'daily') {
      puzzle = getDailyWordHunt(getUtcDateStr());
      difficulty = 'medium';
    } else {
      puzzle = generatePuzzle({
        difficulty,
        theme: themeFilter === 'random' ? undefined : themeFilter,
      });
    }

    renderControls();
    renderDailyPanel();
    renderHud();
    renderGrid();
    renderWords();
    startTimer();
  }

  function getCellIndexFromPoint(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY);
    const cell = el?.closest?.('.wh-cell');
    if (!cell || !gridEl.contains(cell)) return null;
    const idx = Number(cell.dataset.idx);
    return Number.isInteger(idx) ? idx : null;
  }

  // Pointer drag + tap-to-select fallback
  gridEl.addEventListener('pointerdown', (e) => {
    if (status !== 'playing') return;
    const cell = e.target.closest('.wh-cell');
    if (!cell) return;

    ctx?.audio?.unlock?.();
    const idx = Number(cell.dataset.idx);
    if (!Number.isInteger(idx)) return;

    e.preventDefault();
    dragging = true;
    didDragMove = false;
    activePointerId = e.pointerId;
    dragStartIdx = idx;
    selectedCells = [idx];

    try {
      gridEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    updateCellHighlights();
  }, { signal });

  gridEl.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId || status !== 'playing') return;
    const hoveredIdx = getCellIndexFromPoint(e.clientX, e.clientY);
    if (hoveredIdx === null) return;
    if (hoveredIdx !== dragStartIdx) {
      didDragMove = true;
    }
    const nextCells = snapLineCells(puzzle.size, dragStartIdx, hoveredIdx);
    if (
      nextCells.length !== selectedCells.length ||
      nextCells.some((v, i) => v !== selectedCells[i])
    ) {
      selectedCells = nextCells;
      updateCellHighlights();
    }
  }, { signal });

  function endPointerDrag(e) {
    if (!dragging || e.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;

    const cellsToCheck = [...selectedCells];
    selectedCells = [];

    if (didDragMove && cellsToCheck.length >= 2) {
      tapStartIdx = null;
      submitSelection(cellsToCheck);
    } else if (dragStartIdx !== null) {
      // Single tap: accessible start -> end cell selection
      if (tapStartIdx === null) {
        tapStartIdx = dragStartIdx;
        ctx?.audio?.click?.();
      } else if (tapStartIdx === dragStartIdx) {
        tapStartIdx = null;
      } else {
        const line = snapLineCells(puzzle.size, tapStartIdx, dragStartIdx);
        tapStartIdx = null;
        submitSelection(line);
      }
    }

    dragStartIdx = null;
    updateCellHighlights();
  }

  gridEl.addEventListener('pointerup', endPointerDrag, { signal });
  gridEl.addEventListener('pointercancel', endPointerDrag, { signal });

  // Keyboard fallback for accessibility
  gridEl.addEventListener('keydown', (e) => {
    if (status !== 'playing') return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const cell = e.target.closest('.wh-cell');
    if (!cell) return;
    e.preventDefault();
    const idx = Number(cell.dataset.idx);
    if (!Number.isInteger(idx)) return;

    if (tapStartIdx === null) {
      tapStartIdx = idx;
      ctx?.audio?.click?.();
    } else if (tapStartIdx === idx) {
      tapStartIdx = null;
    } else {
      const line = snapLineCells(puzzle.size, tapStartIdx, idx);
      tapStartIdx = null;
      submitSelection(line);
    }
    updateCellHighlights();
  }, { signal });

  // Controls delegation
  root.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-mode]');
    if (modeBtn) {
      const nextMode = modeBtn.dataset.mode;
      if (nextMode && nextMode !== mode) {
        mode = nextMode;
        ctx?.audio?.click?.();
        startNewPuzzle();
      }
      return;
    }

    const diffBtn = e.target.closest('[data-diff]');
    if (diffBtn && mode !== 'daily') {
      const nextDiff = diffBtn.dataset.diff;
      if (nextDiff && nextDiff !== difficulty) {
        difficulty = nextDiff;
        ctx?.audio?.click?.();
        startNewPuzzle();
      }
      return;
    }

    const durBtn = e.target.closest('[data-dur]');
    if (durBtn && mode === 'timed') {
      const nextDur = Number(durBtn.dataset.dur);
      if (nextDur && nextDur !== timedDuration) {
        timedDuration = nextDur;
        ctx?.audio?.click?.();
        startNewPuzzle();
      }
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'exit') {
      ctx?.audio?.click?.();
      ctx?.onExit?.();
    } else if (action === 'new' || action === 'play-again') {
      ctx?.audio?.click?.();
      startNewPuzzle();
    } else if (action === 'share') {
      ctx?.audio?.click?.();
      const history = loadDailyHistory();
      const streak = mode === 'daily' ? computeDailyStreak(history, getUtcDateStr()) : 0;
      const text = formatShareText(puzzle, {
        timeSec: elapsedSec,
        score,
        streak,
        foundCount: foundWords.size,
      });
      if (typeof ctx?.shareText === 'function') {
        ctx.shareText(text, 'Word Hunt result copied!');
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
    }
  }, { signal });

  themeSelectEl.addEventListener('change', (e) => {
    themeFilter = e.target.value;
    if (mode !== 'daily') {
      startNewPuzzle();
    }
  }, { signal });

  // Initialize first puzzle
  startNewPuzzle();

  return {
    destroy() {
      stopTimer();
      ac.abort();
      if (styleEl && styleEl.parentNode) {
        styleEl.parentNode.removeChild(styleEl);
      }
      container.innerHTML = '';
    },
  };
}
