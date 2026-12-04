/**
 * Drift Dash 2D Canvas Renderer.
 * Zero-dependency ES module compatible with browser and Node syntax checks.
 */

const MAX_SKIDS = 280;
const MAX_PARTICLES = 180;

const POWERUP_COLORS = {
  nitro: { core: '#ff7b00', glow: 'rgba(255, 123, 0, 0.55)', label: 'N' },
  speed: { core: '#00e5ff', glow: 'rgba(0, 229, 255, 0.55)', label: 'S' },
  shield: { core: '#4ade80', glow: 'rgba(74, 222, 128, 0.55)', label: 'A' }
};

/**
 * Sample a smooth closed Catmull-Rom spline from waypoints.
 * @param {{ x: number, y: number }[]} waypoints
 * @param {number} subdivisions
 * @returns {{ x: number, y: number }[]}
 */
function sampleClosedSpline(waypoints, subdivisions = 10) {
  const n = waypoints.length;
  if (n < 3) return waypoints.slice();
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = waypoints[(i - 1 + n) % n];
    const p1 = waypoints[i];
    const p2 = waypoints[(i + 1) % n];
    const p3 = waypoints[(i + 2) % n];
    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (
        (2 * p1.x) +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
      );
      const y = 0.5 * (
        (2 * p1.y) +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
      );
      pts.push({ x, y });
    }
  }
  return pts;
}

/**
 * Trace a closed path from an array of 2D points.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number }[]} pts
 */
