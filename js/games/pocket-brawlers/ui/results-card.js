/**
 * @fileoverview Post-match shareable result card generator, share/download helpers,
 * and optional WebM highlight clip recorder for Pocket Brawlers.
 */

const CARD_WIDTH = 800;
const CARD_HEIGHT = 450;

const FINISH_STYLES = {
  KO: { bg: 'rgba(239, 68, 68, 0.2)', border: '#ef4444', text: '#fca5a5' },
  'ULTIMATE KO': { bg: 'rgba(245, 158, 11, 0.24)', border: '#f59e0b', text: '#fde047' },
  PERFECT: { bg: 'rgba(56, 189, 248, 0.22)', border: '#38bdf8', text: '#bae6fd' },
  'TIME OVER': { bg: 'rgba(168, 85, 247, 0.22)', border: '#a855f7', text: '#e9d5ff' },
};

/**
 * Normalizes a fighter descriptor into display-safe fields.
 * @param {object} [fighter]
 * @param {string} fallbackName
 * @param {string} fallbackPrimary
 * @param {string} fallbackAccent
 * @returns {{ name: string, title: string, primary: string, secondary: string, accent: string, glow: string }}
 */
function normalizeFighter(fighter, fallbackName, fallbackPrimary, fallbackAccent) {
  const colors = fighter?.colors || {};
  return {
    name: String(fighter?.name || fallbackName).toUpperCase(),
    title: String(fighter?.title || fighter?.archetype || ''),
    primary: colors.primary || fighter?.color || fallbackPrimary,
    secondary: colors.secondary || '#1e1b4b',
    accent: colors.accent || fighter?.accent || fallbackAccent,
    glow: colors.glow || colors.primary || fighter?.color || fallbackPrimary,
  };
}

/**
 * Draws a rounded rectangle path on a 2D canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws a crisp winner crown icon centered at (cx, cy).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {string} fill
 */
function drawCrown(ctx, cx, cy, fill) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(-12, 6);
  ctx.lineTo(-14, -6);
  ctx.lineTo(-6, 0);
  ctx.lineTo(0, -10);
  ctx.lineTo(6, 0);
  ctx.lineTo(14, -6);
  ctx.lineTo(12, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-12, 8, 24, 3);
  ctx.restore();
}

/**
 * Draws a fighter panel card on the result graphic.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} opts
 */
function drawFighterPanel(ctx, { x, y, w, h, seatLabel, fighter, isWinner, alignRight }) {
  ctx.save();

  // Outer winner glow
  if (isWinner) {
    ctx.shadowColor = fighter.glow;
    ctx.shadowBlur = 24;
  }

  // Panel background
  roundRectPath(ctx, x, y, w, h, 16);
  const panelGrad = ctx.createLinearGradient(x, y, x, y + h);
  panelGrad.addColorStop(0, 'rgba(30, 41, 59, 0.92)');
  panelGrad.addColorStop(1, 'rgba(15, 23, 42, 0.96)');
  ctx.fillStyle = panelGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.lineWidth = isWinner ? 2.5 : 1.5;
  ctx.strokeStyle = isWinner ? '#fbbf24' : 'rgba(148, 163, 184, 0.25)';
  ctx.stroke();

  // Left/right color accent bar inside panel
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.clip();

  const barW = 8;
  ctx.fillStyle = fighter.primary;
  ctx.fillRect(alignRight ? x + w - barW : x, y, barW, h);

  // Subtle corner radial tint
  const tintX = alignRight ? x + w - 40 : x + 40;
  const tintGrad = ctx.createRadialGradient(tintX, y + 60, 10, tintX, y + 60, 160);
  tintGrad.addColorStop(0, `${fighter.primary}33`);
  tintGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = tintGrad;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Winner banner pill at top of panel
  if (isWinner) {
    const pillW = 132;
    const pillH = 28;
    const pillX = x + (w - pillW) / 2;
    const pillY = y - 14;

    roundRectPath(ctx, pillX, pillY, pillW, pillH, 14);
    const goldGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
    goldGrad.addColorStop(0, '#f59e0b');
    goldGrad.addColorStop(1, '#fde047');
    ctx.fillStyle = goldGrad;
    ctx.fill();

    drawCrown(ctx, pillX + 22, pillY + 14, '#1e1b4b');

    ctx.fillStyle = '#1e1b4b';
    ctx.font = '800 13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('WINNER', pillX + 42, pillY + 15);
  }

  // Emblem circle with fighter initial
  const emblemR = 34;
  const emblemX = alignRight ? x + w - 26 - emblemR : x + 26 + emblemR;
  const emblemY = y + h / 2 - 4;

  ctx.beginPath();
  ctx.arc(emblemX, emblemY, emblemR, 0, Math.PI * 2);
  ctx.fillStyle = fighter.secondary;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = fighter.primary;
  ctx.stroke();

  ctx.fillStyle = fighter.accent;
  ctx.font = '900 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fighter.name.slice(0, 1), emblemX, emblemY + 2);

  // Text block
  const textX = alignRight ? x + w - 26 - emblemR * 2 - 18 : x + 26 + emblemR * 2 + 18;
  ctx.textAlign = alignRight ? 'right' : 'left';

  // Seat label
  ctx.fillStyle = fighter.primary;
  ctx.font = '800 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(seatLabel, textX, y + 32);

  // Fighter name
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 28px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(fighter.name, textX, y + 52, w - 125);

  // Fighter title / archetype
  if (fighter.title) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText(fighter.title, textX, y + 90, w - 125);
  }

  // Status tag
  ctx.fillStyle = isWinner ? '#fde047' : '#64748b';
  ctx.font = '700 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(isWinner ? 'VICTORY' : 'CHALLENGER', textX, y + 116);

  ctx.restore();
}

