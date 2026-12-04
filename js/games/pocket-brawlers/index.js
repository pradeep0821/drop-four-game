/**
 * @fileoverview Pocket Brawlers — Main UI, Game Loop, Modes, Persistence & Host Integration.
 * Exports `mount(container, ctx)` returning `{ destroy() }`.
 */

import {
  DEFAULT_ROUND_SEC,
  MAX_METER,
  ROUNDS_TO_WIN,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  TICK_RATE,
} from './config.js';
import { FIGHTERS, FIGHTER_MAP, getFighter } from './characters/roster.js';
import { decodeInput, EMPTY_INPUT, encodeInput, INPUT_BITS } from './engine/input.js';
import { createMatchState, replayMatch, step } from './engine/simulation.js';
import { ARENAS, getArena } from './arenas/arenas.js';
import { createFightRenderer } from './ui/renderer.js';
import { createCombatAudio } from './ui/audio-fx.js';
import {
  createHighlightRecorder,
  downloadResultCard,
  generateResultCardCanvas,
  shareResultCard,
} from './ui/results-card.js';
import { createAIController, createArcadeLadder } from './modes/ai.js';
import {
  evaluateTutorialStep,
  getMoveListForFighter,
  TRAINING_TUTORIALS,
} from './modes/training.js';
import {
  checkDailyObjective,
  formatDailyShareText,
  getDailyDuelConfig,
  getUTCDateString,
} from './modes/daily.js';
import { createPBTransport } from './network/transport.js';
import { createRollbackManager } from './network/rollback.js';

const STYLE_ID = 'pb-scoped-styles';
const STORAGE_KEYS = Object.freeze({
  STATS: 'pb_stats_v1',
  DAILY: 'pb_daily_v1',
  PREFS: 'pb_prefs_v1',
  REPLAYS: 'pb_replays_v1',
});

const DEFAULT_P1_BINDINGS = Object.freeze({
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  light: 'KeyJ',
  heavy: 'KeyK',
  special: 'KeyL',
  block: 'KeyU',
  dash: 'KeyI',
  ult: 'Space',
});

const DEFAULT_P2_BINDINGS = Object.freeze({
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  light: 'KeyN',
  heavy: 'KeyM',
  special: 'Comma',
  block: 'Period',
  dash: 'Slash',
  ult: 'Enter',
});

const ACTION_LABELS = Object.freeze([
  ['left', 'Move Left'],
  ['right', 'Move Right'],
  ['up', 'Jump'],
  ['down', 'Crouch'],
  ['light', 'Light Attack'],
  ['heavy', 'Heavy Attack'],
  ['special', 'Special'],
  ['block', 'Block'],
  ['dash', 'Dash'],
  ['ult', 'Ultimate'],
]);

/**
 * Safely reads and parses JSON from localStorage.
 * @template T
 * @param {string} key
 * @param {T} fallback
 * @returns {T}
 */
function readStorage(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Safely writes JSON to localStorage.
 * @param {string} key
 * @param {unknown} value
 */
function writeStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

/**
 * Loads persistent fighter & match statistics.
 * @returns {Object}
 */
function loadStats() {
  const base = {
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    kos: 0,
    bestCombo: 0,
    arcadeWins: 0,
    dailyCompleted: 0,
    fighterUsage: {},
  };
  const saved = readStorage(STORAGE_KEYS.STATS, null);
  return saved && typeof saved === 'object' ? { ...base, ...saved } : base;
}

/**
 * Loads persistent user preferences & keybindings.
 * @returns {Object}
 */
function loadPrefs() {
  const base = {
    controlMode: 'advanced',
    reducedShake: false,
    touchControls: 'auto',
    roundSeconds: DEFAULT_ROUND_SEC,
    p1Bindings: { ...DEFAULT_P1_BINDINGS },
    p2Bindings: { ...DEFAULT_P2_BINDINGS },
  };
  const saved = readStorage(STORAGE_KEYS.PREFS, null);
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    p1Bindings: { ...DEFAULT_P1_BINDINGS, ...(saved.p1Bindings || {}) },
    p2Bindings: { ...DEFAULT_P2_BINDINGS, ...(saved.p2Bindings || {}) },
  };
}

/**
 * Loads persistent Daily Duel history.
 * @returns {{ history: Record<string, Object> }}
 */
function loadDailyData() {
  const saved = readStorage(STORAGE_KEYS.DAILY, null);
  if (!saved || typeof saved !== 'object' || !saved.history) {
    return { history: {} };
  }
  return { history: { ...saved.history } };
}

/**
 * Loads up to 3 recent replays.
 * @returns {Array<Object>}
 */
function loadReplays() {
  const saved = readStorage(STORAGE_KEYS.REPLAYS, []);
  return Array.isArray(saved) ? saved.slice(0, 3) : [];
}

/**
 * Formats a KeyboardEvent.code into a readable keycap label.
 * @param {string} code
 * @returns {string}
 */
function formatKeyCode(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5).toUpperCase();
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'Space') return 'SPACE';
  return code;
}

function getFighterPortraitSVG(f) {
  const c1 = f.colors.primary;
  const c2 = f.colors.accent;
  if (f.id === 'volt') {
    return `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><defs><linearGradient id="g-volt" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><circle cx="32" cy="32" r="28" fill="#0b132b" stroke="url(#g-volt)" stroke-width="3"/><path d="M36 10L20 34h12l-4 20 18-26H34z" fill="url(#g-volt)"/></svg>`;
  }
  if (f.id === 'bront') {
    return `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#1f110b" stroke="${c1}" stroke-width="3"/><path d="M16 24l10-10 6 8 6-8 10 10-4 20H20z" fill="${c1}"/><rect x="20" y="28" width="24" height="6" rx="2" fill="${c2}"/></svg>`;
  }
  if (f.id === 'nyx') {
    return `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#160c29" stroke="${c1}" stroke-width="3"/><path d="M40 14c-11 2-18 12-16 24 2 10 11 14 20 12-7-2-12-8-12-16 0-9 4-15 8-20z" fill="${c1}"/><circle cx="38" cy="28" r="4" fill="${c2}"/></svg>`;
  }
  return `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="#2a0d18" stroke="${c1}" stroke-width="3"/><circle cx="32" cy="32" r="12" fill="${c2}"/><path d="M32 10l4 9-8 0zM32 54l4-9-8 0zM10 32l9-4 0 8zM54 32l-9-4 0 8z" fill="${c1}"/></svg>`;
}

/**
 * Escapes HTML special characters.
 * @param {unknown} str
 * @returns {string}
 */
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Returns the scoped CSS stylesheet text for Pocket Brawlers.
 * Uses host CSS variables (--bd, --bd2, --soft, --line, --ink, --mute, --card, --bg).
 * @returns {string}
 */