function traceClosedPath(ctx, pts) {
  if (!pts || pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/**
 * Draw a rounded rectangle path.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Create a Drift Dash canvas renderer instance.
 * @param {HTMLCanvasElement} canvas
 * @param {Object} [options]
 * @param {number} [options.width]
 * @param {number} [options.height]
 * @returns {{ render: Function, resetEffects: Function, destroy: Function }}
 */
export function createRenderer(canvas, options = {}) {
  const ctx = canvas ? canvas.getContext('2d') : null;

  // Ring buffer for persistent tire skid marks
  const skids = new Array(MAX_SKIDS);
  let skidHead = 0;
  let skidCount = 0;

  // Fixed-cap particle pool
  const particles = [];

  // Per-car previous state for skid continuity & lap celebration bursts
  const prevRearWheels = new Map();
  const prevCarLaps = new Map();

  // Cached smooth loop points per track ID
  const loopCache = new Map();

  // Camera state
  const camera = {
    x: 0,
    y: 0,
    zoom: 0.95,
    initialized: false
  };

  let elapsedMs = 0;
  let destroyed = false;

  /**
   * Push a skid mark segment into the ring buffer.
   */
  function addSkid(x1, y1, x2, y2, alpha = 0.42) {
    skids[skidHead] = { x1, y1, x2, y2, alpha };
    skidHead = (skidHead + 1) % MAX_SKIDS;
    if (skidCount < MAX_SKIDS) skidCount++;
  }

  /**
   * Spawn a particle if pool is below cap.
   */
  function spawnParticle(p) {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    particles.push(p);
  }

  /**
   * Resolve smooth closed-loop points from geom or track waypoints.
   */
  function getLoopPoints(track, geom) {
    if (geom) {
      if (Array.isArray(geom.samples) && geom.samples.length > 2) return geom.samples;
      if (Array.isArray(geom.polyline) && geom.polyline.length > 2) return geom.polyline;
      if (Array.isArray(geom.points) && geom.points.length > 2) return geom.points;
    }
    if (!track || !Array.isArray(track.waypoints)) return [];
    let cached = loopCache.get(track.id);
    if (!cached) {
      cached = sampleClosedSpline(track.waypoints, 10);
      loopCache.set(track.id, cached);
    }
    return cached;
  }

  /**
   * Sync canvas backing resolution to CSS size and capped DPR (max 2).
   */
  function syncCanvasSize() {
    if (!canvas) return { width: 800, height: 600, dpr: 1 };
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const cssW = canvas.clientWidth || options.width || canvas.width || 800;
    const cssH = canvas.clientHeight || options.height || canvas.height || 600;
    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return { width: cssW, height: cssH, dpr };
  }

  /**
   * Draw track background and world bounds.
   */
  function drawBackground(track, cssW, cssH) {
    const theme = track.theme;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, cssW, cssH);
  }

  /**
   * Draw world grass surface and subtle grid inside world bounds.
   */
  function drawWorldSurface(track) {
    const { worldWidth, worldHeight, theme } = track;
    ctx.fillStyle = theme.grass;
    ctx.fillRect(0, 0, worldWidth, worldHeight);

    // Subtle tonal grid for speed perception
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 2;
    const step = 160;
    ctx.beginPath();
    for (let x = step; x < worldWidth; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldHeight);
    }
    for (let y = step; y < worldHeight; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(worldWidth, y);
    }
    ctx.stroke();

    // World boundary frame
    ctx.strokeStyle = theme.roadEdge;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, worldWidth - 8, worldHeight - 8);
    ctx.globalAlpha = 1;
  }

  /**
   * Draw a single environment decoration.
   */
  function drawDecoration(dec) {
    const { x, y, kind, size, color } = dec;
    ctx.save();
    ctx.translate(x, y);

    // Soft ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(4, 6, size * 0.65, size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    if (kind === 'palm') {
      // Fronds radiating from center
      ctx.fillStyle = color;
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3 + 0.2);
        ctx.beginPath();
        ctx.ellipse(size * 0.42, 0, size * 0.48, size * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#8d5524';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'umbrella') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, size * 0.65, i * Math.PI * 0.5, i * Math.PI * 0.5 + 0.45);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.12, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'tree' || kind === 'fern') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.beginPath();
      ctx.arc(-size * 0.15, -size * 0.15, size * 0.34, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'pillar' || kind === 'rock') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (kind === 'pylon' || kind === 'holoCube' || kind === 'neonSign') {
      ctx.strokeStyle = color;
      ctx.fillStyle = 'rgba(10, 14, 30, 0.85)';
      ctx.lineWidth = 3;
      const half = size * 0.46;
      if (kind === 'pylon') {
        ctx.beginPath();
        ctx.arc(0, 0, half, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(-half, -half, half * 2, half * 2);
        ctx.strokeRect(-half, -half, half * 2, half * 2);
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = color || '#64748b';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Draw road curbs, asphalt, centerline, start/finish line, and checkpoint markers.
   */
  function drawRoad(track, geom, loopPts) {
    if (loopPts.length < 3) return;
    const { roadWidth, theme } = track;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1. Alternating outer curbs (curbB base + dashed curbA overlay)
    traceClosedPath(ctx, loopPts);
    ctx.strokeStyle = theme.curbB;
    ctx.lineWidth = roadWidth + 20;
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([28, 28]);
    ctx.strokeStyle = theme.curbA;
    ctx.lineWidth = roadWidth + 20;
    ctx.stroke();
    ctx.restore();

    // 2. Crisp road edge border
    ctx.strokeStyle = theme.roadEdge;
    ctx.lineWidth = roadWidth + 6;
    ctx.stroke();

    // 3. Main road surface
    ctx.strokeStyle = theme.road;
    ctx.lineWidth = roadWidth;
    ctx.stroke();

    // 4. Center dashed line
    ctx.save();
    ctx.setLineDash([26, 26]);
    ctx.strokeStyle = theme.centerLine;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    // 5. Subtle checkpoint markers
    const checkpoints = geom?.checkpoints;
    if (Array.isArray(checkpoints) && checkpoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 4;
      for (let i = 1; i < checkpoints.length; i++) {
        const cp = checkpoints[i];
        const angle = cp.angle ?? 0;
        ctx.save();
        ctx.translate(cp.x, cp.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, -roadWidth * 0.44);
        ctx.lineTo(0, roadWidth * 0.44);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 6. Start/Finish checkered line at checkpoint 0
    const startPt = checkpoints?.[0] || loopPts[0];
    const nextPt = loopPts[1] || track.waypoints[1];
    const startAngle = startPt.angle ?? Math.atan2(nextPt.y - startPt.y, nextPt.x - startPt.x);

    ctx.save();
    ctx.translate(startPt.x, startPt.y);
    ctx.rotate(startAngle);
    const cols = 2;
    const rows = Math.max(6, Math.floor(roadWidth / 18));
    const cellW = 10;
    const cellH = roadWidth / rows;
    const startY = -roadWidth * 0.5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111827';
        ctx.fillRect(-cellW + c * cellW, startY + r * cellH, cellW, cellH);
      }
    }
    ctx.restore();
  }

  /**
   * Draw animated boost pads on the track.
   */
  function drawBoostPads(track, reducedMotion) {
    const { boostPads, theme } = track;
    if (!Array.isArray(boostPads)) return;
    const pulse = reducedMotion ? 0.5 : (Math.sin(elapsedMs * 0.008) * 0.5 + 0.5);

    for (const pad of boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle || 0);

      const r = pad.radius || 34;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      roundRectPath(ctx, -r, -r * 0.65, r * 2, r * 1.3, 8);
      ctx.fill();

      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Animated chevrons
      const shift = reducedMotion ? 0 : ((elapsedMs * 0.03) % 16) - 8;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 3.5;
      ctx.globalAlpha = 0.6 + pulse * 0.4;
      for (let i = -1; i <= 1; i++) {
        const cx = i * 16 + shift * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx - 8, -11);
        ctx.lineTo(cx + 4, 0);
        ctx.lineTo(cx - 8, 11);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * Draw active power-up orbs, skipping respawning ones.
   */
  function drawPowerUps(track, state, reducedMotion) {
    const spawns = track.powerUpSpawns;
    if (!Array.isArray(spawns)) return;
    const runtimeList = Array.isArray(state?.powerUps) ? state.powerUps : null;

    for (let i = 0; i < spawns.length; i++) {
      const spawn = spawns[i];
      if (runtimeList) {
        const item = runtimeList.find((p) => p.id === spawn.id) || runtimeList[i];
        if (item && (item.active === false || item.available === false || item.respawnMs > 0)) {
          continue;
        }
      }

      const style = POWERUP_COLORS[spawn.type] || POWERUP_COLORS.nitro;
      const bob = reducedMotion ? 0 : Math.sin(elapsedMs * 0.005 + i) * 3;
      const pulse = reducedMotion ? 1 : 0.92 + Math.sin(elapsedMs * 0.007 + i) * 0.1;

      ctx.save();
      ctx.translate(spawn.x, spawn.y + bob);
      ctx.scale(pulse, pulse);

      // Outer glow
      ctx.fillStyle = style.glow;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();

      // Core orb
      ctx.fillStyle = style.core;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Icon letter
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(style.label, 0, 0.5);
      ctx.restore();
    }
  }

  /**
   * Draw track obstacles (cones, barriers, oil slicks).
   */
  function drawObstacles(track) {
    const obstacles = track.obstacles;
    if (!Array.isArray(obstacles)) return;

    for (const obs of obstacles) {
      ctx.save();
      ctx.translate(obs.x, obs.y);
      const r = obs.radius || 18;

      if (obs.kind === 'oil') {
        ctx.fillStyle = 'rgba(15, 15, 25, 0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.1, r * 0.8, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (obs.kind === 'barrier') {
        ctx.rotate(obs.angle || 0);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        roundRectPath(ctx, -r + 2, -9, r * 2, 18, 4);
        ctx.fill();

        ctx.fillStyle = '#ef4444';
        roundRectPath(ctx, -r, -11, r * 2, 18, 4);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-r * 0.45, -11, r * 0.4, 18);
        ctx.fillRect(r * 0.25, -11, r * 0.4, 18);
      } else {
        // Traffic cone
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(2, 3, r * 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * Update skid marks and particles from car state.
   */
  function updateEffects(cars, dtMs, reducedMotion) {
    const dt = Math.min(dtMs || 16, 50) / 1000;

    // Age existing skids gently
    for (let i = 0; i < skidCount; i++) {
      const idx = (skidHead - 1 - i + MAX_SKIDS) % MAX_SKIDS;
      if (skids[idx]) {
        skids[idx].alpha = Math.max(0.06, skids[idx].alpha - dt * 0.015);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dtMs;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }

    if (!Array.isArray(cars)) return;

    for (const car of cars) {
      const cos = Math.cos(car.angle || 0);
      const sin = Math.sin(car.angle || 0);

      // Rear left and rear right wheel world positions
      const rearX = car.x - cos * 14;
      const rearY = car.y - sin * 14;
      const halfTrack = 8.5;
      const lx = rearX - sin * halfTrack;
      const ly = rearY + cos * halfTrack;
      const rx = rearX + sin * halfTrack;
      const ry = rearY - cos * halfTrack;

      const prev = prevRearWheels.get(car.id);
      if (car.drifting && prev && Math.hypot(lx - prev.lx, ly - prev.ly) < 48) {
        addSkid(prev.lx, prev.ly, lx, ly, 0.44);
        addSkid(prev.rx, prev.ry, rx, ry, 0.44);

        if (!reducedMotion && Math.random() < 0.65) {
          spawnParticle({
            x: Math.random() < 0.5 ? lx : rx,
            y: Math.random() < 0.5 ? ly : ry,
            vx: -cos * 60 + (Math.random() - 0.5) * 70,
            vy: -sin * 60 + (Math.random() - 0.5) * 70,
            life: 240 + Math.random() * 140,
            maxLife: 380,
            size: 2.5 + Math.random() * 2,
            color: '#fde047'
          });
        }
      }
      prevRearWheels.set(car.id, { lx, ly, rx, ry });

      // Nitro / boost exhaust flames
      if (!reducedMotion && (car.nitroMs > 0 || car.boostMs > 0)) {
        for (let k = 0; k < 2; k++) {
          spawnParticle({
            x: car.x - cos * 20 + (Math.random() - 0.5) * 6,
            y: car.y - sin * 20 + (Math.random() - 0.5) * 6,
            vx: -cos * (110 + Math.random() * 70) + (Math.random() - 0.5) * 40,
            vy: -sin * (110 + Math.random() * 70) + (Math.random() - 0.5) * 40,
            life: 180 + Math.random() * 120,
            maxLife: 300,
            size: 3.5 + Math.random() * 2.5,
            color: Math.random() < 0.5 ? '#ff7b00' : '#38bdf8'
          });
        }
      }

      // Lap celebration burst
      const lastLap = prevCarLaps.get(car.id);
      if (typeof car.lap === 'number' && typeof lastLap === 'number' && car.lap > lastLap && !reducedMotion) {
        const burstColors = ['#facc15', '#38bdf8', '#f472b6', '#4ade80'];
        for (let b = 0; b < 22; b++) {
          const a = (b / 22) * Math.PI * 2;
          const spd = 90 + Math.random() * 130;
          spawnParticle({
            x: car.x,
            y: car.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 550 + Math.random() * 250,
            maxLife: 800,
            size: 3 + Math.random() * 3,
            color: burstColors[b % burstColors.length]
          });
        }
      }
      if (typeof car.lap === 'number') {
        prevCarLaps.set(car.id, car.lap);
      }
    }
  }

  /**
   * Draw tire skid marks from ring buffer.
   */
  function drawSkids() {
    if (skidCount === 0) return;
    ctx.save();
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < skidCount; i++) {
      const idx = (skidHead - 1 - i + MAX_SKIDS) % MAX_SKIDS;
      const s = skids[idx];
      if (!s) continue;
      ctx.strokeStyle = `rgba(15, 15, 20, ${s.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Draw active particles.
   */
  function drawParticles() {
    if (particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Draw translucent ghost car for Time Trial.
   */
  function drawGhostCar(ghostFrame) {
    if (!ghostFrame) return;
    ctx.save();
    ctx.translate(ghostFrame.x, ghostFrame.y);
    ctx.rotate(ghostFrame.angle || 0);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -20, -11, 40, 22, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    roundRectPath(ctx, -2, -8, 11, 16, 3);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Draw a detailed top-down miniature racing car.
   */
  function drawCar(car, isFocus) {
    const color = car.color || (isFocus ? '#38bdf8' : '#f43f5e');
    const boosting = car.nitroMs > 0 || car.boostMs > 0;

    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle || 0);

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    roundRectPath(ctx, -19, -9, 40, 22, 6);
    ctx.fill();

    // Nitro exhaust glow
    if (boosting) {
      ctx.fillStyle = 'rgba(255, 136, 0, 0.75)';
      ctx.beginPath();
      ctx.ellipse(-24, 0, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wheels
    ctx.fillStyle = '#111827';
    ctx.fillRect(8, -13, 9, 3.5);
    ctx.fillRect(8, 9.5, 9, 3.5);
    ctx.fillRect(-15, -13, 9, 3.5);
    ctx.fillRect(-15, 9.5, 9, 3.5);

    // Main chassis body
    ctx.fillStyle = color;
    roundRectPath(ctx, -20, -11, 40, 22, 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Racing stripe
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(-18, -2.5, 36, 5);

    // Windshield & cabin
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, -6, -8, 16, 16, 4);
    ctx.fill();

    // Windshield glare
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    roundRectPath(ctx, 2, -6.5, 6, 13, 2);
    ctx.fill();

    // Rear spoiler
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, -21, -11, 4, 22, 1.5);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(17, -8, 3, 4);
    ctx.fillRect(17, 4, 3, 4);

    // Tail lights
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-20, -8, 2.5, 4);
    ctx.fillRect(-20, 4, 2.5, 4);

    ctx.restore();

    // Shield bubble
    if (car.shieldMs > 0) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
      ctx.fillStyle = 'rgba(74, 222, 128, 0.16)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Floating name / position tag
    const label = car.position ? `P${car.position} ${car.name || ''}`.trim() : (car.name || '');
    if (label) {
      ctx.save();
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(label).width;
      const bw = tw + 12;
      const bh = 18;
      const bx = car.x - bw * 0.5;
      const by = car.y - 36;

      ctx.fillStyle = isFocus ? 'rgba(14, 165, 233, 0.85)' : 'rgba(15, 23, 42, 0.75)';
      roundRectPath(ctx, bx, by, bw, bh, 5);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, car.x, by + bh * 0.5 + 0.5);
      ctx.restore();
    }
  }

  /**
   * Draw corner minimap in screen space.
   */
  function drawMinimap(track, loopPts, cars, focusCarId, cssW) {
    if (loopPts.length < 3) return;
    const mapW = cssW < 520 ? 124 : 156;
    const mapH = Math.round(mapW * (track.worldHeight / track.worldWidth));
    const pad = 14;
    const mx = cssW - mapW - pad;
    const my = pad;
    const scaleX = (mapW - 16) / track.worldWidth;
    const scaleY = (mapH - 16) / track.worldHeight;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, mx, my, mapW, mapH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.translate(mx + 8, my + 8);

    // Track loop
    ctx.beginPath();
    ctx.moveTo(loopPts[0].x * scaleX, loopPts[0].y * scaleY);
    for (let i = 1; i < loopPts.length; i++) {
      ctx.lineTo(loopPts[i].x * scaleX, loopPts[i].y * scaleY);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Car dots
    if (Array.isArray(cars)) {
      for (const car of cars) {
        const cx = car.x * scaleX;
        const cy = car.y * scaleY;
        const isFocus = car.id === focusCarId;
        ctx.fillStyle = car.color || (isFocus ? '#38bdf8' : '#f43f5e');
        ctx.beginPath();
        ctx.arc(cx, cy, isFocus ? 4.2 : 3, 0, Math.PI * 2);
        ctx.fill();
        if (isFocus) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  /**
   * Render a complete frame.
   * @param {Object} state
   * @param {Object} track
   * @param {Object} geom
   * @param {Object} viewState
   * @param {number} dtMs
   */
  function render(state, track, geom, viewState = {}, dtMs = 16) {
    if (destroyed || !ctx || !track) return;

    const { width: cssW, height: cssH, dpr } = syncCanvasSize();
    const dt = Math.min(Math.max(dtMs || 16, 1), 60);
    elapsedMs += dt;

    const reducedMotion = Boolean(viewState.reducedMotion);
    const showMinimap = viewState.showMinimap !== false;
    const cars = Array.isArray(state?.cars) ? state.cars : [];
    const focusCar = cars.find((c) => c.id === viewState.focusCarId) || cars[0] || null;

    // Update effects
    updateEffects(cars, dt, reducedMotion);

    // Smooth camera tracking
    const targetX = focusCar ? focusCar.x : track.worldWidth * 0.5;
    const targetY = focusCar ? focusCar.y : track.worldHeight * 0.5;
    const baseZoom = Math.max(0.65, Math.min(1.12, Math.min(cssW / 960, cssH / 640)));
    const speedRatio = focusCar ? Math.min(1, Math.abs(focusCar.speed || 0) / 560) : 0;
    const targetZoom = baseZoom - speedRatio * 0.13;

    if (!camera.initialized) {
      camera.x = targetX;
      camera.y = targetY;
      camera.zoom = targetZoom;
      camera.initialized = true;
    } else {
      const followLerp = 1 - Math.exp(-dt * 0.011);
      const zoomLerp = 1 - Math.exp(-dt * 0.006);
      camera.x += (targetX - camera.x) * followLerp;
      camera.y += (targetY - camera.y) * followLerp;
      camera.zoom += (targetZoom - camera.zoom) * zoomLerp;
    }

    let shakeX = 0;
    let shakeY = 0;
    if (!reducedMotion && focusCar && (focusCar.nitroMs > 0 || focusCar.boostMs > 0)) {
      shakeX = (Math.random() - 0.5) * 4.5;
      shakeY = (Math.random() - 0.5) * 4.5;
    }

    const loopPts = getLoopPoints(track, geom);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawBackground(track, cssW, cssH);

    // World space transform
    ctx.save();
    ctx.translate(cssW * 0.5 + shakeX, cssH * 0.5 + shakeY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    drawWorldSurface(track);

    if (Array.isArray(track.decorations)) {
      for (const dec of track.decorations) {
        drawDecoration(dec);
      }
    }

    drawRoad(track, geom, loopPts);
    drawSkids();
    drawBoostPads(track, reducedMotion);
    drawPowerUps(track, state, reducedMotion);
    drawObstacles(track);
    drawParticles();

    if (viewState.ghostFrame) {
      drawGhostCar(viewState.ghostFrame);
    }

    for (const car of cars) {
      drawCar(car, focusCar && car.id === focusCar.id);
    }

    ctx.restore();

    // Screen-space minimap
    if (showMinimap) {
      drawMinimap(track, loopPts, cars, focusCar?.id, cssW);
    }

    ctx.restore();
  }

  /**
   * Clear transient visual effects (skids, particles, camera state).
   */
  function resetEffects() {
    skids.fill(undefined);
    skidHead = 0;
    skidCount = 0;
    particles.length = 0;
    prevRearWheels.clear();
    prevCarLaps.clear();
    camera.initialized = false;
  }

  /**
   * Release internal caches and references.
   */
  function destroy() {
    resetEffects();
    loopCache.clear();
    destroyed = true;
  }

  return {
    render,
    resetEffects,
    destroy
  };
}