/**
 * Generates an 800x450 Canvas graphic summarizing a completed Pocket Brawlers match.
 *
 * @param {object} params
 * @param {object} [params.p1Fighter] - Player 1 fighter config or descriptor.
 * @param {object} [params.p2Fighter] - Player 2 fighter config or descriptor.
 * @param {number|string} [params.winnerSeat] - Winning seat (`1`, `2`, `'p1'`, `'p2'`), or falsy for draw.
 * @param {number} [params.p1Rounds=0] - Rounds won by Player 1.
 * @param {number} [params.p2Rounds=0] - Rounds won by Player 2.
 * @param {number} [params.bestCombo=0] - Highest combo hit count achieved in the match.
 * @param {string} [params.finishType='KO'] - Finish type (`KO`, `ULTIMATE KO`, `PERFECT`, `TIME OVER`).
 * @param {string} [params.modeLabel='VERSUS MATCH'] - Mode label badge (e.g. `VS CPU`, `ONLINE VS`).
 * @returns {HTMLCanvasElement}
 */
export function generateResultCardCanvas({
  p1Fighter,
  p2Fighter,
  winnerSeat,
  p1Rounds = 0,
  p2Rounds = 0,
  bestCombo = 0,
  finishType = 'KO',
  modeLabel = 'VERSUS MATCH',
} = {}) {
  if (typeof document === 'undefined') {
    throw new Error('generateResultCardCanvas requires a browser DOM environment.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context.');
  }

  const p1 = normalizeFighter(p1Fighter, 'PLAYER 1', '#00d2ff', '#fde047');
  const p2 = normalizeFighter(p2Fighter, 'PLAYER 2', '#f43f5e', '#fde047');

  const p1Won = winnerSeat === 1 || winnerSeat === '1' || winnerSeat === 'p1';
  const p2Won = winnerSeat === 2 || winnerSeat === '2' || winnerSeat === 'p2';

  const normalizedFinish = String(finishType || 'KO').toUpperCase();
  const finishStyle = FINISH_STYLES[normalizedFinish] || FINISH_STYLES.KO;
  const comboCount = Math.max(0, Math.floor(Number(bestCombo) || 0));
  const rounds1 = Math.max(0, Math.floor(Number(p1Rounds) || 0));
  const rounds2 = Math.max(0, Math.floor(Number(p2Rounds) || 0));

  // 1. Background base gradient
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  bgGrad.addColorStop(0, '#070b18');
  bgGrad.addColorStop(0.5, '#0f172a');
  bgGrad.addColorStop(1, '#090d1a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Dual fighter ambient glows
  const leftGlow = ctx.createRadialGradient(140, 220, 20, 140, 220, 320);
  leftGlow.addColorStop(0, `${p1.primary}2b`);
  leftGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftGlow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const rightGlow = ctx.createRadialGradient(CARD_WIDTH - 140, 220, 20, CARD_WIDTH - 140, 220, 320);
  rightGlow.addColorStop(0, `${p2.primary}2b`);
  rightGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightGlow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle diagonal speed lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  for (let i = -CARD_HEIGHT; i < CARD_WIDTH + CARD_HEIGHT; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - 160, CARD_HEIGHT);
    ctx.stroke();
  }
  ctx.restore();

  // Outer frame border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2);

  // 2. Top Header: Pocket Brawlers branding + Mode badge
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'italic 900 26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('POCKET BRAWLERS', 34, 42);

  // Accent underline under branding
  const brandGrad = ctx.createLinearGradient(34, 58, 250, 58);
  brandGrad.addColorStop(0, '#38bdf8');
  brandGrad.addColorStop(0.5, '#fbbf24');
  brandGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = brandGrad;
  ctx.fillRect(34, 58, 220, 3);

  // Mode badge
  const modeText = String(modeLabel || 'VERSUS MATCH').toUpperCase();
  ctx.font = '800 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const modeW = Math.max(110, ctx.measureText(modeText).width + 28);
  const modeX = CARD_WIDTH - 34 - modeW;
  roundRectPath(ctx, modeX, 27, modeW, 28, 14);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(modeText, modeX + modeW / 2, 42);

  // 3. Fighter Panels + Center Score
  const panelW = 285;
  const panelH = 156;
  const panelY = 104;

  drawFighterPanel(ctx, {
    x: 34,
    y: panelY,
    w: panelW,
    h: panelH,
    seatLabel: 'PLAYER 1',
    fighter: p1,
    isWinner: p1Won,
    alignRight: false,
  });

  drawFighterPanel(ctx, {
    x: CARD_WIDTH - 34 - panelW,
    y: panelY,
    w: panelW,
    h: panelH,
    seatLabel: 'PLAYER 2',
    fighter: p2,
    isWinner: p2Won,
    alignRight: true,
  });

  // Center VS & Round Score
  const centerX = CARD_WIDTH / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('FINAL SCORE', centerX, panelY + 34);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(`${rounds1} - ${rounds2}`, centerX, panelY + 78);

  if (!p1Won && !p2Won) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '800 13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText('DRAW MATCH', centerX, panelY + 120);
  } else {
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText('ROUNDS WON', centerX, panelY + 120);
  }

  // 4. Stats Row: Finish Type & Best Combo
  const statsY = 292;
  const statH = 66;
  const statGap = 20;
  const statW = (CARD_WIDTH - 68 - statGap) / 2;

  // Finish Type Pill
  roundRectPath(ctx, 34, statsY, statW, statH, 12);
  ctx.fillStyle = finishStyle.bg;
  ctx.fill();
  ctx.strokeStyle = finishStyle.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('FINISH TYPE', 34 + statW / 2, statsY + 21);

  ctx.fillStyle = finishStyle.text;
  ctx.font = '900 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(normalizedFinish, 34 + statW / 2, statsY + 45);

  // Best Combo Pill
  const comboX = 34 + statW + statGap;
  roundRectPath(ctx, comboX, statsY, statW, statH, 12);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('BEST COMBO', comboX + statW / 2, statsY + 21);

  ctx.fillStyle = comboCount >= 5 ? '#38bdf8' : '#f8fafc';
  ctx.font = '900 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const comboLabel = `${comboCount} ${comboCount === 1 ? 'HIT' : 'HITS'}`;
  ctx.fillText(comboLabel, comboX + statW / 2, statsY + 45);

  // 5. Footer: Buildrivo Arcade
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(0, CARD_HEIGHT - 52, CARD_WIDTH, 52);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, CARD_HEIGHT - 52);
  ctx.lineTo(CARD_WIDTH, CARD_HEIGHT - 52);
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Buildrivo Arcade', 34, CARD_HEIGHT - 26);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('POCKET BRAWLERS • MATCH RESULT', CARD_WIDTH - 34, CARD_HEIGHT - 26);

  return canvas;
}