function getScopedStyles() {
  return `
    .pb-root {
      position: relative;
      width: 100%;
      max-width: 1080px;
      margin: 0 auto;
      padding: 12px;
      box-sizing: border-box;
      color: #f8fafc;
      background: radial-gradient(circle at 18% 0%, #1d1438 0%, #090d1a 60%, #05070f 100%);
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      border-radius: 20px;
      border: 1px solid rgba(255,255,255,0.14);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      user-select: none;
    }
    .pb-root * { box-sizing: border-box; }
    .pb-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      margin-bottom: 12px;
      background: rgba(17, 22, 41, 0.85);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 14px;
      flex-wrap: wrap;
    }
    .pb-brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .pb-logo {
      font-family: 'Fredoka', system-ui, sans-serif;
      font-weight: 900;
      font-size: 1.2rem;
      letter-spacing: 0.05em;
      font-style: italic;
      background: linear-gradient(90deg, #38bdf8, #fde047 50%, #f43f5e);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .pb-hero {
      position: relative;
      overflow: hidden;
      border-radius: 18px;
      padding: 20px 18px;
      margin-bottom: 14px;
      background: linear-gradient(125deg, #0f172a 0%, #3b0764 48%, #881337 100%);
      border: 1px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 16px 38px rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .pb-hero-title {
      font-family: 'Fredoka', system-ui, sans-serif;
      font-size: clamp(1.6rem, 4.5vw, 2.3rem);
      font-weight: 900;
      font-style: italic;
      letter-spacing: 0.02em;
      margin: 0 0 4px;
      color: #fff;
      text-shadow: 0 4px 18px rgba(244, 63, 94, 0.55);
    }
    .pb-hero-sub {
      color: #cbd5e1;
      font-size: 0.88rem;
      margin: 0;
      max-width: 520px;
    }
    .pb-hero-roster {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .pb-stat-bar {
      width: 100%;
      height: 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.1);
      overflow: hidden;
      margin-top: 3px;
    }
    .pb-stat-fill {
      height: 100%;
      border-radius: 999px;
    }
    .pb-vs-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      margin: 10px 0 14px;
      border-radius: 14px;
      background: linear-gradient(90deg, rgba(0, 210, 255, 0.14), rgba(15, 23, 42, 0.9) 50%, rgba(244, 63, 94, 0.16));
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .pb-vs-side {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .pb-vs-text {
      font-family: 'Fredoka', system-ui, sans-serif;
      font-size: 1.5rem;
      font-weight: 900;
      font-style: italic;
      color: #fde047;
      text-shadow: 0 2px 12px rgba(250, 204, 21, 0.5);
    }
    .pb-badge {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 3px 8px;
      border-radius: 999px;
      background: var(--soft, #1a2138);
      border: 1px solid var(--line, rgba(255,255,255,0.14));
      color: var(--bd, #38bdf8);
    }
    .pb-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .pb-btn {
      appearance: none;
      border: 1px solid var(--line, rgba(255,255,255,0.16));
      background: var(--soft, #1a2138);
      color: var(--ink, #f8fafc);
      font-weight: 700;
      font-size: 0.85rem;
      padding: 8px 14px;
      border-radius: 10px;
      cursor: pointer;
      transition: transform 0.12s ease, border-color 0.15s ease, background 0.15s ease;
    }
    .pb-btn:hover:not(:disabled) {
      border-color: var(--bd, #38bdf8);
      transform: translateY(-1px);
    }
    .pb-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .pb-btn-primary {
      background: linear-gradient(135deg, var(--bd, #0284c7), #2563eb);
      border-color: transparent;
      color: #fff;
    }
    .pb-btn-accent {
      background: linear-gradient(135deg, var(--bd2, #f43f5e), #e11d48);
      border-color: transparent;
      color: #fff;
    }
    .pb-btn-sm { padding: 5px 10px; font-size: 0.78rem; border-radius: 8px; }
    .pb-grid-modes {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 12px;
    }
    .pb-card {
      background: var(--card, #111629);
      border: 1px solid var(--line, rgba(255,255,255,0.12));
      border-radius: 14px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pb-mode-card {
      cursor: pointer;
      transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .pb-mode-card:hover {
      transform: translateY(-2px);
      border-color: var(--bd, #38bdf8);
      box-shadow: 0 8px 24px rgba(0,0,0,0.35);
    }
    .pb-card-title { font-size: 1.05rem; font-weight: 800; margin: 0; }
    .pb-mute { color: var(--mute, #94a3b8); font-size: 0.84rem; line-height: 1.4; margin: 0; }
    .pb-section-title {
      font-size: 0.85rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--mute, #94a3b8);
      margin: 14px 0 8px;
    }
    .pb-roster-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 10px;
    }
    .pb-fighter-card {
      background: var(--card, #111629);
      border: 2px solid var(--line, rgba(255,255,255,0.12));
      border-radius: 12px;
      padding: 12px;
      cursor: pointer;
      transition: border-color 0.15s ease, transform 0.12s ease;
    }
    .pb-fighter-card.selected-p1 { border-color: var(--bd, #38bdf8); box-shadow: 0 0 0 1px var(--bd, #38bdf8); }
    .pb-fighter-card.selected-p2 { border-color: var(--bd2, #f43f5e); box-shadow: 0 0 0 1px var(--bd2, #f43f5e); }
    .pb-stat-row {
      display: flex;
      justify-content: space-between;
      font-size: 0.78rem;
      color: var(--mute, #94a3b8);
      margin-top: 4px;
    }
    .pb-pill-group {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .pb-pill {
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--line, rgba(255,255,255,0.16));
      background: var(--soft, #1a2138);
      color: var(--ink, #f8fafc);
      font-size: 0.8rem;
      font-weight: 700;
      cursor: pointer;
    }
    .pb-pill.active {
      background: var(--bd, #38bdf8);
      color: #06101e;
      border-color: transparent;
    }
    .pb-stage-wrap {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #050814;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid var(--line, rgba(255,255,255,0.16));
    }
    .pb-canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
    .pb-hud {
      position: absolute;
      inset: 0 0 auto 0;
      padding: 10px 14px;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: 12px;
      align-items: start;
      pointer-events: none;
    }
    .pb-hud-side { display: flex; flex-direction: column; gap: 4px; }
    .pb-hud-side.p2 { align-items: flex-end; }
    .pb-hud-name {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 900;
      font-size: 0.88rem;
      text-shadow: 0 2px 4px rgba(0,0,0,0.8);
    }
    .pb-hp-track {
      width: 100%;
      height: 20px;
      background: rgba(8, 12, 24, 0.88);
      border: 2px solid rgba(255,255,255,0.34);
      border-radius: 5px;
      transform: skewX(-12deg);
      overflow: hidden;
      position: relative;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
    }
    .pb-hp-trail {
      position: absolute;
      inset: 0 auto 0 0;
      background: #f59e0b;
      transition: width 0.35s ease;
    }
    .pb-hp-fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: linear-gradient(90deg, #22c55e, #4ade80);
      transition: width 0.08s linear;
    }
    .pb-hud-side.p2 .pb-hp-trail,
    .pb-hud-side.p2 .pb-hp-fill {
      left: auto;
      right: 0;
    }
    .pb-meter-track {
      width: 72%;
      height: 8px;
      background: rgba(8, 12, 24, 0.85);
      border: 1px solid rgba(255,255,255,0.22);
      border-radius: 999px;
      overflow: hidden;
    }
    .pb-meter-fill {
      height: 100%;
      background: linear-gradient(90deg, #38bdf8, #a855f7);
      transition: width 0.08s linear;
    }
    .pb-dots { display: flex; gap: 5px; align-items: center; }
    .pb-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.45);
      background: rgba(0,0,0,0.45);
    }
    .pb-dot.won { background: #facc15; border-color: #fef08a; box-shadow: 0 0 8px #facc15; }
    .pb-timer-box {
      background: rgba(9, 13, 26, 0.86);
      border: 2px solid rgba(255,255,255,0.25);
      border-radius: 10px;
      padding: 4px 12px;
      text-align: center;
      min-width: 64px;
      pointer-events: auto;
      cursor: pointer;
    }
    .pb-timer-num { font-size: 1.45rem; font-weight: 900; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .pb-combo-badge {
      position: absolute;
      top: 76px;
      padding: 4px 10px;
      border-radius: 8px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid #facc15;
      color: #fde047;
      font-weight: 900;
      font-size: 1rem;
      pointer-events: none;
    }
    .pb-combo-badge.p1 { left: 16px; }
    .pb-combo-badge.p2 { right: 16px; }
    .pb-banner-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: rgba(6, 9, 20, 0.65);
      backdrop-filter: blur(4px);
      gap: 12px;
      padding: 20px;
      text-align: center;
      z-index: 5;
    }
    .pb-touch-bar {
      display: none;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-top: 10px;
      padding: 10px;
      background: var(--card, #111629);
      border: 1px solid var(--line, rgba(255,255,255,0.12));
      border-radius: 12px;
      touch-action: none;
    }
    .pb-touch-bar.visible { display: flex; }
    .pb-touch-pad {
      display: grid;
      grid-template-columns: repeat(3, 48px);
      grid-template-rows: repeat(2, 44px);
      gap: 6px;
      touch-action: none;
    }
    .pb-touch-btns {
      display: grid;
      grid-template-columns: repeat(3, 56px);
      grid-template-rows: repeat(2, 44px);
      gap: 6px;
      touch-action: none;
    }
    .pb-tbtn {
      border-radius: 10px;
      border: 1px solid rgba(255,255,255,0.2);
      background: var(--soft, #1a2138);
      color: var(--ink, #f8fafc);
      font-weight: 800;
      font-size: 0.78rem;
      display: flex;
      align-items: center;
      justify-content: center;
      touch-action: none;
      user-select: none;
    }
    .pb-tbtn.active, .pb-tbtn:active {
      background: var(--bd, #38bdf8);
      color: #06101e;
    }
    .pb-portrait-hint {
      display: none;
      padding: 8px 12px;
      margin-bottom: 8px;
      border-radius: 10px;
      background: rgba(245, 158, 11, 0.16);
      border: 1px solid rgba(245, 158, 11, 0.45);
      color: #fde68a;
      font-size: 0.8rem;
      font-weight: 600;
      text-align: center;
    }
    @media (max-width: 680px) and (orientation: portrait) {
      .pb-portrait-hint { display: block; }
    }
    .pb-training-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-top: 10px;
      padding: 10px 12px;
      background: var(--card, #111629);
      border: 1px solid var(--line, rgba(255,255,255,0.12));
      border-radius: 12px;
    }
    .pb-input-history {
      display: flex;
      gap: 4px;
      overflow-x: auto;
      padding: 4px 0;
      font-family: monospace;
      font-size: 0.76rem;
    }
    .pb-input-chip {
      padding: 3px 6px;
      border-radius: 6px;
      background: var(--soft, #1a2138);
      border: 1px solid var(--line, rgba(255,255,255,0.12));
      white-space: nowrap;
    }
    .pb-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.8rem;
    }
    .pb-table th, .pb-table td {
      padding: 6px 8px;
      border-bottom: 1px solid var(--line, rgba(255,255,255,0.1));
      text-align: left;
    }
    .pb-input {
      background: var(--soft, #1a2138);
      border: 1px solid var(--line, rgba(255,255,255,0.2));
      color: var(--ink, #f8fafc);
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 0.9rem;
      font-weight: 700;
    }
    .pb-toast {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid var(--bd, #38bdf8);
      padding: 9px 16px;
      border-radius: 999px;
      font-size: 0.84rem;
      font-weight: 700;
      z-index: 9999;
      box-shadow: 0 10px 28px rgba(0,0,0,0.45);
    }
  `;
}

/**
 * Mounts the Pocket Brawlers fighting game into `container`.
 * @param {HTMLElement} container
 * @param {Object} [ctx]
 * @returns {{ destroy: () => void }}
 */
