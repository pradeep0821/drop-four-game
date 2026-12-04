/**
 * Drift Dash — Main Game Module & UI Controller
 * Zero-dependency ES module exporting `mount(container, ctx)`.
 *
 * @module drift-dash/index
 */

import { TRACKS, getTrackById } from './tracks.js';
import {
  CAR_PALETTE,
  buildTrackGeometry,
  createRaceState,
  stepRace,
  formatLapTime
} from './engine.js';
import { createRenderer } from './renderer.js';
import { createDriftNetwork } from './net.js';

const STYLE_ID = 'dd-scoped-styles';
const TUTORIAL_KEY = 'dd_tutorial_seen_v1';
const PREFS_KEY = 'dd_prefs_v1';
const STATS_KEY = 'dd_stats_v1';
const GHOST_KEY_PREFIX = 'dd_ghost_';
const GHOST_KEY_SUFFIX = '_v1';

const FIXED_DT_MS = 1000 / 60;
const SNAPSHOT_INTERVAL_MS = 50; // ~20Hz host -> guest
const INPUT_SEND_INTERVAL_MS = 33; // ~30Hz guest -> host
const GHOST_SAMPLE_INTERVAL_MS = 60;

const AI_ROSTER = [
  { name: 'Blaze AI', avatar: '🔥' },
  { name: 'Viper AI', avatar: '⚡' },
  { name: 'Nova AI', avatar: '🌟' },
  { name: 'Apex AI', avatar: '🏁' }
];

const SCOPED_CSS = `
.dd-root {
  --dd-bg: var(--bg, #0b1020);
  --dd-card: var(--card, #141b33);
  --dd-ink: var(--ink, #f8fafc);
  --dd-mute: var(--mute, #94a3b8);
  --dd-line: var(--line, rgba(148, 163, 184, 0.22));
  --dd-soft: var(--soft, rgba(255, 255, 255, 0.06));
  --dd-bd: var(--bd, #38bdf8);
  --dd-bd2: var(--bd2, #f97316);
  position: relative;
  width: 100%;
  min-height: 100%;
  background: radial-gradient(circle at top right, rgba(56, 189, 248, 0.12), transparent 45%),
              radial-gradient(circle at bottom left, rgba(249, 115, 22, 0.12), transparent 45%),
              var(--dd-bg);
  color: var(--dd-ink);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  box-sizing: border-box;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.dd-root *, .dd-root *::before, .dd-root *::after {
  box-sizing: border-box;
}
.dd-shell {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex: 1;
}
.dd-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.dd-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dd-logo {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--dd-bd2), #ec4899);
  display: grid;
  place-items: center;
  font-size: 20px;
  box-shadow: 0 6px 18px rgba(249, 115, 22, 0.35);
}
.dd-title {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.dd-subtitle {
  margin: 0;
  font-size: 0.78rem;
  color: var(--dd-mute);
}
.dd-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dd-btn {
  appearance: none;
  border: 1px solid var(--dd-line);
  background: var(--dd-soft);
  color: var(--dd-ink);
  border-radius: 10px;
  padding: 9px 14px;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
  text-decoration: none;
}
.dd-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.12);
  border-color: var(--dd-bd);
}
.dd-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.dd-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dd-btn-primary {
  background: linear-gradient(135deg, var(--dd-bd), #2563eb);
  border-color: transparent;
  color: #ffffff;
  box-shadow: 0 4px 14px rgba(37, 99, 235, 0.35);
}
.dd-btn-primary:hover:not(:disabled) {
  background: linear-gradient(135deg, #60a5fa, #3b82f6);
}
.dd-btn-accent {
  background: linear-gradient(135deg, var(--dd-bd2), #e11d48);
  border-color: transparent;
  color: #ffffff;
  box-shadow: 0 4px 14px rgba(225, 29, 72, 0.35);
}
.dd-btn-sm {
  padding: 6px 10px;
  font-size: 0.8rem;
  border-radius: 8px;
}
.dd-card {
  background: var(--dd-card);
  border: 1px solid var(--dd-line);
  border-radius: 16px;
  padding: 16px;
}
.dd-mode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
.dd-mode-card {
  background: var(--dd-card);
  border: 1px solid var(--dd-line);
  border-radius: 16px;
  padding: 18px;
  text-align: left;
  color: var(--dd-ink);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.dd-mode-card:hover {
  transform: translateY(-2px);
  border-color: var(--dd-bd);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.25);
}
.dd-mode-icon {
  font-size: 1.75rem;
}
.dd-mode-title {
  font-size: 1.05rem;
  font-weight: 700;
}
.dd-mode-desc {
  font-size: 0.84rem;
  color: var(--dd-mute);
  line-height: 1.35;
}
.dd-stats-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
}
.dd-stat-box {
  background: var(--dd-soft);
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  padding: 10px 12px;
}
.dd-stat-val {
  font-size: 1.1rem;
  font-weight: 800;
}
.dd-stat-lbl {
  font-size: 0.72rem;
  color: var(--dd-mute);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.dd-track-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 14px;
}
.dd-track-card {
  background: var(--dd-card);
  border: 2px solid var(--dd-line);
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  transition: transform 0.14s ease, border-color 0.14s ease;
}
.dd-track-card:hover {
  transform: translateY(-2px);
}
.dd-track-card.is-selected {
  border-color: var(--dd-bd);
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.22);
}
.dd-track-swatch {
  height: 76px;
  padding: 12px;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.dd-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  background: rgba(15, 23, 42, 0.75);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.dd-badge-easy { color: #4ade80; }
.dd-badge-medium { color: #facc15; }
.dd-badge-hard { color: #fb7185; }
.dd-track-body {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}
.dd-track-name {
  font-size: 1.05rem;
  font-weight: 700;
}
.dd-track-meta {
  font-size: 0.8rem;
  color: var(--dd-mute);
  display: flex;
  justify-content: space-between;
}
.dd-lobby-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
}
.dd-input {
  width: 100%;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dd-line);
  background: rgba(15, 23, 42, 0.55);
  color: var(--dd-ink);
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  outline: none;
}
.dd-input:focus {
  border-color: var(--dd-bd);
}
.dd-room-code {
  font-size: 2rem;
  font-weight: 900;
  letter-spacing: 0.18em;
  color: var(--dd-bd);
  background: rgba(56, 189, 248, 0.1);
  border: 1px dashed var(--dd-bd);
  border-radius: 12px;
  padding: 8px 16px;
  text-align: center;
}
.dd-slot-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dd-slot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--dd-soft);
  border: 1px solid var(--dd-line);
}
.dd-slot.is-empty {
  opacity: 0.5;
  border-style: dashed;
}
.dd-slot-player {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
}
.dd-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.dd-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #94a3b8;
}
.dd-dot.is-open { background: #4ade80; }
.dd-dot.is-connecting, .dd-dot.is-reconnecting { background: #facc15; }
.dd-dot.is-error { background: #ef4444; }

/* Race Stage */
.dd-stage {
  position: relative;
  width: 100%;
  height: min(82vh, 720px);
  min-height: 440px;
  background: #090b1a;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}
.dd-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.dd-hud-top {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  pointer-events: none;
  gap: 8px;
}
.dd-hud-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  pointer-events: auto;
}
.dd-hud-card {
  background: rgba(15, 23, 42, 0.78);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 12px;
  padding: 6px 12px;
  display: flex;
  flex-direction: column;
  min-width: 68px;
}
.dd-hud-lbl {
  font-size: 0.65rem;
  color: #94a3b8;
  text-transform: uppercase;
  font-weight: 700;
  letter-spacing: 0.05em;
}
.dd-hud-val {
  font-size: 1rem;
  font-weight: 800;
  color: #f8fafc;
  font-variant-numeric: tabular-nums;
}
.dd-hud-bottom {
  position: absolute;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 12px;
  background: rgba(15, 23, 42, 0.8);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 14px;
  padding: 8px 14px;
  pointer-events: none;
  z-index: 4;
}
.dd-nitro-wrap {
  width: 120px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dd-nitro-bar {
  width: 100%;
  height: 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}
.dd-nitro-fill {
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #f97316, #facc15);
  transition: width 0.08s linear;
}
.dd-countdown {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
  z-index: 6;
}
.dd-countdown-text {
  font-size: clamp(3.2rem, 11vw, 6rem);
  font-weight: 900;
  color: #ffffff;
  text-shadow: 0 6px 28px rgba(0, 0, 0, 0.75), 0 0 24px rgba(56, 189, 248, 0.7);
  animation: ddPop 0.45s ease;
}
.dd-lap-toast {
  position: absolute;
  top: 76px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid var(--dd-bd);
  color: #f8fafc;
  padding: 7px 16px;
  border-radius: 999px;
  font-size: 0.88rem;
  font-weight: 700;
  pointer-events: none;
  z-index: 7;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}
@keyframes ddPop {
  0% { transform: scale(0.6); opacity: 0; }
  65% { transform: scale(1.12); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}

/* Mobile Touch Controls */
.dd-touch-layer {
  position: absolute;
  inset: auto 12px 14px 12px;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  pointer-events: none;
  z-index: 5;
}
.dd-touch-layer.is-swapped {
  flex-direction: row-reverse;
}
.dd-touch-cluster {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  pointer-events: auto;
}
.dd-touch-btn {
  width: 64px;
  height: 64px;
  border-radius: 18px;
  border: 2px solid rgba(255, 255, 255, 0.28);
  background: rgba(15, 23, 42, 0.65);
  backdrop-filter: blur(6px);
  color: #ffffff;
  font-size: 1.1rem;
  font-weight: 800;
  display: grid;
  place-items: center;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  cursor: pointer;
}
.dd-touch-btn.is-active {
  background: rgba(56, 189, 248, 0.55);
  border-color: #ffffff;
  transform: scale(0.95);
}
.dd-touch-btn-gas {
  width: 72px;
  height: 76px;
  background: rgba(16, 185, 129, 0.48);
}
.dd-touch-btn-nitro {
  width: 64px;
  height: 58px;
  background: rgba(249, 115, 22, 0.55);
  font-size: 0.78rem;
}
.dd-touch-btn-brake {
  width: 64px;
  height: 58px;
  background: rgba(239, 68, 68, 0.45);
  font-size: 0.72rem;
}
@media (hover: hover) and (pointer: fine) and (min-width: 900px) {
  .dd-touch-layer {
    opacity: 0.45;
  }
}
@media (max-width: 640px) {
  .dd-stage {
    height: calc(100dvh - 16px);
    min-height: 380px;
  }
  .dd-hud-bottom {
    bottom: 98px;
    padding: 5px 10px;
  }
}

/* Modal & Results */
.dd-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(2, 6, 23, 0.72);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
  z-index: 50;
}
.dd-modal {
  width: 100%;
  max-width: 440px;
  background: var(--dd-card);
  border: 1px solid var(--dd-line);
  border-radius: 18px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dd-standings {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dd-standing-row {
  display: grid;
  grid-template-columns: 44px 1fr auto auto;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--dd-soft);
  border: 1px solid var(--dd-line);
}
.dd-standing-row.is-me {
  border-color: var(--dd-bd);
  background: rgba(56, 189, 248, 0.12);
}
.dd-notice {
  font-size: 0.78rem;
  color: var(--dd-mute);
  line-height: 1.4;
}
.dd-toast-banner {
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid var(--dd-bd);
  color: var(--dd-ink);
  border-radius: 10px;
  padding: 8px 12px;
  font-size: 0.85rem;
  font-weight: 600;
}
`;