/**
 * Converts a canvas to a PNG Blob.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Blob|null>}
 */
function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob || null), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/**
 * Triggers a browser PNG download for the provided result card canvas.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {string} [filename='pocket-brawlers-result.png']
 * @returns {boolean} True if download was initiated.
 */
export function downloadResultCard(canvas, filename = 'pocket-brawlers-result.png') {
  if (!canvas || typeof document === 'undefined') {
    return false;
  }

  const triggerLink = (href, revokeAfter = false) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (revokeAfter && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
  };

  if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        triggerLink(url, true);
      } else if (typeof canvas.toDataURL === 'function') {
        triggerLink(canvas.toDataURL('image/png'));
      }
    }, 'image/png');
    return true;
  }

  if (typeof canvas.toDataURL === 'function') {
    triggerLink(canvas.toDataURL('image/png'));
    return true;
  }

  return false;
}

/**
 * Shares a result card via Web Share API (`navigator.share` with PNG file),
 * falling back to `shareTextFn`, clipboard copy, or PNG download.
 *
 * @param {object} params
 * @param {HTMLCanvasElement} params.canvas
 * @param {string} [params.text='']
 * @param {(text: string) => (void|Promise<void>)} [params.shareTextFn]
 * @returns {Promise<{ shared: boolean, method: string, cancelled?: boolean }>}
 */