export function mount(container, ctx = {}) {
  if (!container) {
    throw new Error('Pocket Brawlers mount() requires a container element.');
  }

  let destroyed = false;
  let createdStyleEl = false;
  if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = getScopedStyles();
    document.head.appendChild(style);
    createdStyleEl = true;
  }

  const combatAudio = createCombatAudio(ctx.audio || null);
  let stats = loadStats();
  let prefs = loadPrefs();
  let dailyData = loadDailyData();
  let replays = loadReplays();

  // Read optional ?pb=CODE invite from URL
  let urlRoomCode = '';
  if (typeof window !== 'undefined' && window.location?.search) {
    try {
      const params = new URLSearchParams(window.location.search);
      urlRoomCode = (params.get('pb') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    } catch {
      urlRoomCode = '';
    }
  }
  if (!urlRoomCode && ctx.roomCode) {
    urlRoomCode = String(ctx.roomCode).toUpperCase().slice(0, 4);
  }

  // UI & Match session state
  const app = {
    screen: urlRoomCode ? 'online' : 'landing', // 'landing' | 'setup' | 'online' | 'fight' | 'results' | 'controls'
    mode: urlRoomCode ? 'online' : 'vs-ai', // 'vs-ai' | 'local-2p' | 'arcade' | 'online' | 'training' | 'daily'
    aiDifficulty: 'medium',
    p1FighterId: 'volt',
    p2FighterId: 'bront',
    arenaId: ARENAS[0].id,
    roundSeconds: prefs.roundSeconds || DEFAULT_ROUND_SEC,

    // Arcade ladder
    arcadeLadder: [],
    arcadeStageIdx: 0,

    // Daily Duel
    dailyConfig: getDailyDuelConfig(),

    // Training Dojo
    trainingDummyMode: 'stand', // 'stand' | 'block' | 'crouch'
    trainingInfMeter: true,
    trainingShowHitboxes: false,
    trainingShowMoves: false,
    trainingStepIdx: 0,
    trainingStepsDone: new Set(),
    inputHistory: [],

    // Fight runtime
    matchState: null,
    prevMatchState: null,
    initialConfig: null,
    inputLog: [],
    bestComboP1: 0,
    bestComboP2: 0,
    lastHitMoveP1: null,
    paused: false,
    isReplayPlayback: false,
    replayFrames: [],
    replayCursor: 0,

    // Results
    lastResult: null,
    lastResultCanvas: null,
    lastHighlightBlob: null,

    // Online PvP
    onlineJoinCode: urlRoomCode,
    onlineFrozen: false,
    onlineFreezeMs: 0,
    onlinePingMs: 0,
    onlineJitterMs: 0,
    onlineToast: '',
    desyncDetected: false,

    // Keybinding capture
    rebinding: null, // { seat: 1|2, action: string } | null
  };

  let aiController = null;
  let rollback = null;
  let transport = null;
  let renderer = null;
  let highlightRecorder = null;
  let rafId = 0;
  let lastTimestamp = 0;
  let accumulator = 0;
  let toastTimer = null;
  let toastEl = null;

  // Live input tracking
  const pressedKeys = new Set();
  const touchInput = { ...EMPTY_INPUT };
  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || (navigator?.maxTouchPoints || 0) > 0);

  // Root element
  const root = document.createElement('div');
  root.className = 'pb-root';
  container.innerHTML = '';
  container.appendChild(root);

  /** Shows a temporary floating toast notification. */
  function showToast(msg) {
    if (destroyed || typeof document === 'undefined') return;
    if (toastEl) toastEl.remove();
    if (toastTimer) clearTimeout(toastTimer);
    toastEl = document.createElement('div');
    toastEl.className = 'pb-toast';
    toastEl.textContent = msg;
    document.body.appendChild(toastEl);
    toastTimer = setTimeout(() => {
      if (toastEl) {
        toastEl.remove();
        toastEl = null;
      }
    }, 2600);
  }

  /** Stops the 60Hz fight loop and highlight recorder. */
  function stopFightLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (highlightRecorder) {
      highlightRecorder.destroy();
      highlightRecorder = null;
    }
    if (renderer) {
      renderer.destroy();
      renderer = null;
    }
    pressedKeys.clear();
    Object.keys(touchInput).forEach((k) => {
      touchInput[k] = false;
    });
  }

  /** Converts current keyboard + touch + gamepad state into an InputState for seat 1 or 2. */
  function sampleLocalInput(seat = 1) {
    const bindings = seat === 1 ? prefs.p1Bindings : prefs.p2Bindings;
    const out = { ...EMPTY_INPUT };

    for (const action of Object.keys(EMPTY_INPUT)) {
      const code = bindings[action];
      if (code && pressedKeys.has(code)) {
        out[action] = true;
      }
    }

    // Touch controls apply to P1
    if (seat === 1) {
      for (const action of Object.keys(EMPTY_INPUT)) {
        if (touchInput[action]) out[action] = true;
      }
    }

    // Optional Gamepad polling
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      const pad = pads ? pads[seat - 1] : null;
      if (pad && pad.connected) {
        const ax0 = pad.axes?.[0] || 0;
        const ax1 = pad.axes?.[1] || 0;
        if (ax0 < -0.35 || pad.buttons?.[14]?.pressed) out.left = true;
        if (ax0 > 0.35 || pad.buttons?.[15]?.pressed) out.right = true;
        if (ax1 < -0.45 || pad.buttons?.[12]?.pressed) out.up = true;
        if (ax1 > 0.45 || pad.buttons?.[13]?.pressed) out.down = true;
        if (pad.buttons?.[0]?.pressed || pad.buttons?.[2]?.pressed) out.light = true;
        if (pad.buttons?.[1]?.pressed || pad.buttons?.[3]?.pressed) out.heavy = true;
        if (pad.buttons?.[5]?.pressed) out.special = true;
        if (pad.buttons?.[4]?.pressed) out.block = true;
        if (pad.buttons?.[6]?.pressed) out.dash = true;
        if (pad.buttons?.[7]?.pressed) out.ult = true;
      }
    }

    // Simple control mode: Special button with full meter triggers Ultimate automatically
    if (prefs.controlMode === 'simple' && out.special) {
      const fighter = seat === 1 ? app.matchState?.p1 : app.matchState?.p2;
      if (fighter && fighter.meter >= MAX_METER) {
        out.ult = true;
      }
    }

    return out;
  }

  /** Lazily initializes PeerJS transport for Online Friend Battle. */
  function ensureTransport() {
    if (transport) return transport;
    transport = createPBTransport({
      getPeerClass: ctx.getPeerClass,
      onLobbyUpdate: () => {
        if (app.screen === 'online') render();
      },
      onMatchStart: (payload) => {
        startOnlineMatch(payload);
      },
      onInputFrame: (pkt) => {
        if (!rollback) return;
        rollback.receiveRemoteInput(pkt.f, pkt.m, pkt.r || [], pkt.h ?? null);
        const diag = rollback.getDiagnostics();
        app.desyncDetected = diag.desyncDetected;
      },
      onPingUpdate: ({ pingMs, jitterMs }) => {
        app.onlinePingMs = pingMs;
        app.onlineJitterMs = jitterMs;
        const badge = root.querySelector('[data-pb-ping]');
        if (badge) badge.textContent = `${pingMs}ms`;
      },
      onFreezeState: ({ frozen, remainingMs }) => {
        app.onlineFrozen = frozen;
        app.onlineFreezeMs = remainingMs;
        if (app.screen === 'fight') updateHudDOM();
      },
      onForfeit: ({ winnerSeat, reason }) => {
        if (app.screen === 'fight' && app.matchState && !app.matchState.winner) {
          finishMatch(winnerSeat, reason === 'disconnect_timeout' ? 'FORFEIT (DISCONNECT)' : 'FORFEIT');
        }
      },
      onRematch: () => {
        showToast('Rematch accepted!');
      },
      onToast: (msg) => {
        app.onlineToast = msg;
        showToast(msg);
        if (app.screen === 'online') render();
      },
      onError: (err) => {
        showToast(err?.message || 'Online connection error');
        if (app.screen === 'online') render();
      },
      onLeft: () => {
        if (app.screen === 'fight') {
          stopFightLoop();
          app.screen = 'online';
        }
        render();
      },
    });
    return transport;
  }

  /** Starts a local/AI/Arcade/Daily/Training match. */
  function startMatch() {
    stopFightLoop();
    app.paused = false;
    app.isReplayPlayback = false;
    app.bestComboP1 = 0;
    app.bestComboP2 = 0;
    app.lastHitMoveP1 = null;
    app.inputLog = [];
    app.inputHistory = [];
    app.lastHighlightBlob = null;
    app.desyncDetected = false;

    const isTraining = app.mode === 'training';
    let seed = (Date.now() ^ 0x5f3759df) >>> 0;
    let roundSeconds = app.roundSeconds;

    if (app.mode === 'daily') {
      seed = app.dailyConfig.seed;
      app.p2FighterId = app.dailyConfig.opponentId;
      app.arenaId = app.dailyConfig.arenaId;
      app.aiDifficulty = app.dailyConfig.difficulty;
    } else if (app.mode === 'arcade') {
      const node = app.arcadeLadder[app.arcadeStageIdx];
      if (node) {
        app.p2FighterId = node.opponentId;
        app.arenaId = node.arenaId;
        app.aiDifficulty = node.difficulty;
      }
    }

    app.initialConfig = {
      p1FighterId: app.p1FighterId,
      p2FighterId: app.p2FighterId,
      arenaId: app.arenaId,
      roundSeconds,
      seed,
      trainingMode: isTraining,
    };

    app.matchState = createMatchState(app.initialConfig);
    app.prevMatchState = null;

    if (app.mode === 'vs-ai' || app.mode === 'arcade' || app.mode === 'daily') {
      aiController = createAIController(app.aiDifficulty, seed);
    } else {
      aiController = null;
    }

    rollback = null;
    app.screen = 'fight';
    render();
    mountCanvasAndStartLoop();
  }

  /** Starts an Online PvP match from transport payload. */
  function startOnlineMatch(payload) {
    stopFightLoop();
    app.mode = 'online';
    app.paused = false;
    app.isReplayPlayback = false;
    app.bestComboP1 = 0;
    app.bestComboP2 = 0;
    app.lastHitMoveP1 = null;
    app.inputLog = [];
    app.onlineFrozen = false;
    app.desyncDetected = false;
    app.p1FighterId = payload.p1FighterId;
    app.p2FighterId = payload.p2FighterId;
    app.arenaId = payload.arenaId;

    app.initialConfig = {
      p1FighterId: payload.p1FighterId,
      p2FighterId: payload.p2FighterId,
      arenaId: payload.arenaId,
      roundSeconds: DEFAULT_ROUND_SEC,
      seed: payload.seed || 1337,
      trainingMode: false,
    };

    app.matchState = createMatchState(app.initialConfig);
    app.prevMatchState = null;
    aiController = null;

    const tState = transport?.getState();
    const localSeat = tState?.mySeat === 2 ? 2 : 1;
    rollback = createRollbackManager({
      initialState: app.matchState,
      localSeat,
      maxRollback: 8,
      inputDelay: 1,
    });

    app.screen = 'fight';
    render();
    mountCanvasAndStartLoop();
  }

  /** Starts deterministic replay playback of a saved or recent match. */
  function startReplayPlayback(initialConfig, inputLog) {
    stopFightLoop();
    app.paused = false;
    app.isReplayPlayback = true;
    app.initialConfig = { ...initialConfig };
    app.matchState = createMatchState(app.initialConfig);
    app.prevMatchState = null;
    app.replayFrames = inputLog;
    app.replayCursor = 0;
    app.p1FighterId = initialConfig.p1FighterId;
    app.p2FighterId = initialConfig.p2FighterId;
    app.arenaId = initialConfig.arenaId;
    aiController = null;
    rollback = null;

    app.screen = 'fight';
    render();
    mountCanvasAndStartLoop();
  }

  /** Attaches FightRenderer + HighlightRecorder and begins the 60Hz loop. */
  function mountCanvasAndStartLoop() {
    const canvas = root.querySelector('canvas.pb-canvas');
    if (!canvas) return;
    renderer = createFightRenderer(canvas, {
      reducedMotion: prefs.reducedShake,
      cameraShakeEnabled: !prefs.reducedShake,
    });
    if (!app.isReplayPlayback && app.mode !== 'training') {
      highlightRecorder = createHighlightRecorder(canvas, { maxDurationMs: 8000 });
      highlightRecorder.start();
    }
    lastTimestamp = performance.now();
    accumulator = 0;
    rafId = requestAnimationFrame(tickLoop);
  }

  /** 60Hz fixed-timestep game loop. */
  function tickLoop(now) {
    if (destroyed || app.screen !== 'fight') return;
    rafId = requestAnimationFrame(tickLoop);

    const delta = Math.min(100, now - lastTimestamp);
    lastTimestamp = now;

    if (app.paused || app.onlineFrozen) {
      renderer?.render(app.matchState, FIGHTER_MAP, app.arenaId, {
        reducedMotion: prefs.reducedShake,
        showHitboxes: app.mode === 'training' && app.trainingShowHitboxes,
        cameraShakeEnabled: !prefs.reducedShake,
      });
      return;
    }

    const frameMs = 1000 / TICK_RATE;
    accumulator += delta;

    let steps = 0;
    while (accumulator >= frameMs && steps < 4) {
      accumulator -= frameMs;
      steps++;
      stepSimulationFrame();
      if (app.screen !== 'fight') return;
    }

    renderer?.render(app.matchState, FIGHTER_MAP, app.arenaId, {
      reducedMotion: prefs.reducedShake,
      showHitboxes: app.mode === 'training' && app.trainingShowHitboxes,
      cameraShakeEnabled: !prefs.reducedShake,
    });
    updateHudDOM();
  }

  /** Advances one deterministic 60Hz simulation frame. */
  function stepSimulationFrame() {
    const prev = app.matchState;
    app.prevMatchState = prev;

    if (app.isReplayPlayback) {
      if (app.replayCursor >= app.replayFrames.length) {
        app.isReplayPlayback = false;
        app.screen = 'results';
        render();
        return;
      }
      const entry = app.replayFrames[app.replayCursor++];
      const p1In = Array.isArray(entry) ? entry[0] : entry.p1;
      const p2In = Array.isArray(entry) ? entry[1] : entry.p2;
      app.matchState = step(prev, p1In, p2In);
      processPostStepFX(app.matchState);
      return;
    }

    let p1In = sampleLocalInput(1);
    let p2In = { ...EMPTY_INPUT };

    if (app.mode === 'online' && rollback && transport) {
      const tState = transport.getState();
      const mySeat = tState.mySeat === 2 ? 2 : 1;
      const localIn = sampleLocalInput(1); // local player always uses P1 bindings/touch
      const res = rollback.advanceLocalFrame(localIn);
      transport.sendInputFrame({
        f: res.localFrame,
        m: res.localMask,
        r: res.redundancy,
        h: res.hash,
      });
      app.matchState = res.state;
      app.inputLog.push([
        encodeInput(mySeat === 1 ? localIn : 0),
        encodeInput(mySeat === 2 ? localIn : 0),
      ]);
      processPostStepFX(app.matchState);
      checkMatchEnd(app.matchState);
      return;
    }

    if (app.mode === 'local-2p') {
      p2In = sampleLocalInput(2);
    } else if (aiController) {
      p2In = aiController.decideInput(prev, 2);
    } else if (app.mode === 'training') {
      if (app.trainingDummyMode === 'block') {
        p2In.block = true;
      } else if (app.trainingDummyMode === 'crouch') {
        p2In.down = true;
      }
    }

    app.matchState = step(prev, p1In, p2In);

    // Training Dojo: infinite HP/meter & tutorial tracking
    if (app.mode === 'training') {
      if (app.trainingInfMeter) {
        app.matchState.p1.meter = MAX_METER;
        app.matchState.p2.meter = MAX_METER;
        if (app.matchState.p1.comboCount === 0 && app.matchState.p1.hp < app.matchState.p1.maxHp) {
          app.matchState.p1.hp = app.matchState.p1.maxHp;
        }
        if (app.matchState.p2.comboCount === 0 && app.matchState.p2.hp < app.matchState.p2.maxHp) {
          app.matchState.p2.hp = app.matchState.p2.maxHp;
        }
      }
      recordInputHistory(p1In);
      checkTrainingTutorial(app.matchState, prev, p1In);
    } else {
      app.inputLog.push([encodeInput(p1In), encodeInput(p2In)]);
    }

    processPostStepFX(app.matchState);
    checkMatchEnd(app.matchState);
  }

  /** Dispatches audio & renderer VFX from simulation events and tracks combo/finish stats. */
  function processPostStepFX(state) {
    if (!state) return;
    if (state.p2.comboCount > app.bestComboP1) {
      app.bestComboP1 = state.p2.comboCount;
    }
    if (state.p1.comboCount > app.bestComboP2) {
      app.bestComboP2 = state.p1.comboCount;
    }
    if (Array.isArray(state.events) && state.events.length > 0) {
      combatAudio.processEvents(state.events);
      renderer?.spawnEventFX(state.events, state);
      for (const ev of state.events) {
        if ((ev.type === 'hit' || ev.type === 'attack_hit' || ev.type === 'projectile_hit') && ev.attacker === 1) {
          app.lastHitMoveP1 = ev.moveType || ev.attackType || null;
        }
      }
    }
  }

  /** Checks if a non-training match has concluded. */
  function checkMatchEnd(state) {
    if (!state || state.trainingMode || state.phase !== 'match_over') return;
    let finishType = 'KO';
    if (state.roundTimer <= 0) {
      finishType = 'TIME OVER';
    } else if (app.lastHitMoveP1 === 'ultimate') {
      finishType = 'ULTIMATE KO';
    } else if (state.winner === 1 && state.p1.hp === state.p1.maxHp) {
      finishType = 'PERFECT';
    }
    finishMatch(state.winner, finishType);
  }

  /** Finalizes match, persists stats/replays/daily, records XP, and opens Results. */
  async function finishMatch(winnerSeat, finishType = 'KO') {
    if (app.screen !== 'fight') return;
    const state = app.matchState;
    if (highlightRecorder) {
      try {
        app.lastHighlightBlob = await highlightRecorder.stop();
      } catch {
        app.lastHighlightBlob = null;
      }
    }
    stopFightLoop();

    const p1F = getFighter(app.p1FighterId);
    const p2F = getFighter(app.p2FighterId);
    const won = winnerSeat === 1;
    const bestCombo = Math.max(app.bestComboP1, 0);

    // Update pb_stats_v1
    stats.matches += 1;
    if (winnerSeat === 1) stats.wins += 1;
    else if (winnerSeat === 2) stats.losses += 1;
    else stats.draws += 1;
    if (finishType.includes('KO')) stats.kos += 1;
    if (bestCombo > stats.bestCombo) stats.bestCombo = bestCombo;

    const u = stats.fighterUsage[p1F.id] || { matches: 0, wins: 0 };
    u.matches += 1;
    if (won) u.wins += 1;
    stats.fighterUsage[p1F.id] = u;

    // Arcade progression
    let arcadeCleared = false;
    if (app.mode === 'arcade' && won && app.arcadeStageIdx === app.arcadeLadder.length - 1) {
      stats.arcadeWins += 1;
      arcadeCleared = true;
    }

    // Daily Duel check
    let dailyObjectiveMet = false;
    if (app.mode === 'daily') {
      const hpPercent = state?.p1?.maxHp ? (state.p1.hp / state.p1.maxHp) * 100 : 0;
      dailyObjectiveMet = checkDailyObjective(app.dailyConfig.objectiveId, {
        won,
        bestCombo,
        hpPercent,
        finishingMove: app.lastHitMoveP1,
      });
      if (won) stats.dailyCompleted += 1;
      dailyData.history[app.dailyConfig.dateStr] = {
        completed: true,
        won,
        objectiveMet: dailyObjectiveMet,
        bestCombo,
        fighterId: p1F.id,
        opponentId: p2F.id,
      };
      writeStorage(STORAGE_KEYS.DAILY, dailyData);
    }

    writeStorage(STORAGE_KEYS.STATS, stats);

    // Save deterministic replay (capped at 3)
    if (app.initialConfig && app.inputLog.length > 0) {
      replays.unshift({
        id: `pb_${Date.now()}`,
        timestamp: Date.now(),
        mode: app.mode,
        initialConfig: app.initialConfig,
        inputLog: app.inputLog,
        summary: `${p1F.name} vs ${p2F.name} (${state?.p1Rounds ?? 0}-${state?.p2Rounds ?? 0})`,
      });
      replays = replays.slice(0, 3);
      writeStorage(STORAGE_KEYS.REPLAYS, replays);
    }

    const xp = (won ? 50 : 20) + bestCombo * 5 + (dailyObjectiveMet ? 30 : 0);
    try {
      ctx.recordArcadeResult?.({
        gameId: 'pocket-brawlers',
        won,
        score: xp,
        mode: app.mode,
        fighterId: p1F.id,
      });
    } catch {
      // Ignore host callback errors
    }

    const modeLabels = {
      'vs-ai': `VS CPU (${app.aiDifficulty.toUpperCase()})`,
      'local-2p': 'LOCAL 2P DUEL',
      arcade: `ARCADE STAGE ${app.arcadeStageIdx + 1}/4`,
      online: 'ONLINE VERSUS',
      daily: `DAILY DUEL ${app.dailyConfig.dateStr}`,
    };

    app.lastResult = {
      winnerSeat,
      won,
      p1Fighter: p1F,
      p2Fighter: p2F,
      p1Rounds: state?.p1Rounds ?? (won ? ROUNDS_TO_WIN : 0),
      p2Rounds: state?.p2Rounds ?? (winnerSeat === 2 ? ROUNDS_TO_WIN : 0),
      bestCombo,
      finishType,
      modeLabel: modeLabels[app.mode] || 'VERSUS MATCH',
      xp,
      arcadeCleared,
      dailyObjectiveMet,
    };

    try {
      app.lastResultCanvas = generateResultCardCanvas(app.lastResult);
    } catch {
      app.lastResultCanvas = null;
    }

    app.screen = 'results';
    render();
  }

  /** Records readable input history chips in Training Dojo. */
  function recordInputHistory(inp) {
    const parts = [];
    if (inp.left) parts.push('←');
    if (inp.right) parts.push('→');
    if (inp.up) parts.push('↑');
    if (inp.down) parts.push('↓');
    if (inp.light) parts.push('L');
    if (inp.heavy) parts.push('H');
    if (inp.special) parts.push('SP');
    if (inp.block) parts.push('BLK');
    if (inp.dash) parts.push('DSH');
    if (inp.ult) parts.push('ULT');
    const label = parts.join('+');
    if (!label || app.inputHistory[0] === label) return;
    app.inputHistory.unshift(label);
    if (app.inputHistory.length > 12) app.inputHistory.length = 12;
    const strip = root.querySelector('[data-pb-input-history]');
    if (strip) {
      strip.innerHTML = app.inputHistory.map((x) => `<span class="pb-input-chip">${esc(x)}</span>`).join('');
    }
  }

  /** Live-evaluates the 7-step Training Tutorial. */
  function checkTrainingTutorial(state, prevState, input) {
    const idx = app.trainingStepIdx;
    if (app.trainingStepsDone.has(idx)) return;
    if (evaluateTutorialStep(idx, state, prevState, input)) {
      app.trainingStepsDone.add(idx);
      showToast(`Tutorial Step ${idx + 1} Complete!`);
      if (idx < TRAINING_TUTORIALS.length - 1) {
        app.trainingStepIdx = idx + 1;
      }
      const box = root.querySelector('[data-pb-tutorial-box]');
      if (box) {
        const tut = TRAINING_TUTORIALS[app.trainingStepIdx];
        box.innerHTML = `<strong>Step ${tut.step}/${TRAINING_TUTORIALS.length}: ${esc(tut.title)}</strong> — ${esc(tut.instruction)} <span class="pb-mute">(${esc(tut.hint)})</span>`;
      }
    }
  }

  /** Updates the fight HUD DOM elements without re-rendering the canvas. */
  function updateHudDOM() {
    const s = app.matchState;
    if (!s) return;
    const p1Pct = Math.max(0, Math.min(100, (s.p1.hp / s.p1.maxHp) * 100));
    const p2Pct = Math.max(0, Math.min(100, (s.p2.hp / s.p2.maxHp) * 100));
    const p1Met = Math.max(0, Math.min(100, (s.p1.meter / MAX_METER) * 100));
    const p2Met = Math.max(0, Math.min(100, (s.p2.meter / MAX_METER) * 100));

    const el = (sel) => root.querySelector(sel);
    const p1Hp = el('[data-pb-p1-hp]');
    const p2Hp = el('[data-pb-p2-hp]');
    const p1Tr = el('[data-pb-p1-trail]');
    const p2Tr = el('[data-pb-p2-trail]');
    const p1M = el('[data-pb-p1-meter]');
    const p2M = el('[data-pb-p2-meter]');
    const timer = el('[data-pb-timer]');
    const c1 = el('[data-pb-combo-p1]');
    const c2 = el('[data-pb-combo-p2]');

    if (p1Hp) p1Hp.style.width = `${p1Pct}%`;
    if (p1Tr) p1Tr.style.width = `${p1Pct}%`;
    if (p2Hp) p2Hp.style.width = `${p2Pct}%`;
    if (p2Tr) p2Tr.style.width = `${p2Pct}%`;
    if (p1M) p1M.style.width = `${p1Met}%`;
    if (p2M) p2M.style.width = `${p2Met}%`;
    if (timer) {
      timer.textContent = app.mode === 'training' ? '∞' : String(Math.ceil(s.roundTimer / TICK_RATE));
    }
    if (c1) {
      c1.style.display = s.p2.comboCount >= 2 ? 'block' : 'none';
      c1.textContent = `${s.p2.comboCount} HIT COMBO!`;
    }
    if (c2) {
      c2.style.display = s.p1.comboCount >= 2 ? 'block' : 'none';
      c2.textContent = `${s.p1.comboCount} HIT COMBO!`;
    }
  }

  /** Renders the active screen into `root`. */
  function render() {
    if (destroyed) return;

    const topBar = `
      <div class="pb-topbar">
        <div class="pb-brand">
          <span class="pb-logo">POCKET BRAWLERS</span>
          <span class="pb-badge">${esc(app.mode.toUpperCase())}</span>
        </div>
        <div class="pb-actions">
          ${app.screen !== 'landing' ? `<button class="pb-btn pb-btn-sm" data-action="go-landing">Modes</button>` : ''}
          <button class="pb-btn pb-btn-sm" data-action="go-controls">Controls</button>
          ${typeof ctx.onExit === 'function' ? `<button class="pb-btn pb-btn-sm" data-action="exit-hub">← Hub</button>` : ''}
        </div>
      </div>
    `;

    let body = '';
    if (app.screen === 'landing') body = renderLanding();
    else if (app.screen === 'setup') body = renderSetup();
    else if (app.screen === 'online') body = renderOnlineLobby();
    else if (app.screen === 'controls') body = renderControls();
    else if (app.screen === 'fight') body = renderFightStage();
    else if (app.screen === 'results') body = renderResults();

    root.innerHTML = `${topBar}${body}`;
  }

  function renderLanding() {
    const daily = app.dailyConfig;
    const dailyDone = dailyData.history[daily.dateStr];
    return `
      <div class="pb-hero">
        <div>
          <span class="pb-badge" style="margin-bottom:8px;display:inline-block;">1v1 Competitive Arcade Fighter</span>
          <h2 class="pb-hero-title">POCKET BRAWLERS</h2>
          <p class="pb-hero-sub">60Hz deterministic combat, 4 unique fighters, special cancels, 3 stages &amp; rollback online PvP.</p>
          <div class="pb-actions" style="margin-top:12px;">
            <button class="pb-btn pb-btn-accent" data-mode="vs-ai" style="padding:10px 20px;font-size:0.95rem;">⚔️ QUICK FIGHT</button>
            <button class="pb-btn" data-mode="training">🥋 Training Dojo</button>
          </div>
        </div>
        <div class="pb-hero-roster">
          ${FIGHTERS.map((f) => `<div title="${esc(f.name)}">${getFighterPortraitSVG(f)}</div>`).join('')}
        </div>
      </div>
      <div class="pb-grid-modes">
        <div class="pb-card pb-mode-card" data-mode="vs-ai" style="border-top:3px solid #38bdf8;">
          <h3 class="pb-card-title">⚡ Quick Versus (vs AI)</h3>
          <p class="pb-mute">Best-of-3 duel against reaction-timed CPU. Pick Easy, Medium, or Hard.</p>
          <div class="pb-pill-group" data-stop-prop>
            ${['easy', 'medium', 'hard'].map((d) => `<button class="pb-pill ${app.aiDifficulty === d ? 'active' : ''}" data-action="set-diff" data-diff="${d}">${d.toUpperCase()}</button>`).join('')}
          </div>
        </div>
        <div class="pb-card pb-mode-card" data-mode="local-2p" style="border-top:3px solid #f43f5e;">
          <h3 class="pb-card-title">🎮 Local 2P Duel</h3>
          <p class="pb-mute">Shared keyboard 1v1 match. P1 WASD+JKLUI vs P2 Arrows+NM,./.</p>
        </div>
        <div class="pb-card pb-mode-card" data-mode="arcade" style="border-top:3px solid #facc15;">
          <h3 class="pb-card-title">🏆 Arcade Ladder</h3>
          <p class="pb-mute">4-match escalating gauntlet culminating in your fighter's Rival Boss.</p>
          <span class="pb-stat-row"><span>Arcade Clears: ${stats.arcadeWins}</span></span>
        </div>
        <div class="pb-card pb-mode-card" data-mode="online" style="border-top:3px solid #a855f7;">
          <h3 class="pb-card-title">🌐 Online Battle <span class="pb-badge">Beta</span></h3>
          <p class="pb-mute">Private 4-letter room code via PeerJS P2P with 8-frame rollback netcode.</p>
        </div>
        <div class="pb-card pb-mode-card" data-mode="training" style="border-top:3px solid #22c55e;">
          <h3 class="pb-card-title">🥋 Training Dojo</h3>
          <p class="pb-mute">Frame data drawer, hitbox viewer, input history &amp; 7-step interactive tutorial.</p>
        </div>
        <div class="pb-card pb-mode-card" data-mode="daily" style="border-top:3px solid #fb923c;">
          <h3 class="pb-card-title">🔥 Daily Duel (${esc(daily.dateStr)})</h3>
          <p class="pb-mute">${esc(daily.title)} — Bonus: ${esc(daily.objective)}</p>
          <span class="pb-stat-row"><span>${dailyDone ? (dailyDone.won ? '✅ Cleared Today' : 'Attempted Today') : 'Unplayed Today'}</span></span>
        </div>
      </div>
      <div class="pb-section-title">Career Stats & Recent Replays</div>
      <div class="pb-card">
        <div class="pb-stat-row" style="font-size:0.86rem;">
          <span>Matches: <strong>${stats.matches}</strong></span>
          <span>Wins: <strong>${stats.wins}</strong></span>
          <span>KOs: <strong>${stats.kos}</strong></span>
          <span>Best Combo: <strong>${stats.bestCombo}</strong></span>
          <span>Daily Clears: <strong>${stats.dailyCompleted}</strong></span>
        </div>
        ${replays.length > 0 ? `
          <div class="pb-actions" style="margin-top:8px;">
            ${replays.map((r, i) => `<button class="pb-btn pb-btn-sm" data-action="watch-saved-replay" data-idx="${i}">▶ ${esc(r.summary)}</button>`).join('')}
          </div>
        ` : `<p class="pb-mute">Play a match to record deterministic replays (up to 3 saved locally).</p>`}
      </div>
    `;
  }

  function renderSetup() {
    const showP2 = app.mode === 'vs-ai' || app.mode === 'local-2p' || app.mode === 'training';
    const f1 = getFighter(app.p1FighterId);
    const f2 = getFighter(app.mode === 'daily' ? app.dailyConfig.opponentId : app.p2FighterId);
    return `
      <div class="pb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <h2 class="pb-card-title">Fighter &amp; Arena Select</h2>
          <button class="pb-btn pb-btn-accent" data-action="start-match" style="padding:10px 22px;font-size:0.95rem;">⚔️ FIGHT!</button>
        </div>
        <div class="pb-vs-banner">
          <div class="pb-vs-side">
            ${getFighterPortraitSVG(f1)}
            <div>
              <div style="font-size:0.7rem;color:#38bdf8;font-weight:800;">PLAYER 1</div>
              <strong style="font-size:1.05rem;">${esc(f1.name)}</strong>
            </div>
          </div>
          <span class="pb-vs-text">VS</span>
          <div class="pb-vs-side" style="text-align:right;">
            <div>
              <div style="font-size:0.7rem;color:#f43f5e;font-weight:800;">${app.mode === 'local-2p' ? 'PLAYER 2' : 'OPPONENT'}</div>
              <strong style="font-size:1.05rem;">${esc(f2.name)}</strong>
            </div>
            ${getFighterPortraitSVG(f2)}
          </div>
        </div>
        <div class="pb-section-title">Select Fighter (P1${showP2 ? ' & P2' : ''})</div>
        <div class="pb-roster-grid">
          ${FIGHTERS.map((f) => {
            const u = stats.fighterUsage[f.id] || { matches: 0, wins: 0 };
            const isP1 = app.p1FighterId === f.id;
            const isP2 = showP2 && app.p2FighterId === f.id;
            const spdPct = Math.min(100, Math.round((f.walkSpeed / 6.5) * 100));
            const hpPct = Math.min(100, Math.round((f.hp / 1200) * 100));
            return `
              <div class="pb-fighter-card ${isP1 ? 'selected-p1' : ''} ${isP2 ? 'selected-p2' : ''}" data-action="pick-p1" data-fid="${f.id}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    ${getFighterPortraitSVG(f)}
                    <div>
                      <strong style="color:${f.colors.primary};font-size:1.05rem;display:block;">${esc(f.name)}</strong>
                      <span style="font-size:0.72rem;color:#94a3b8;">${esc(f.archetype)}</span>
                    </div>
                  </div>
                  <span class="pb-badge">${isP1 ? 'P1 ' : ''}${isP2 ? 'P2' : (!isP1 ? `${u.wins}W` : '')}</span>
                </div>
                <p class="pb-mute" style="margin-top:6px;">${esc(f.bio)}</p>
                <div class="pb-stat-row"><span>HP ${f.hp}</span><span>SPD ${f.walkSpeed}</span></div>
                <div class="pb-stat-bar"><div class="pb-stat-fill" style="width:${hpPct}%;background:${f.colors.primary};"></div></div>
                <div class="pb-stat-bar"><div class="pb-stat-fill" style="width:${spdPct}%;background:${f.colors.accent};"></div></div>
                <div class="pb-stat-row"><span>SP: ${esc(f.specialName)}</span><span>ULT: ${esc(f.ultimateName)}</span></div>
                ${showP2 ? `<button class="pb-btn pb-btn-sm" style="margin-top:8px;width:100%;" data-action="pick-p2" data-fid="${f.id}">Set as P2</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
        ${app.mode === 'arcade' ? `
          <div class="pb-section-title">Arcade Ladder (${esc(getFighter(app.p1FighterId).name)})</div>
          <div class="pb-pill-group">
            ${app.arcadeLadder.map((n, i) => `<span class="pb-pill ${i === app.arcadeStageIdx ? 'active' : ''}">${esc(n.title)} (${n.difficulty.toUpperCase()})</span>`).join('')}
          </div>
        ` : ''}
        ${app.mode === 'daily' ? `
          <div class="pb-section-title">Today's Daily Duel</div>
          <p class="pb-mute">Opponent: <strong>${esc(getFighter(app.dailyConfig.opponentId).name)}</strong> • Difficulty: <strong>${esc(app.dailyConfig.difficulty.toUpperCase())}</strong> • Objective: <strong>${esc(app.dailyConfig.objective)}</strong></p>
        ` : ''}
        <div class="pb-section-title">Arena & Round Timer</div>
        <div class="pb-pill-group">
          ${ARENAS.map((a) => `<button class="pb-pill ${app.arenaId === a.id ? 'active' : ''}" data-action="pick-arena" data-aid="${a.id}">${esc(a.name)}</button>`).join('')}
          ${[45, 60, 90].map((sec) => `<button class="pb-pill ${app.roundSeconds === sec ? 'active' : ''}" data-action="pick-timer" data-sec="${sec}">${sec}s</button>`).join('')}
        </div>
      </div>
    `;
  }

  function renderOnlineLobby() {
    const t = ensureTransport();
    const ts = t.getState();
    const myPlayer = ts.players.find((p) => p.seat === ts.mySeat);
    const bothReady = ts.players.length === 2 && ts.players.every((p) => p.ready);
    return `
      <div class="pb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <h2 class="pb-card-title">Online Friend Battle <span class="pb-badge">Beta</span></h2>
          <span class="pb-mute">Status: <strong>${esc(ts.status)}</strong> ${ts.pingMs ? `• ${ts.pingMs}ms` : ''}</span>
        </div>
        <p class="pb-mute">Beta P2P via WebRTC/PeerJS. Strict corporate or symmetric NATs may require a TURN relay. 10s disconnect triggers automatic forfeit.</p>
        ${!ts.roomCode ? `
          <div class="pb-actions">
            <button class="pb-btn pb-btn-primary" data-action="online-host">Host Private Room</button>
            <input class="pb-input" type="text" maxlength="4" placeholder="4-LETTER CODE" value="${esc(app.onlineJoinCode)}" data-pb-join-input style="width:160px;text-transform:uppercase;" />
            <button class="pb-btn" data-action="online-join">Join Room</button>
          </div>
        ` : `
          <div class="pb-actions">
            <span class="pb-badge" style="font-size:1rem;padding:6px 12px;">ROOM: ${esc(ts.roomCode)}</span>
            <button class="pb-btn pb-btn-sm" data-action="online-copy-code">Copy Code</button>
            <button class="pb-btn pb-btn-sm" data-action="online-share-link">Share ?pb=${esc(ts.roomCode)}</button>
            <button class="pb-btn pb-btn-sm" data-action="online-leave">Leave Room</button>
          </div>
          <div class="pb-section-title">Players</div>
          <div class="pb-roster-grid">
            ${ts.players.map((p) => `
              <div class="pb-card">
                <strong>P${p.seat}: ${esc(p.name)} ${p.seat === ts.mySeat ? '(You)' : ''}</strong>
                <span class="pb-mute">Fighter: ${esc(getFighter(p.fighterId).name)} • ${p.ready ? 'READY' : 'Selecting...'}</span>
              </div>
            `).join('')}
          </div>
          <div class="pb-section-title">Your Fighter & Arena</div>
          <div class="pb-pill-group">
            ${FIGHTERS.map((f) => `<button class="pb-pill ${myPlayer?.fighterId === f.id ? 'active' : ''}" data-action="online-fighter" data-fid="${f.id}">${esc(f.name)}</button>`).join('')}
          </div>
          ${ts.isHost ? `
            <div class="pb-pill-group" style="margin-top:8px;">
              ${ARENAS.map((a) => `<button class="pb-pill ${ts.arenaId === a.id ? 'active' : ''}" data-action="online-arena" data-aid="${a.id}">${esc(a.name)}</button>`).join('')}
            </div>
          ` : ''}
          <div class="pb-actions" style="margin-top:10px;">
            <button class="pb-btn ${myPlayer?.ready ? 'pb-btn-accent' : 'pb-btn-primary'}" data-action="online-ready">${myPlayer?.ready ? 'Unready' : 'Ready Up'}</button>
            ${ts.isHost ? `<button class="pb-btn pb-btn-primary" ${bothReady ? '' : 'disabled'} data-action="online-start">Start Match</button>` : ''}
          </div>
        `}
      </div>
    `;
  }

  function renderControls() {
    return `
      <div class="pb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 class="pb-card-title">Controls & Accessibility</h2>
          <button class="pb-btn pb-btn-sm" data-action="reset-bindings">Reset Defaults</button>
        </div>
        <div class="pb-pill-group">
          <button class="pb-pill ${prefs.controlMode === 'advanced' ? 'active' : ''}" data-action="set-ctrl-mode" data-val="advanced">Advanced Controls</button>
          <button class="pb-pill ${prefs.controlMode === 'simple' ? 'active' : ''}" data-action="set-ctrl-mode" data-val="simple">Simple Controls</button>
          <button class="pb-pill ${prefs.reducedShake ? 'active' : ''}" data-action="toggle-shake">Reduced Screen Shake: ${prefs.reducedShake ? 'ON' : 'OFF'}</button>
          <button class="pb-pill" data-action="cycle-touch">Touch Pad: ${prefs.touchControls.toUpperCase()}</button>
        </div>
        <div class="pb-roster-grid" style="margin-top:10px;">
          ${[1, 2].map((seat) => {
            const b = seat === 1 ? prefs.p1Bindings : prefs.p2Bindings;
            return `
              <div class="pb-card">
                <strong>Player ${seat} Keybindings</strong>
                <table class="pb-table">
                  ${ACTION_LABELS.map(([act, label]) => {
                    const active = app.rebinding && app.rebinding.seat === seat && app.rebinding.action === act;
                    return `<tr><td>${label}</td><td><button class="pb-btn pb-btn-sm" data-action="rebind" data-seat="${seat}" data-act="${act}">${active ? 'Press Key...' : esc(formatKeyCode(b[act]))}</button></td></tr>`;
                  }).join('')}
                </table>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderFightStage() {
    const p1 = getFighter(app.p1FighterId);
    const p2 = getFighter(app.p2FighterId);
    const showTouch =
      prefs.touchControls === 'always' || (prefs.touchControls === 'auto' && isTouchDevice);
    const tut = TRAINING_TUTORIALS[app.trainingStepIdx];
    const moves = app.mode === 'training' && app.trainingShowMoves ? getMoveListForFighter(p1.id) : [];

    return `
      <div class="pb-portrait-hint">Rotate device to landscape for the best Pocket Brawlers view!</div>
      <div class="pb-stage-wrap">
        <canvas class="pb-canvas" width="${STAGE_WIDTH}" height="${STAGE_HEIGHT}"></canvas>
        <div class="pb-hud">
          <div class="pb-hud-side p1">
            <div class="pb-hud-name">
              <span style="color:${p1.colors.primary}">${esc(p1.name)}</span>
              <div class="pb-dots">
                ${Array.from({ length: ROUNDS_TO_WIN }, (_, i) => `<span class="pb-dot ${(app.matchState?.p1Rounds || 0) > i ? 'won' : ''}"></span>`).join('')}
              </div>
            </div>
            <div class="pb-hp-track"><div class="pb-hp-trail" data-pb-p1-trail style="width:100%"></div><div class="pb-hp-fill" data-pb-p1-hp style="width:100%"></div></div>
            <div class="pb-meter-track"><div class="pb-meter-fill" data-pb-p1-meter style="width:0%"></div></div>
          </div>
          <div class="pb-timer-box" data-action="toggle-pause" title="Pause">
            <div class="pb-timer-num" data-pb-timer>${app.mode === 'training' ? '∞' : app.roundSeconds}</div>
            ${app.mode === 'online' ? `<div style="font-size:0.65rem;color:#38bdf8;" data-pb-ping>${app.onlinePingMs}ms</div>` : ''}
            ${app.isReplayPlayback ? `<div style="font-size:0.65rem;color:#facc15;">REPLAY</div>` : ''}
          </div>
          <div class="pb-hud-side p2">
            <div class="pb-hud-name">
              <div class="pb-dots">
                ${Array.from({ length: ROUNDS_TO_WIN }, (_, i) => `<span class="pb-dot ${(app.matchState?.p2Rounds || 0) > i ? 'won' : ''}"></span>`).join('')}
              </div>
              <span style="color:${p2.colors.primary}">${esc(p2.name)}</span>
            </div>
            <div class="pb-hp-track"><div class="pb-hp-trail" data-pb-p2-trail style="width:100%"></div><div class="pb-hp-fill" data-pb-p2-hp style="width:100%"></div></div>
            <div class="pb-meter-track"><div class="pb-meter-fill" data-pb-p2-meter style="width:0%"></div></div>
          </div>
        </div>
        <div class="pb-combo-badge p1" data-pb-combo-p1 style="display:none"></div>
        <div class="pb-combo-badge p2" data-pb-combo-p2 style="display:none"></div>
        ${app.onlineFrozen ? `
          <div class="pb-banner-overlay">
            <h3>Connection Interrupted</h3>
            <p class="pb-mute">Waiting for opponent (${Math.ceil(app.onlineFreezeMs / 1000)}s before forfeit)...</p>
          </div>
        ` : ''}
        ${app.paused ? `
          <div class="pb-banner-overlay">
            <h2 style="margin:0;">PAUSED</h2>
            <div class="pb-actions">
              <button class="pb-btn pb-btn-primary" data-action="toggle-pause">Resume</button>
              <button class="pb-btn" data-action="abort-fight">Exit Match</button>
            </div>
          </div>
        ` : ''}
      </div>
      ${app.mode === 'training' ? `
        <div class="pb-training-bar">
          <button class="pb-btn pb-btn-sm" data-action="tr-dummy">Dummy: ${app.trainingDummyMode.toUpperCase()}</button>
          <button class="pb-btn pb-btn-sm" data-action="tr-inf">Infinite HP/Meter: ${app.trainingInfMeter ? 'ON' : 'OFF'}</button>
          <button class="pb-btn pb-btn-sm" data-action="tr-hitbox">Hitboxes: ${app.trainingShowHitboxes ? 'ON' : 'OFF'}</button>
          <button class="pb-btn pb-btn-sm" data-action="tr-reset">Reset Positions</button>
          <button class="pb-btn pb-btn-sm" data-action="tr-moves">${app.trainingShowMoves ? 'Hide' : 'Show'} Frame Data</button>
        </div>
        <div class="pb-card" style="margin-top:8px;padding:10px 14px;">
          <div data-pb-tutorial-box style="font-size:0.86rem;">
            <strong>Step ${tut.step}/${TRAINING_TUTORIALS.length}: ${esc(tut.title)}</strong> — ${esc(tut.instruction)} <span class="pb-mute">(${esc(tut.hint)})</span>
          </div>
          <div class="pb-input-history" data-pb-input-history></div>
          ${app.trainingShowMoves ? `
            <table class="pb-table" style="margin-top:6px;">
              <thead><tr><th>Input</th><th>Move</th><th>Start</th><th>Act</th><th>Rec</th><th>Dmg</th><th>Notes</th></tr></thead>
              <tbody>
                ${moves.map((m) => `<tr><td>${esc(m.input)}</td><td>${esc(m.name)}</td><td>${m.startup}f</td><td>${m.active}f</td><td>${m.recovery}f</td><td>${m.damage}</td><td>${esc(m.properties)}</td></tr>`).join('')}
              </tbody>
            </table>
          ` : ''}
        </div>
      ` : ''}
      <div class="pb-touch-bar ${showTouch ? 'visible' : ''}">
        <div class="pb-touch-pad">
          <div></div><button class="pb-tbtn" data-touch="up">↑</button><div></div>
          <button class="pb-tbtn" data-touch="left">←</button><button class="pb-tbtn" data-touch="down">↓</button><button class="pb-tbtn" data-touch="right">→</button>
        </div>
        <div class="pb-touch-btns">
          <button class="pb-tbtn" data-touch="light">L</button>
          <button class="pb-tbtn" data-touch="heavy">H</button>
          <button class="pb-tbtn" data-touch="special">SP</button>
          <button class="pb-tbtn" data-touch="block">BLK</button>
          <button class="pb-tbtn" data-touch="dash">DSH</button>
          <button class="pb-tbtn" data-touch="ult">ULT</button>
        </div>
      </div>
    `;
  }

  function renderResults() {
    const r = app.lastResult;
    if (!r) return `<div class="pb-card"><p class="pb-mute">No match results available.</p></div>`;
    const canAdvanceArcade = app.mode === 'arcade' && r.won && app.arcadeStageIdx < app.arcadeLadder.length - 1;
    return `
      <div class="pb-card" style="text-align:center;">
        <h2 style="margin:0;font-size:1.5rem;">${r.winnerSeat === 1 ? `${esc(r.p1Fighter.name)} WINS!` : r.winnerSeat === 2 ? `${esc(r.p2Fighter.name)} WINS!` : 'DRAW MATCH'}</h2>
        <p class="pb-mute">${esc(r.modeLabel)} • ${esc(r.finishType)} • Score: ${r.p1Rounds} - ${r.p2Rounds} • Best Combo: ${r.bestCombo} • +${r.xp} XP</p>
        ${r.arcadeCleared ? `<p style="color:#facc15;font-weight:800;">ARCADE LADDER CHAMPION!</p>` : ''}
        ${app.mode === 'daily' ? `<p style="color:${r.dailyObjectiveMet ? '#4ade80' : '#f87171'};font-weight:700;">Daily Objective (${esc(app.dailyConfig.objective)}): ${r.dailyObjectiveMet ? 'CLEARED' : 'MISSED'}</p>` : ''}
        <div class="pb-actions" style="justify-content:center;margin-top:8px;">
          ${canAdvanceArcade ? `<button class="pb-btn pb-btn-primary" data-action="arcade-next">Next Stage (${app.arcadeStageIdx + 2}/4)</button>` : `<button class="pb-btn pb-btn-primary" data-action="rematch">Rematch</button>`}
          ${app.inputLog.length > 0 ? `<button class="pb-btn" data-action="watch-replay">Watch Replay</button>` : ''}
          ${app.inputLog.length > 0 ? `<button class="pb-btn" data-action="export-replay">Export Replay JSON</button>` : ''}
          ${app.lastResultCanvas ? `<button class="pb-btn pb-btn-accent" data-action="share-card">Share Result Card</button>` : ''}
          ${app.lastHighlightBlob ? `<button class="pb-btn" data-action="save-clip">Save Highlight Clip</button>` : ''}
          ${app.mode === 'daily' ? `<button class="pb-btn" data-action="share-daily">Share Daily Text</button>` : ''}
          <button class="pb-btn" data-action="go-landing">Mode Select</button>
          ${typeof ctx.onExit === 'function' ? `<button class="pb-btn" data-action="exit-hub">Return to Arcade</button>` : ''}
        </div>
      </div>
    `;
  }

  // Event delegation for clicks
  function onRootClick(e) {
    const target = e.target.closest('[data-action], [data-mode]');
    if (!target) return;

    if (e.target.closest('[data-stop-prop]') && target.hasAttribute('data-mode')) {
      return;
    }

    const mode = target.getAttribute('data-mode');
    if (mode) {
      app.mode = mode;
      if (mode === 'online') {
        app.screen = 'online';
      } else if (mode === 'arcade') {
        app.arcadeLadder = createArcadeLadder(app.p1FighterId);
        app.arcadeStageIdx = 0;
        app.screen = 'setup';
      } else {
        app.screen = 'setup';
      }
      render();
      return;
    }

    const action = target.getAttribute('data-action');
    if (!action) return;

    if (action === 'go-landing') {
      stopFightLoop();
      app.screen = 'landing';
      render();
    } else if (action === 'go-controls') {
      app.screen = 'controls';
      render();
    } else if (action === 'exit-hub') {
      ctx.onExit?.();
    } else if (action === 'set-diff') {
      app.aiDifficulty = target.getAttribute('data-diff') || 'medium';
      render();
    } else if (action === 'pick-p1') {
      app.p1FighterId = target.getAttribute('data-fid') || 'volt';
      if (app.mode === 'arcade') app.arcadeLadder = createArcadeLadder(app.p1FighterId);
      render();
    } else if (action === 'pick-p2') {
      e.stopPropagation();
      app.p2FighterId = target.getAttribute('data-fid') || 'bront';
      render();
    } else if (action === 'pick-arena') {
      app.arenaId = target.getAttribute('data-aid') || ARENAS[0].id;
      render();
    } else if (action === 'pick-timer') {
      app.roundSeconds = Number(target.getAttribute('data-sec')) || DEFAULT_ROUND_SEC;
      prefs.roundSeconds = app.roundSeconds;
      writeStorage(STORAGE_KEYS.PREFS, prefs);
      render();
    } else if (action === 'start-match') {
      startMatch();
    } else if (action === 'toggle-pause') {
      app.paused = !app.paused;
      render();
      if (app.screen === 'fight' && !renderer) mountCanvasAndStartLoop();
    } else if (action === 'abort-fight') {
      stopFightLoop();
      if (app.mode === 'online') transport?.leaveRoom('aborted');
      app.screen = 'landing';
      render();
    } else if (action === 'tr-dummy') {
      const order = ['stand', 'block', 'crouch'];
      app.trainingDummyMode = order[(order.indexOf(app.trainingDummyMode) + 1) % order.length];
      render();
      mountCanvasAndStartLoop();
    } else if (action === 'tr-inf') {
      app.trainingInfMeter = !app.trainingInfMeter;
      render();
      mountCanvasAndStartLoop();
    } else if (action === 'tr-hitbox') {
      app.trainingShowHitboxes = !app.trainingShowHitboxes;
      render();
      mountCanvasAndStartLoop();
    } else if (action === 'tr-reset') {
      app.matchState = createMatchState(app.initialConfig);
      renderer?.reset();
    } else if (action === 'tr-moves') {
      app.trainingShowMoves = !app.trainingShowMoves;
      render();
      mountCanvasAndStartLoop();
    } else if (action === 'rematch') {
      if (app.mode === 'online') {
        transport?.requestRematch();
        showToast('Rematch requested...');
      } else {
        startMatch();
      }
    } else if (action === 'arcade-next') {
      app.arcadeStageIdx += 1;
      startMatch();
    } else if (action === 'watch-replay') {
      startReplayPlayback(app.initialConfig, app.inputLog);
    } else if (action === 'watch-saved-replay') {
      const r = replays[Number(target.getAttribute('data-idx'))];
      if (r) startReplayPlayback(r.initialConfig, r.inputLog);
    } else if (action === 'export-replay') {
      const blob = new Blob([JSON.stringify({ initialConfig: app.initialConfig, inputLog: app.inputLog }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pocket-brawlers-replay-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (action === 'share-card') {
      if (app.lastResultCanvas) {
        shareResultCard({
          canvas: app.lastResultCanvas,
          text: `${app.lastResult.p1Fighter.name} vs ${app.lastResult.p2Fighter.name} in Pocket Brawlers!`,
          shareTextFn: ctx.shareText,
        }).then((res) => {
          if (!res.shared) downloadResultCard(app.lastResultCanvas);
          else showToast(`Result shared (${res.method})`);
        });
      }
    } else if (action === 'save-clip') {
      if (app.lastHighlightBlob) {
        const url = URL.createObjectURL(app.lastHighlightBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pocket-brawlers-highlight-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } else if (action === 'share-daily') {
      const text = formatDailyShareText({
        dateStr: app.dailyConfig.dateStr,
        fighterName: app.lastResult.p1Fighter.name,
        opponentName: app.lastResult.p2Fighter.name,
        won: app.lastResult.won,
        objectiveMet: app.lastResult.dailyObjectiveMet,
        bestCombo: app.lastResult.bestCombo,
      });
      if (ctx.shareText) ctx.shareText(text);
      else if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text);
      showToast('Daily Duel summary copied!');
    } else if (action === 'set-ctrl-mode') {
      prefs.controlMode = target.getAttribute('data-val') || 'advanced';
      writeStorage(STORAGE_KEYS.PREFS, prefs);
      render();
    } else if (action === 'toggle-shake') {
      prefs.reducedShake = !prefs.reducedShake;
      writeStorage(STORAGE_KEYS.PREFS, prefs);
      render();
    } else if (action === 'cycle-touch') {
      const modes = ['auto', 'always', 'off'];
      prefs.touchControls = modes[(modes.indexOf(prefs.touchControls) + 1) % modes.length];
      writeStorage(STORAGE_KEYS.PREFS, prefs);
      render();
    } else if (action === 'reset-bindings') {
      prefs.p1Bindings = { ...DEFAULT_P1_BINDINGS };
      prefs.p2Bindings = { ...DEFAULT_P2_BINDINGS };
      writeStorage(STORAGE_KEYS.PREFS, prefs);
      render();
    } else if (action === 'rebind') {
      app.rebinding = { seat: Number(target.getAttribute('data-seat')), action: target.getAttribute('data-act') };
      render();
    } else if (action === 'online-host') {
      ensureTransport().hostRoom({ name: ctx.playerName || 'Player 1', fighterId: app.p1FighterId }, { arenaId: app.arenaId }).then(() => render()).catch(() => {});
    } else if (action === 'online-join') {
      const inp = root.querySelector('[data-pb-join-input]');
      const code = (inp?.value || app.onlineJoinCode || '').trim().toUpperCase();
      ensureTransport().joinRoom(code, { name: ctx.playerName || 'Player 2', fighterId: app.p1FighterId }).then(() => render()).catch(() => {});
    } else if (action === 'online-copy-code') {
      const code = transport?.getState().roomCode;
      if (code && navigator.clipboard?.writeText) navigator.clipboard.writeText(code);
      showToast(`Room code ${code} copied!`);
    } else if (action === 'online-share-link') {
      const code = transport?.getState().roomCode;
      const url = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}?pb=${code}` : `?pb=${code}`;
      if (ctx.shareText) ctx.shareText(url);
      else if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url);
      showToast('Invite link copied!');
    } else if (action === 'online-leave') {
      transport?.leaveRoom('user_left');
      render();
    } else if (action === 'online-fighter') {
      transport?.selectFighter(target.getAttribute('data-fid'));
    } else if (action === 'online-arena') {
      transport?.selectArena(target.getAttribute('data-aid'));
    } else if (action === 'online-ready') {
      const ts = transport?.getState();
      const me = ts?.players.find((p) => p.seat === ts.mySeat);
      transport?.setReady(!me?.ready);
    } else if (action === 'online-start') {
      transport?.startMatch();
    }
  }

  function onKeyDown(e) {
    if (app.rebinding) {
      e.preventDefault();
      const b = app.rebinding.seat === 1 ? prefs.p1Bindings : prefs.p2Bindings;
      b[app.rebinding.action] = e.code;
      app.rebinding = null;
      writeStorage(STORAGE_KEYS.PREFS, prefs);
      render();
      return;
    }
    if (e.code === 'Escape' && app.screen === 'fight') {
      e.preventDefault();
      app.paused = !app.paused;
      render();
      if (!renderer) mountCanvasAndStartLoop();
      return;
    }
    if (app.screen === 'fight') {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      pressedKeys.add(e.code);
    }
  }

  function onKeyUp(e) {
    pressedKeys.delete(e.code);
  }

  function onTouchPointer(active, e) {
    const btn = e.target.closest('[data-touch]');
    if (!btn) return;
    e.preventDefault();
    const act = btn.getAttribute('data-touch');
    if (act && act in touchInput) {
      touchInput[act] = active;
      btn.classList.toggle('active', active);
    }
  }

  const onPointerDown = (e) => onTouchPointer(true, e);
  const onPointerUp = (e) => onTouchPointer(false, e);

  root.addEventListener('click', onRootClick);
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerUp);
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
  }

  render();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopFightLoop();
      if (toastTimer) clearTimeout(toastTimer);
      if (toastEl) toastEl.remove();
      root.removeEventListener('click', onRootClick);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointerup', onPointerUp);
      root.removeEventListener('pointercancel', onPointerUp);
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      }
      combatAudio.destroy();
      if (transport) {
        transport.destroy();
        transport = null;
      }
      if (createdStyleEl && typeof document !== 'undefined') {
        document.getElementById(STYLE_ID)?.remove();
      }
      container.innerHTML = '';
    },
  };
}