function safeStorageGet(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeStorageSet(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage quota errors */
  }
}

function ordinalPlace(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function defaultStats() {
  return {
    totalRaces: 0,
    wins: 0,
    bestLapByTrack: {},
    bestRaceByTrack: {},
    totalDistance: 0,
    trackCounts: {},
    favoriteTrack: null,
    nitroUsed: 0
  };
}

/**
 * Normalize a track definition so both engine (`pickups`, `obstacle.type`)
 * and renderer (`powerUpSpawns`, `obstacle.kind`) work seamlessly.
 * @param {object} rawTrack
 * @returns {object}
 */
function normalizeTrack(rawTrack) {
  const pickups = Array.isArray(rawTrack.pickups)
    ? rawTrack.pickups
    : (rawTrack.powerUpSpawns || []);
  const obstacles = (rawTrack.obstacles || []).map((obs) => ({
    ...obs,
    type: obs.type || obs.kind || 'barrier'
  }));
  return {
    ...rawTrack,
    pickups,
    obstacles
  };
}

/**
 * Create a compact network snapshot from authoritative race state.
 * @param {object} state
 * @returns {object}
 */
function buildNetSnapshot(state) {
  return {
    phase: state.phase,
    countdownMs: Math.round(state.countdownMs),
    raceTimeMs: Math.round(state.raceTimeMs),
    standings: state.standings,
    finishOrder: state.finishOrder,
    pickups: state.pickups.map((p) => (p.active ? 1 : 0)),
    cars: state.cars.map((c) => ({
      id: c.id,
      seat: c.seat,
      name: c.name,
      avatar: c.avatar,
      color: c.color,
      isAI: c.isAI,
      x: Math.round(c.x * 10) / 10,
      y: Math.round(c.y * 10) / 10,
      angle: Math.round(c.angle * 1000) / 1000,
      speed: Math.round(c.speed),
      lap: c.lap,
      bestLapMs: c.bestLapMs,
      finished: c.finished,
      finishTimeMs: c.finishTimeMs,
      nitro: Math.round(c.nitro),
      nitroActive: c.nitroActive,
      drifting: c.drifting,
      shieldMs: Math.round(c.shieldMs),
      boostMs: Math.round(c.boostMs),
      nitroMs: c.nitroActive ? 100 : 0,
      distance: Math.round(c.distance),
      nitroUsedCount: c.nitroUsedCount
    }))
  };
}

/**
 * Sample ghost car pose at `timeMs` from recorded frames.
 * @param {Array<{t: number, x: number, y: number, angle: number}>} frames
 * @param {number} timeMs
 * @returns {{x: number, y: number, angle: number}|null}
 */
function sampleGhostFrame(frames, timeMs) {
  if (!Array.isArray(frames) || frames.length === 0) return null;
  if (timeMs <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (timeMs >= last.t) return last;

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= timeMs) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(1, b.t - a.t);
  const f = (timeMs - a.t) / span;
  let da = b.angle - a.angle;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle + da * f
  };
}