export async function shareResultCard({ canvas, text = '', shareTextFn } = {}) {
  const blob = await canvasToPngBlob(canvas);

  if (
    blob &&
    typeof File !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], 'pocket-brawlers-result.png', { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

      if (canShareFiles) {
        await navigator.share({
          title: 'Pocket Brawlers',
          text,
          files: [file],
        });
        return { shared: true, method: 'native' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { shared: false, cancelled: true, method: 'native' };
      }
      // Fall through to text / clipboard / download fallbacks
    }
  }

  if (typeof shareTextFn === 'function') {
    try {
      await shareTextFn(text);
      return { shared: true, method: 'shareText' };
    } catch {
      // Fall through to clipboard / download
    }
  }

  if (text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return { shared: true, method: 'clipboard' };
    } catch {
      // Fall through to PNG download
    }
  }

  if (downloadResultCard(canvas)) {
    return { shared: true, method: 'download' };
  }

  return { shared: false, method: 'none' };
}

/**
 * Picks the best supported WebM MIME type for MediaRecorder.
 * @returns {string}
 */
function pickWebmMimeType() {
  if (typeof MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  if (typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'video/webm';
  }
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

/**
 * Creates a canvas highlight clip recorder using `canvas.captureStream(30)` and `MediaRecorder`.
 * Gracefully returns `{ supported: false, ... }` when unsupported by the environment.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} [options]
 * @param {number} [options.maxDurationMs=8000] - Maximum recording duration in milliseconds.
 * @returns {{
 *   supported: boolean,
 *   start: () => boolean,
 *   stop: () => Promise<Blob|null>,
 *   destroy: () => void
 * }}
 */
export function createHighlightRecorder(canvas, { maxDurationMs = 8000 } = {}) {
  const mimeType = pickWebmMimeType();
  const isSupported = Boolean(
    canvas &&
      typeof canvas.captureStream === 'function' &&
      typeof MediaRecorder !== 'undefined' &&
      mimeType
  );

  if (!isSupported) {
    return {
      supported: false,
      start() {
        return false;
      },
      stop() {
        return Promise.resolve(null);
      },
      destroy() {},
    };
  }

  let stream = null;
  let recorder = null;
  let chunks = [];
  let maxTimer = null;
  let stopPromise = null;
  let lastBlob = null;
  let destroyed = false;

  const clearTimer = () => {
    if (maxTimer !== null) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
  };

  const stopStreamTracks = () => {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      stream = null;
    }
  };

  const stop = () => {
    if (stopPromise) {
      return stopPromise;
    }
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(lastBlob);
    }

    clearTimer();
    stopPromise = new Promise((resolve) => {
      const activeRecorder = recorder;
      activeRecorder.onstop = () => {
        const blob = chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null;
        lastBlob = blob;
        chunks = [];
        recorder = null;
        stopStreamTracks();
        stopPromise = null;
        resolve(blob);
      };
      try {
        activeRecorder.stop();
      } catch {
        chunks = [];
        recorder = null;
        stopStreamTracks();
        stopPromise = null;
        resolve(null);
      }
    });

    return stopPromise;
  };

  const start = () => {
    if (destroyed || (recorder && recorder.state !== 'inactive')) {
      return false;
    }

    try {
      chunks = [];
      lastBlob = null;
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = () => {
        clearTimer();
        stopStreamTracks();
      };

      recorder.start(250);

      if (maxDurationMs > 0) {
        maxTimer = setTimeout(() => {
          stop();
        }, maxDurationMs);
      }

      return true;
    } catch {
      clearTimer();
      stopStreamTracks();
      recorder = null;
      chunks = [];
      return false;
    }
  };

  const destroy = () => {
    destroyed = true;
    clearTimer();
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.onstop = null;
        recorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    recorder = null;
    chunks = [];
    lastBlob = null;
    stopPromise = null;
    stopStreamTracks();
  };

  return {
    supported: true,
    start,
    stop,
    destroy,
  };
}