/**
 * Mount Drift Dash into `container`.
 *
 * @param {HTMLElement} container
 * @param {Object} [ctx]
 * @param {string} [ctx.playerName]
 * @param {string} [ctx.avatar]
 * @param {string} [ctx.joinCode]
 * @param {Function} [ctx.onExit]
 * @param {Function} [ctx.recordArcadeResult]
 * @param {boolean} [ctx.reducedMotion]
 * @returns {{ destroy: Function }}
 */
export function mount(container, ctx = {}) {
  if (!container) {
    throw new Error('Drift Dash mount() requires a valid container element');
  }

  let destroyed = false;
  let createdStyleEl = null;

  if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
    createdStyleEl = document.createElement('style');
    createdStyleEl.id = STYLE_ID;
    createdStyleEl.textContent = SCOPED_CSS;
    document.head.appendChild(createdStyleEl);
  }

  const root = document.createElement('div');
  root.className = 'dd-root';
  container.innerHTML = '';
  container.appendChild(root);

  const playerInfo = {
    name: (ctx.playerName || 'Racer').trim().slice(0, 20) || 'Racer',
    avatar: ctx.avatar || '🏎️'
  };

  let prefs = {
    swapTouchControls: false,
    showMinimap: true,
    ...safeStorageGet(PREFS_KEY, {})
  };
  let stats = {
    ...defaultStats(),
    ...safeStorageGet(STATS_KEY, {})
  };

  // Screen state: 'home' | 'tracks' | 'lobby' | 'race' | 'results'
  let screen = 'home';
  let activeMode = 'quick'; // 'quick' | 'online' | 'timetrial'
  let selectedTrackId = TRACKS[0].id;
  let showTutorial = !safeStorageGet(TUTORIAL_KEY, false);
  let showSettings = false;
  let uiToast = '';
  let joinCodeInput = typeof ctx.joinCode === 'string' ? ctx.joinCode.toUpperCase().slice(0, 4) : '';
  let lobbyBusy = false;

  // Lobby & Network state
  let lobbyState = {
    roomCode: null,
    trackId: selectedTrackId,
    isHost: false,
    mySeat: -1,
    players: []
  };
  let netStatus = 'idle';

  // Race runtime state
  let rafId = null;
  let renderer = null;
  let activeTrack = null;
  let activeGeom = null;
  let raceState = null;
  let localCarId = 'p0';
  let isOnlineHost = false;
  let isOnlineGuest = false;
  let lastFrameTs = 0;
  let accumulatorMs = 0;
  let snapshotTimerMs = 0;
  let inputSendTimerMs = 0;

  // Guest interpolation state
  let prevNetSnap = null;
  let currNetSnap = null;
  let snapRecvTs = 0;

  // Remote inputs by seat on host
  const remoteInputsBySeat = new Map();

  // Ghost recording/playback for Time Trial
  let ghostPlaybackFrames = null;
  let ghostRecordFrames = [];
  let lastGhostRecordMs = -999;

  // Race HUD transient UI
  let lapToastText = '';
  let lapToastUntil = 0;
  let lastCountdownLabel = '';
  let lastResultsData = null;

  // Input state
  const keysDown = new Set();
  const touchState = {
    left: new Set(),
    right: new Set(),
    gas: new Set(),
    brake: new Set(),
    nitro: new Set()
  };

  const net = createDriftNetwork({
    onLobbyUpdate(payload) {
      if (destroyed) return;
      lobbyState = { ...payload };
      if (payload.trackId) {
        selectedTrackId = getTrackById(payload.trackId).id;
      }
      if (screen !== 'lobby') {
        screen = 'lobby';
      }
      renderUI();
    },
    onRaceStart({ trackId, racers }) {
      if (destroyed) return;
      startOnlineRace(trackId, racers);
    },
    onRaceState(snapshot) {
      if (destroyed || !isOnlineGuest) return;
      prevNetSnap = currNetSnap;
      currNetSnap = snapshot;
      snapRecvTs = performance.now();
      if (snapshot.phase === 'finished' && raceState && raceState.phase !== 'finished') {
        applySnapshotToGuestState(snapshot, 1);
        finishRaceAndShowResults();
      }
    },
    onRemoteInput(seat, input) {
      remoteInputsBySeat.set(seat, input);
    },
    onConnectionState(status) {
      netStatus = status;
      if (screen === 'lobby') renderUI();
      if (screen === 'race') updateRaceConnectionPill();
    },
    onToast(msg) {
      uiToast = msg;
      if (screen === 'lobby') renderUI();
    },
    onError(err) {
      lobbyBusy = false;
      uiToast = err?.message || 'Network error';
      if (screen === 'lobby') renderUI();
    },
    onLeft(reason) {
      lobbyBusy = false;
      stopRaceLoop();
      lobbyState = { roomCode: null, trackId: selectedTrackId, isHost: false, mySeat: -1, players: [] };
      if (reason && reason !== 'left') {
        uiToast = reason;
      }
      if (!destroyed && (screen === 'lobby' || screen === 'race')) {
        screen = 'lobby';
        renderUI();
      }
    }
  });

  function getReducedMotion() {
    if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  function readLocalInput() {
    const accel = keysDown.has('KeyW') || keysDown.has('ArrowUp') || touchState.gas.size > 0;
    const brake = keysDown.has('KeyS') || keysDown.has('ArrowDown') || touchState.brake.size > 0;
    const left = keysDown.has('KeyA') || keysDown.has('ArrowLeft') || touchState.left.size > 0;
    const right = keysDown.has('KeyD') || keysDown.has('ArrowRight') || touchState.right.size > 0;
    const nitro = keysDown.has('Space') || touchState.nitro.size > 0;
    const drift = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') || touchState.brake.size > 0;
    return {
      accel,
      brake,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      nitro,
      drift
    };
  }

  function stopRaceLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (renderer) {
      renderer.destroy();
      renderer = null;
    }
    keysDown.clear();
    Object.values(touchState).forEach((s) => s.clear());
  }

  function startOfflineRace(mode, trackId) {
    stopRaceLoop();
    activeMode = mode;
    selectedTrackId = trackId;
    activeTrack = normalizeTrack(getTrackById(trackId));
    activeGeom = buildTrackGeometry(activeTrack);
    isOnlineHost = false;
    isOnlineGuest = false;
    localCarId = 'p0';

    const racers = [
      {
        id: 'p0',
        seat: 0,
        name: playerInfo.name,
        avatar: playerInfo.avatar,
        color: CAR_PALETTE[0].color,
        isAI: false
      }
    ];

    if (mode === 'quick') {
      for (let i = 0; i < 3; i++) {
        racers.push({
          id: `ai-${i}`,
          seat: i + 1,
          name: AI_ROSTER[i].name,
          avatar: AI_ROSTER[i].avatar,
          color: CAR_PALETTE[(i + 1) % CAR_PALETTE.length].color,
          isAI: true
        });
      }
    }

    raceState = createRaceState({
      track: activeTrack,
      geom: activeGeom,
      racers,
      mode
    });

    ghostPlaybackFrames = mode === 'timetrial'
      ? safeStorageGet(`${GHOST_KEY_PREFIX}${activeTrack.id}${GHOST_KEY_SUFFIX}`, null)
      : null;
    ghostRecordFrames = [];
    lastGhostRecordMs = -999;

    enterRaceStage();
  }

  function startOnlineRace(trackId, racers) {
    stopRaceLoop();
    activeMode = 'online';
    selectedTrackId = getTrackById(trackId).id;
    activeTrack = normalizeTrack(getTrackById(selectedTrackId));
    activeGeom = buildTrackGeometry(activeTrack);
    isOnlineHost = lobbyState.isHost;
    isOnlineGuest = !lobbyState.isHost;
    localCarId = `seat-${Math.max(0, lobbyState.mySeat)}`;
    remoteInputsBySeat.clear();
    prevNetSnap = null;
    currNetSnap = null;
    ghostPlaybackFrames = null;

    const engineRacers = racers.map((r, idx) => ({
      id: `seat-${r.seat}`,
      seat: r.seat,
      name: r.name,
      avatar: r.avatar,
      color: CAR_PALETTE[idx % CAR_PALETTE.length].color,
      isAI: false
    }));

    raceState = createRaceState({
      track: activeTrack,
      geom: activeGeom,
      racers: engineRacers,
      mode: 'online'
    });

    enterRaceStage();
  }

  function enterRaceStage() {
    screen = 'race';
    lapToastText = '';
    lapToastUntil = 0;
    lastCountdownLabel = '';
    renderUI();

    const canvas = root.querySelector('#dd-canvas');
    renderer = createRenderer(canvas);
    lastFrameTs = performance.now();
    accumulatorMs = 0;
    snapshotTimerMs = 0;
    inputSendTimerMs = 0;

    rafId = requestAnimationFrame(raceLoop);
  }

  function applySnapshotToGuestState(snap, alpha) {
    if (!raceState || !snap) return;
    raceState.phase = snap.phase;
    raceState.countdownMs = snap.countdownMs;
    raceState.raceTimeMs = snap.raceTimeMs;
    raceState.standings = snap.standings || raceState.standings;
    raceState.finishOrder = snap.finishOrder || raceState.finishOrder;

    if (Array.isArray(snap.pickups)) {
      for (let i = 0; i < raceState.pickups.length && i < snap.pickups.length; i++) {
        raceState.pickups[i].active = Boolean(snap.pickups[i]);
      }
    }

    const prevMap = new Map((prevNetSnap?.cars || []).map((c) => [c.id, c]));
    for (const sc of snap.cars || []) {
      const car = raceState.cars.find((c) => c.id === sc.id);
      if (!car) continue;
      const pc = prevMap.get(sc.id);
      if (pc && alpha < 1) {
        car.x = pc.x + (sc.x - pc.x) * alpha;
        car.y = pc.y + (sc.y - pc.y) * alpha;
        let da = sc.angle - pc.angle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        car.angle = pc.angle + da * alpha;
      } else {
        car.x = sc.x;
        car.y = sc.y;
        car.angle = sc.angle;
      }
      car.speed = sc.speed;
      car.lap = sc.lap;
      car.bestLapMs = sc.bestLapMs;
      car.finished = sc.finished;
      car.finishTimeMs = sc.finishTimeMs;
      car.nitro = sc.nitro;
      car.nitroActive = sc.nitroActive;
      car.nitroMs = sc.nitroMs || (sc.nitroActive ? 100 : 0);
      car.drifting = sc.drifting;
      car.shieldMs = sc.shieldMs;
      car.boostMs = sc.boostMs;
      car.distance = sc.distance;
      car.nitroUsedCount = sc.nitroUsedCount;
    }
  }

  function handleEngineEvents(events) {
    for (const ev of events) {
      if (ev.type === 'lap' && ev.carId === localCarId) {
        lapToastText = `Lap ${ev.lap} — ${formatLapTime(ev.lapTimeMs)}`;
        lapToastUntil = performance.now() + 2600;
      } else if (ev.type === 'race_start') {
        lapToastText = 'GO!';
        lapToastUntil = performance.now() + 900;
      }
    }
  }

  function raceLoop(now) {
    if (destroyed || screen !== 'race' || !raceState) return;
    const dtMs = Math.min(Math.max(now - lastFrameTs, 1), 64);
    lastFrameTs = now;

    const localInput = readLocalInput();

    if (isOnlineGuest) {
      inputSendTimerMs += dtMs;
      if (inputSendTimerMs >= INPUT_SEND_INTERVAL_MS) {
        inputSendTimerMs = 0;
        net.sendInput(localInput);
      }
      if (currNetSnap) {
        const interp = prevNetSnap
          ? Math.min(1, (now - snapRecvTs) / SNAPSHOT_INTERVAL_MS)
          : 1;
        applySnapshotToGuestState(currNetSnap, interp);
      }
    } else {
      accumulatorMs += dtMs;
      const events = [];
      while (accumulatorMs >= FIXED_DT_MS) {
        const inputsByCarId = {};
        for (const car of raceState.cars) {
          if (car.isAI) continue;
          if (car.id === localCarId) {
            inputsByCarId[car.id] = localInput;
          } else {
            inputsByCarId[car.id] = remoteInputsBySeat.get(car.seat) || {};
          }
        }
        stepRace(raceState, inputsByCarId, activeTrack, activeGeom, FIXED_DT_MS, events);
        accumulatorMs -= FIXED_DT_MS;

        // Time Trial ghost recording
        if (
          activeMode === 'timetrial' &&
          raceState.phase === 'racing' &&
          raceState.raceTimeMs - lastGhostRecordMs >= GHOST_SAMPLE_INTERVAL_MS
        ) {
          const me = raceState.cars[0];
          if (me) {
            lastGhostRecordMs = raceState.raceTimeMs;
            ghostRecordFrames.push({
              t: Math.round(raceState.raceTimeMs),
              x: Math.round(me.x * 10) / 10,
              y: Math.round(me.y * 10) / 10,
              angle: Math.round(me.angle * 1000) / 1000
            });
          }
        }

        if (raceState.phase === 'finished') break;
      }

      if (events.length > 0) {
        handleEngineEvents(events);
      }

      if (isOnlineHost) {
        snapshotTimerMs += dtMs;
        if (snapshotTimerMs >= SNAPSHOT_INTERVAL_MS || raceState.phase === 'finished') {
          snapshotTimerMs = 0;
          net.broadcastState(buildNetSnapshot(raceState));
        }
      }
    }

    // Attach position badges & nitroMs for renderer
    for (let i = 0; i < raceState.cars.length; i++) {
      const car = raceState.cars[i];
      car.position = raceState.standings.indexOf(car.id) + 1;
      if (car.nitroActive && !car.nitroMs) car.nitroMs = 100;
    }

    const ghostFrame = activeMode === 'timetrial' && raceState.phase === 'racing'
      ? sampleGhostFrame(ghostPlaybackFrames, raceState.raceTimeMs)
      : null;

    renderer?.render(
      raceState,
      activeTrack,
      activeGeom,
      {
        focusCarId: localCarId,
        showMinimap: prefs.showMinimap,
        reducedMotion: getReducedMotion(),
        ghostFrame
      },
      dtMs
    );

    updateRaceHud(now);

    if (raceState.phase === 'finished') {
      finishRaceAndShowResults();
      return;
    }

    rafId = requestAnimationFrame(raceLoop);
  }

  function updateRaceHud(now) {
    const me = raceState.cars.find((c) => c.id === localCarId) || raceState.cars[0];
    if (!me) return;

    const posEl = root.querySelector('#dd-hud-pos');
    const lapEl = root.querySelector('#dd-hud-lap');
    const timeEl = root.querySelector('#dd-hud-time');
    const speedEl = root.querySelector('#dd-hud-speed');
    const nitroFill = root.querySelector('#dd-hud-nitro');
    const cdEl = root.querySelector('#dd-countdown');
    const toastEl = root.querySelector('#dd-lap-toast');

    const pos = Math.max(1, raceState.standings.indexOf(me.id) + 1);
    if (posEl) posEl.textContent = `${ordinalPlace(pos)} / ${raceState.cars.length}`;
    if (lapEl) lapEl.textContent = `${Math.min(me.lap, raceState.totalLaps)} / ${raceState.totalLaps}`;
    if (timeEl) timeEl.textContent = formatLapTime(raceState.raceTimeMs);
    if (speedEl) speedEl.textContent = `${Math.round(Math.abs(me.speed || 0) * 0.42)} km/h`;
    if (nitroFill) nitroFill.style.width = `${Math.max(0, Math.min(100, me.nitro || 0))}%`;

    if (cdEl) {
      let label = '';
      if (raceState.phase === 'countdown') {
        const val = Math.max(1, Math.min(3, Math.ceil(raceState.countdownMs / 1000)));
        label = String(val);
      } else if (raceState.raceTimeMs < 750) {
        label = 'GO!';
      }
      if (label !== lastCountdownLabel) {
        lastCountdownLabel = label;
        cdEl.innerHTML = label ? `<div class="dd-countdown-text">${label}</div>` : '';
      }
    }

    if (toastEl) {
      if (lapToastText && now < lapToastUntil) {
        toastEl.textContent = lapToastText;
        toastEl.hidden = false;
      } else {
        toastEl.hidden = true;
      }
    }
  }

  function updateRaceConnectionPill() {
    const pill = root.querySelector('#dd-race-conn');
    if (!pill) return;
    pill.innerHTML = `<span class="dd-dot is-${escapeHtml(netStatus)}"></span>${escapeHtml(netStatus)}`;
  }

  function finishRaceAndShowResults() {
    stopRaceLoop();
    const standings = raceState.standings.map((id, index) => {
      const car = raceState.cars.find((c) => c.id === id);
      return {
        place: index + 1,
        id: car.id,
        name: car.name,
        avatar: car.avatar,
        finishTimeMs: car.finishTimeMs,
        bestLapMs: car.bestLapMs,
        isMe: car.id === localCarId
      };
    });

    const myRow = standings.find((r) => r.isMe) || standings[0];
    const myCar = raceState.cars.find((c) => c.id === localCarId) || raceState.cars[0];
    const trackId = activeTrack.id;

    // Update persistent stats
    stats.totalRaces += 1;
    if (activeMode !== 'timetrial' && myRow.place === 1) {
      stats.wins += 1;
    }
    stats.totalDistance = Math.round((stats.totalDistance || 0) + (myCar?.distance || 0));
    stats.nitroUsed = (stats.nitroUsed || 0) + (myCar?.nitroUsedCount || 0);
    stats.trackCounts[trackId] = (stats.trackCounts[trackId] || 0) + 1;

    // Favorite track by play count
    let fav = stats.favoriteTrack;
    let maxCount = 0;
    for (const [tid, cnt] of Object.entries(stats.trackCounts)) {
      if (cnt > maxCount) {
        maxCount = cnt;
        fav = tid;
      }
    }
    stats.favoriteTrack = fav;

    if (myCar?.bestLapMs != null) {
      const prevLap = stats.bestLapByTrack[trackId];
      if (prevLap == null || myCar.bestLapMs < prevLap) {
        stats.bestLapByTrack[trackId] = Math.round(myCar.bestLapMs);
      }
    }

    let isNewBestRace = false;
    if (myCar?.finishTimeMs != null) {
      const prevRace = stats.bestRaceByTrack[trackId];
      if (prevRace == null || myCar.finishTimeMs < prevRace) {
        stats.bestRaceByTrack[trackId] = Math.round(myCar.finishTimeMs);
        isNewBestRace = true;
      }
    }
    safeStorageSet(STATS_KEY, stats);

    // Save Time Trial ghost on new personal best
    if (activeMode === 'timetrial' && isNewBestRace && ghostRecordFrames.length > 0) {
      safeStorageSet(`${GHOST_KEY_PREFIX}${trackId}${GHOST_KEY_SUFFIX}`, ghostRecordFrames);
    }

    const xpTable = [100, 70, 45, 25];
    const xpBase = activeMode === 'timetrial'
      ? (isNewBestRace ? 60 : 40)
      : (xpTable[myRow.place - 1] ?? 25);

    const resultStr = activeMode === 'timetrial'
      ? 'finish'
      : (myRow.place === 1 ? 'win' : 'loss');

    const finishSec = myCar?.finishTimeMs != null ? Number((myCar.finishTimeMs / 1000).toFixed(2)) : null;
    const durationSec = Math.round((raceState.raceTimeMs || 0) / 1000);

    ctx.recordArcadeResult?.({
      gameId: 'drift-dash',
      mode: activeMode,
      result: resultStr,
      xpBase,
      statsPatch: {
        bestScore: xpBase,
        bestTimeSec: finishSec,
        durationSec
      }
    });

    lastResultsData = {
      trackName: activeTrack.name,
      mode: activeMode,
      standings,
      xpBase,
      isNewBestRace
    };
    screen = 'results';
    renderUI();
  }

  function renderUI() {
    if (destroyed) return;
    if (screen === 'home') renderHome();
    else if (screen === 'tracks') renderTrackPicker();
    else if (screen === 'lobby') renderLobby();
    else if (screen === 'race') renderRaceStage();
    else if (screen === 'results') renderResults();
  }

  function renderTopbar(backAction) {
    const backBtn = backAction
      ? `<button class="dd-btn dd-btn-sm" data-action="${backAction}">← Back</button>`
      : (ctx.onExit ? `<button class="dd-btn dd-btn-sm" data-action="exit-hub">← Hub</button>` : '');

    return `
      <div class="dd-topbar">
        <div class="dd-brand">
          <div class="dd-logo">🏎️</div>
          <div>
            <h1 class="dd-title">Drift Dash</h1>
            <p class="dd-subtitle">${escapeHtml(playerInfo.avatar)} ${escapeHtml(playerInfo.name)}</p>
          </div>
        </div>
        <div class="dd-actions">
          <button class="dd-btn dd-btn-sm" data-action="open-tutorial" title="How to Play">?</button>
          <button class="dd-btn dd-btn-sm" data-action="open-settings" title="Controls Settings">⚙️ Controls</button>
          ${backBtn}
        </div>
      </div>
    `;
  }

  function renderHome() {
    const favName = stats.favoriteTrack ? getTrackById(stats.favoriteTrack).name : '—';
    root.innerHTML = `
      <div class="dd-shell">
        ${renderTopbar(null)}
        ${uiToast ? `<div class="dd-toast-banner">${escapeHtml(uiToast)}</div>` : ''}
        <div class="dd-mode-grid">
          <button class="dd-mode-card" data-action="mode-quick">
            <div class="dd-mode-icon">🏁</div>
            <div class="dd-mode-title">Quick Race</div>
            <div class="dd-mode-desc">Battle 3 smart AI racers across 3 high-speed circuits with nitro &amp; power-ups.</div>
          </button>
          <button class="dd-mode-card" data-action="mode-online">
            <div class="dd-mode-icon">🌐</div>
            <div class="dd-mode-title">Play With Friends</div>
            <div class="dd-mode-desc">Create or join a 2–4 player PeerJS room with a 4-letter invite code.</div>
          </button>
          <button class="dd-mode-card" data-action="mode-timetrial">
            <div class="dd-mode-icon">⏱️</div>
            <div class="dd-mode-title">Time Trial + Ghost</div>
            <div class="dd-mode-desc">Chase your own best-run ghost car and set new track records.</div>
          </button>
        </div>

        <div class="dd-card">
          <div class="dd-stats-strip">
            <div class="dd-stat-box">
              <div class="dd-stat-val">${stats.totalRaces}</div>
              <div class="dd-stat-lbl">Races</div>
            </div>
            <div class="dd-stat-box">
              <div class="dd-stat-val">${stats.wins}</div>
              <div class="dd-stat-lbl">Wins</div>
            </div>
            <div class="dd-stat-box">
              <div class="dd-stat-val">${Math.round((stats.totalDistance || 0) / 100)}m</div>
              <div class="dd-stat-lbl">Distance</div>
            </div>
            <div class="dd-stat-box">
              <div class="dd-stat-val">${escapeHtml(favName)}</div>
              <div class="dd-stat-lbl">Favorite Track</div>
            </div>
          </div>
        </div>
      </div>
      ${renderModals()}
    `;
  }

  function renderTrackPicker() {
    const modeLabel = activeMode === 'timetrial' ? 'Time Trial' : 'Quick Race';
    const cards = TRACKS.map((t) => {
      const selected = t.id === selectedTrackId ? 'is-selected' : '';
      const diffClass = `dd-badge-${t.difficulty.toLowerCase()}`;
      const bestLap = formatLapTime(stats.bestLapByTrack[t.id]);
      const bestRace = formatLapTime(stats.bestRaceByTrack[t.id]);
      const hasGhost = activeMode === 'timetrial' && Boolean(safeStorageGet(`${GHOST_KEY_PREFIX}${t.id}${GHOST_KEY_SUFFIX}`, null));
      return `
        <div class="dd-track-card ${selected}" data-action="select-track" data-track="${t.id}">
          <div class="dd-track-swatch" style="background: linear-gradient(135deg, ${t.theme.bg}, ${t.theme.accent});">
            <span class="dd-badge ${diffClass}">${t.difficulty}</span>
            <span class="dd-badge">${t.laps} Laps</span>
          </div>
          <div class="dd-track-body">
            <div class="dd-track-name">${escapeHtml(t.name)}</div>
            <div class="dd-track-meta"><span>Best Lap</span><strong>${bestLap}</strong></div>
            <div class="dd-track-meta"><span>Best Race</span><strong>${bestRace}</strong></div>
            ${hasGhost ? `<div class="dd-badge" style="align-self:flex-start;">👻 Ghost Ready</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    root.innerHTML = `
      <div class="dd-shell">
        ${renderTopbar('go-home')}
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <h2 style="margin:0;font-size:1.15rem;">Select Track — ${modeLabel}</h2>
          <button class="dd-btn dd-btn-accent" data-action="launch-offline-race">Start Race →</button>
        </div>
        <div class="dd-track-grid">${cards}</div>
      </div>
      ${renderModals()}
    `;
  }

  function renderLobby() {
    const inRoom = Boolean(lobbyState.roomCode);
    if (!inRoom) {
      root.innerHTML = `
        <div class="dd-shell">
          ${renderTopbar('go-home')}
          ${uiToast ? `<div class="dd-toast-banner">${escapeHtml(uiToast)}</div>` : ''}
          <div class="dd-lobby-grid">
            <div class="dd-card" style="display:flex;flex-direction:column;gap:12px;">
              <h2 style="margin:0;font-size:1.1rem;">Create Online Room</h2>
              <p class="dd-notice">Host a 2–4 player race. You choose the track and start when friends join.</p>
              <button class="dd-btn dd-btn-primary" data-action="create-room" ${lobbyBusy ? 'disabled' : ''}>
                ${lobbyBusy ? 'Creating...' : 'Create Room'}
              </button>
            </div>
            <div class="dd-card" style="display:flex;flex-direction:column;gap:12px;">
              <h2 style="margin:0;font-size:1.1rem;">Join With Code</h2>
              <input class="dd-input" id="dd-join-input" maxlength="4" placeholder="ABCD" value="${escapeHtml(joinCodeInput)}" />
              <button class="dd-btn dd-btn-accent" data-action="join-room" ${lobbyBusy ? 'disabled' : ''}>
                ${lobbyBusy ? 'Joining...' : 'Join Room'}
              </button>
            </div>
          </div>
          <p class="dd-notice">Note: Peer-to-peer WebRTC connects directly between players and may require a TURN relay on restrictive mobile or corporate networks.</p>
        </div>
        ${renderModals()}
      `;
      return;
    }

    const players = lobbyState.players || [];
    const me = players.find((p) => p.seat === lobbyState.mySeat);
    const slotsHtml = [0, 1, 2, 3].map((seat) => {
      const p = players.find((pl) => pl.seat === seat);
      if (!p) {
        return `
          <div class="dd-slot is-empty">
            <div class="dd-slot-player">Seat ${seat + 1} — Open Slot</div>
            <span class="dd-badge">Waiting</span>
          </div>
        `;
      }
      const role = seat === 0 ? 'Host' : (p.ready ? 'Ready' : 'Not Ready');
      return `
        <div class="dd-slot">
          <div class="dd-slot-player">
            <span>${escapeHtml(p.avatar)}</span>
            <span>${escapeHtml(p.name)} ${p.seat === lobbyState.mySeat ? '(You)' : ''}</span>
          </div>
          <span class="dd-badge">${role}</span>
        </div>
      `;
    }).join('');

    const trackOptions = TRACKS.map((t) => `
      <button class="dd-btn dd-btn-sm ${t.id === selectedTrackId ? 'dd-btn-primary' : ''}"
              data-action="lobby-track" data-track="${t.id}"
              ${lobbyState.isHost ? '' : 'disabled'}>
        ${escapeHtml(t.name)}
      </button>
    `).join('');

    const canStart = lobbyState.isHost && players.length >= 2;

    root.innerHTML = `
      <div class="dd-shell">
        ${renderTopbar('leave-room')}
        ${uiToast ? `<div class="dd-toast-banner">${escapeHtml(uiToast)}</div>` : ''}
        <div class="dd-lobby-grid">
          <div class="dd-card" style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="dd-subtitle">Room Code</span>
              <span class="dd-pill"><span class="dd-dot is-${escapeHtml(netStatus)}"></span>${escapeHtml(netStatus)}</span>
            </div>
            <div class="dd-room-code">${escapeHtml(lobbyState.roomCode)}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="dd-btn dd-btn-sm" style="flex:1;" data-action="copy-invite">📋 Copy Invite Link</button>
              <button class="dd-btn dd-btn-sm" style="flex:1;" data-action="share-invite">📤 Share</button>
            </div>
            <div>
              <div class="dd-subtitle" style="margin-bottom:6px;">Track ${lobbyState.isHost ? '(Host Selects)' : ''}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">${trackOptions}</div>
            </div>
          </div>

          <div class="dd-card" style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h2 style="margin:0;font-size:1.05rem;">Racers (${players.length}/4)</h2>
              <button class="dd-btn dd-btn-sm" data-action="leave-room">Leave</button>
            </div>
            <div class="dd-slot-list">${slotsHtml}</div>
            ${lobbyState.isHost
              ? `<button class="dd-btn dd-btn-accent" data-action="start-online-race" ${canStart ? '' : 'disabled'}>
                  ${players.length < 2 ? 'Waiting for 2+ Players...' : 'Start Race 🏁'}
                 </button>`
              : `<button class="dd-btn ${me?.ready ? 'dd-btn-primary' : 'dd-btn-accent'}" data-action="toggle-ready">
                  ${me?.ready ? '✓ Ready (Tap to Cancel)' : 'Ready Up'}
                 </button>`
            }
          </div>
        </div>
      </div>
      ${renderModals()}
    `;
  }

  function renderRaceStage() {
    const swappedClass = prefs.swapTouchControls ? 'is-swapped' : '';
    const connPill = activeMode === 'online'
      ? `<span class="dd-pill" id="dd-race-conn"><span class="dd-dot is-${escapeHtml(netStatus)}"></span>${escapeHtml(netStatus)}</span>`
      : '';

    root.innerHTML = `
      <div class="dd-stage">
        <canvas class="dd-canvas" id="dd-canvas"></canvas>

        <div class="dd-hud-top">
          <div class="dd-hud-group">
            <div class="dd-hud-card">
              <span class="dd-hud-lbl">Pos</span>
              <span class="dd-hud-val" id="dd-hud-pos">1st / 4</span>
            </div>
            <div class="dd-hud-card">
              <span class="dd-hud-lbl">Lap</span>
              <span class="dd-hud-val" id="dd-hud-lap">1 / 3</span>
            </div>
            <div class="dd-hud-card">
              <span class="dd-hud-lbl">Time</span>
              <span class="dd-hud-val" id="dd-hud-time">0:00.00</span>
            </div>
          </div>
          <div class="dd-hud-group" style="margin-right:156px;">
            ${connPill}
            <button class="dd-btn dd-btn-sm" style="background:rgba(15,23,42,0.82);" data-action="exit-race">✕ Exit</button>
          </div>
        </div>

        <div class="dd-lap-toast" id="dd-lap-toast" hidden></div>
        <div class="dd-countdown" id="dd-countdown"></div>

        <div class="dd-hud-bottom">
          <div class="dd-hud-val" id="dd-hud-speed" style="min-width:74px;text-align:center;">0 km/h</div>
          <div class="dd-nitro-wrap">
            <span class="dd-hud-lbl">Nitro</span>
            <div class="dd-nitro-bar"><div class="dd-nitro-fill" id="dd-hud-nitro"></div></div>
          </div>
        </div>

        <div class="dd-touch-layer ${swappedClass}">
          <div class="dd-touch-cluster">
            <button class="dd-touch-btn" data-touch="left" aria-label="Steer Left">◀</button>
            <button class="dd-touch-btn" data-touch="right" aria-label="Steer Right">▶</button>
          </div>
          <div class="dd-touch-cluster">
            <button class="dd-touch-btn dd-touch-btn-brake" data-touch="brake" aria-label="Brake or Drift">DRIFT</button>
            <button class="dd-touch-btn dd-touch-btn-nitro" data-touch="nitro" aria-label="Nitro">NITRO</button>
            <button class="dd-touch-btn dd-touch-btn-gas" data-touch="gas" aria-label="Gas">GAS</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderResults() {
    const res = lastResultsData;
    if (!res) {
      screen = 'home';
      renderHome();
      return;
    }

    const rows = res.standings.map((r) => `
      <div class="dd-standing-row ${r.isMe ? 'is-me' : ''}">
        <strong>${ordinalPlace(r.place)}</strong>
        <span>${escapeHtml(r.avatar)} ${escapeHtml(r.name)}</span>
        <span style="font-variant-numeric:tabular-nums;">${r.finishTimeMs != null ? formatLapTime(r.finishTimeMs) : 'DNF'}</span>
        <span class="dd-subtitle">Best ${formatLapTime(r.bestLapMs)}</span>
      </div>
    `).join('');

    root.innerHTML = `
      <div class="dd-shell">
        ${renderTopbar(null)}
        <div class="dd-card" style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <h2 style="margin:0;font-size:1.25rem;">Race Complete — ${escapeHtml(res.trackName)}</h2>
              ${res.isNewBestRace ? `<span class="dd-badge" style="margin-top:6px;">🏆 New Personal Best!</span>` : ''}
            </div>
            <span class="dd-badge" style="font-size:0.9rem;padding:6px 12px;">+${res.xpBase} XP</span>
          </div>

          <div class="dd-standings">${rows}</div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="dd-btn dd-btn-primary" data-action="rematch">
              ${res.mode === 'online' ? 'Rematch (Lobby)' : 'Race Again'}
            </button>
            ${res.mode !== 'online' ? `<button class="dd-btn" data-action="change-track">Change Track</button>` : ''}
            <button class="dd-btn" data-action="return-arcade">Return to Arcade</button>
          </div>
        </div>
      </div>
      ${renderModals()}
    `;
  }

  function renderModals() {
    if (showTutorial) {
      return `
        <div class="dd-modal-backdrop">
          <div class="dd-modal">
            <h2 style="margin:0;font-size:1.15rem;">How to Play Drift Dash</h2>
            <p class="dd-notice" style="color:var(--dd-ink);">
              <strong>Desktop:</strong> <code>W/A/S/D</code> or <code>Arrow Keys</code> to drive, <code>Shift</code> to drift around corners, and <code>Space</code> to fire Nitro.
            </p>
            <p class="dd-notice" style="color:var(--dd-ink);">
              <strong>Mobile:</strong> Use the on-screen ◀ ▶ steering pads and GAS / DRIFT / NITRO buttons. Swap sides anytime in ⚙️ Controls.
            </p>
            <p class="dd-notice">
              Hit glowing boost pads, collect Nitro / Speed / Shield orbs, and charge Nitro by drifting!
            </p>
            <button class="dd-btn dd-btn-primary" data-action="dismiss-tutorial">Got it, let's race!</button>
          </div>
        </div>
      `;
    }
    if (showSettings) {
      return `
        <div class="dd-modal-backdrop">
          <div class="dd-modal">
            <h2 style="margin:0;font-size:1.15rem;">Controls &amp; HUD Settings</h2>
            <label style="display:flex;justify-content:space-between;align-items:center;gap:10px;cursor:pointer;">
              <span>Swap Left / Right Touch Controls</span>
              <input type="checkbox" data-action="toggle-swap-touch" ${prefs.swapTouchControls ? 'checked' : ''} />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center;gap:10px;cursor:pointer;">
              <span>Show Corner Minimap</span>
              <input type="checkbox" data-action="toggle-minimap" ${prefs.showMinimap ? 'checked' : ''} />
            </label>
            <button class="dd-btn dd-btn-primary" data-action="close-settings">Done</button>
          </div>
        </div>
      `;
    }
    return '';
  }

  function getInviteUrl() {
    if (!lobbyState.roomCode || typeof location === 'undefined') return '';
    return `${location.origin}${location.pathname}?drift=${lobbyState.roomCode}`;
  }

  async function handleAction(action, target) {
    uiToast = '';
    switch (action) {
      case 'exit-hub':
      case 'return-arcade':
        if (ctx.onExit) ctx.onExit();
        else {
          screen = 'home';
          renderUI();
        }
        break;
      case 'go-home':
        screen = 'home';
        renderUI();
        break;
      case 'open-tutorial':
        showTutorial = true;
        renderUI();
        break;
      case 'dismiss-tutorial':
        showTutorial = false;
        safeStorageSet(TUTORIAL_KEY, true);
        renderUI();
        break;
      case 'open-settings':
        showSettings = true;
        renderUI();
        break;
      case 'close-settings':
        showSettings = false;
        renderUI();
        break;
      case 'mode-quick':
        activeMode = 'quick';
        screen = 'tracks';
        renderUI();
        break;
      case 'mode-timetrial':
        activeMode = 'timetrial';
        screen = 'tracks';
        renderUI();
        break;
      case 'mode-online':
        activeMode = 'online';
        screen = 'lobby';
        renderUI();
        break;
      case 'select-track': {
        const tid = target.getAttribute('data-track');
        if (tid) {
          selectedTrackId = tid;
          renderUI();
        }
        break;
      }
      case 'launch-offline-race':
        startOfflineRace(activeMode, selectedTrackId);
        break;
      case 'create-room':
        lobbyBusy = true;
        renderUI();
        try {
          await net.hostRoom(playerInfo, { trackId: selectedTrackId });
        } catch {
          /* handled in onError */
        } finally {
          lobbyBusy = false;
          if (!destroyed) renderUI();
        }
        break;
      case 'join-room': {
        const inputEl = root.querySelector('#dd-join-input');
        const code = (inputEl?.value || joinCodeInput || '').trim().toUpperCase();
        joinCodeInput = code;
        lobbyBusy = true;
        renderUI();
        try {
          await net.joinRoom(code, playerInfo);
        } catch {
          /* handled in onError */
        } finally {
          lobbyBusy = false;
          if (!destroyed) renderUI();
        }
        break;
      }
      case 'lobby-track': {
        const tid = target.getAttribute('data-track');
        if (tid && lobbyState.isHost) {
          selectedTrackId = tid;
          net.setTrack(tid);
        }
        break;
      }
      case 'toggle-ready': {
        const me = (lobbyState.players || []).find((p) => p.seat === lobbyState.mySeat);
        net.setReady(!me?.ready);
        break;
      }
      case 'start-online-race':
        net.startRace();
        break;
      case 'leave-room':
        net.leaveRoom('left');
        screen = 'home';
        renderUI();
        break;
      case 'copy-invite': {
        const url = getInviteUrl();
        try {
          await navigator.clipboard?.writeText(url);
          uiToast = 'Invite link copied!';
        } catch {
          uiToast = `Share code: ${lobbyState.roomCode}`;
        }
        renderUI();
        break;
      }
      case 'share-invite': {
        const url = getInviteUrl();
        if (navigator.share) {
          try {
            await navigator.share({
              title: 'Join my Drift Dash race!',
              text: `Join room ${lobbyState.roomCode} in Drift Dash`,
              url
            });
          } catch {
            /* user cancelled share */
          }
        } else {
          await handleAction('copy-invite', target);
        }
        break;
      }
      case 'exit-race':
        stopRaceLoop();
        if (activeMode === 'online') {
          net.leaveRoom('left');
        }
        screen = 'home';
        renderUI();
        break;
      case 'rematch':
        if (activeMode === 'online') {
          net.requestRematch();
          screen = 'lobby';
          renderUI();
        } else {
          startOfflineRace(activeMode, selectedTrackId);
        }
        break;
      case 'change-track':
        screen = 'tracks';
        renderUI();
        break;
      default:
        break;
    }
  }

  function onRootClick(e) {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.getAttribute('data-action');
    if (action === 'toggle-swap-touch' || action === 'toggle-minimap') return;
    handleAction(action, target);
  }

  function onRootChange(e) {
    const target = e.target;
    const action = target.getAttribute?.('data-action');
    if (action === 'toggle-swap-touch') {
      prefs.swapTouchControls = Boolean(target.checked);
      safeStorageSet(PREFS_KEY, prefs);
    } else if (action === 'toggle-minimap') {
      prefs.showMinimap = Boolean(target.checked);
      safeStorageSet(PREFS_KEY, prefs);
    }
  }

  function onRootInput(e) {
    if (e.target.id === 'dd-join-input') {
      joinCodeInput = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      e.target.value = joinCodeInput;
    }
  }

  function updateTouchVisual(btn, active) {
    if (btn) btn.classList.toggle('is-active', active);
  }

  function onPointerDown(e) {
    const btn = e.target.closest('[data-touch]');
    if (!btn) return;
    e.preventDefault();
    const key = btn.getAttribute('data-touch');
    if (touchState[key]) {
      touchState[key].add(e.pointerId);
      updateTouchVisual(btn, true);
    }
  }

  function onPointerRelease(e) {
    for (const [key, set] of Object.entries(touchState)) {
      if (set.delete(e.pointerId)) {
        const btn = root.querySelector(`[data-touch="${key}"]`);
        updateTouchVisual(btn, set.size > 0);
      }
    }
  }

  function onKeyDown(e) {
    if (screen !== 'race') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    keysDown.add(e.code);
  }

  function onKeyUp(e) {
    keysDown.delete(e.code);
  }

  function onVisibilityChange() {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (activeMode === 'online') {
        net.ensureConnected();
      }
    }
  }

  function onNetworkResume() {
    if (activeMode === 'online') {
      net.ensureConnected();
    }
  }

  root.addEventListener('click', onRootClick);
  root.addEventListener('change', onRootChange);
  root.addEventListener('input', onRootInput);
  root.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerRelease);
  window.addEventListener('pointercancel', onPointerRelease);
  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onNetworkResume);
  window.addEventListener('pageshow', onNetworkResume);

  // Auto-join if ctx.joinCode is provided
  if (joinCodeInput.length === 4) {
    activeMode = 'online';
    screen = 'lobby';
    lobbyBusy = true;
    renderUI();
    net.joinRoom(joinCodeInput, playerInfo).catch(() => {}).finally(() => {
      lobbyBusy = false;
      if (!destroyed) renderUI();
    });
  } else {
    renderUI();
  }

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopRaceLoop();
      net.destroy();

      root.removeEventListener('click', onRootClick);
      root.removeEventListener('change', onRootChange);
      root.removeEventListener('input', onRootInput);
      root.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerRelease);
      window.removeEventListener('pointercancel', onPointerRelease);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onNetworkResume);
      window.removeEventListener('pageshow', onNetworkResume);

      if (createdStyleEl && createdStyleEl.parentNode) {
        createdStyleEl.parentNode.removeChild(createdStyleEl);
        createdStyleEl = null;
      }
      container.innerHTML = '';
    }
  };
}
