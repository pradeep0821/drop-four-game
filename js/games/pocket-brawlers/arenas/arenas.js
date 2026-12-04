/**
 * Pocket Brawlers — Stage Definitions & Parallax Canvas 2D Renderer.
 * Zero-dependency ES module compatible with both Browser and Node.js.
 */

/**
 * @typedef {Object} ArenaPalette
 * @property {string} skyTop
 * @property {string} skyMid
 * @property {string} skyBottom
 * @property {string} floorTop
 * @property {string} floorBottom
 * @property {string} accent
 * @property {string} accentAlt
 * @property {string} glow
 */

/**
 * @typedef {Object} ArenaDefinition
 * @property {string} id
 * @property {string} name
 * @property {string} subtitle
 * @property {number} width
 * @property {number} height
 * @property {number} floorY
 * @property {ArenaPalette} palette
 */

/** @type {ArenaDefinition[]} */
export const ARENAS = [
  {
    id: 'neon-rooftop',
    name: 'Neon Rooftop',
    subtitle: 'Sector-7 Cyberpunk Skyline',
    width: 960,
    height: 540,
    floorY: 430,
    palette: {
      skyTop: '#070919',
      skyMid: '#121536',
      skyBottom: '#23164a',
      floorTop: '#161b33',
      floorBottom: '#090b18',
      accent: '#00f0ff',
      accentAlt: '#ff2e93',
      glow: 'rgba(0, 240, 255, 0.35)',
    },
  },
  {
    id: 'sunken-temple',
    name: 'Sunken Temple',
    subtitle: 'Abyssal Sanctum Ruins',
    width: 960,
    height: 540,
    floorY: 430,
    palette: {
      skyTop: '#041c2c',
      skyMid: '#0a3347',
      skyBottom: '#114a5c',
      floorTop: '#193b3f',
      floorBottom: '#0b1e22',
      accent: '#4df3c8',
      accentAlt: '#78b8ff',
      glow: 'rgba(77, 243, 200, 0.28)',
    },
  },
  {
    id: 'iron-foundry',
    name: 'Iron Foundry',
    subtitle: 'Core-9 Molten Smelter',
    width: 960,
    height: 540,
    floorY: 430,
    palette: {
      skyTop: '#140908',
      skyMid: '#28110c',
      skyBottom: '#421a0f',
      floorTop: '#242226',
      floorBottom: '#111014',
      accent: '#ff7b1c',
      accentAlt: '#ffd147',
      glow: 'rgba(255, 123, 28, 0.38)',
    },
  },
];

/** @type {Record<string, ArenaDefinition>} */
export const ARENA_MAP = Object.freeze(
  ARENAS.reduce((acc, arena) => {
    acc[arena.id] = arena;
    return acc;
  }, /** @type {Record<string, ArenaDefinition>} */ ({}))
);

/**
 * Retrieve an arena by id, falling back to the first arena if not found.
 * @param {string} id
 * @returns {ArenaDefinition}
 */
export function getArena(id) {
  return ARENA_MAP[id] || ARENAS[0];
}

// Deterministic pseudo-random helper for repeatable stage details
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// Precomputed stage geometry for zero per-frame allocation
const NEON_BUILDINGS_FAR = Array.from({ length: 14 }, (_, i) => ({
  x: i * 82 - 40,
  w: 52 + Math.floor(hash(i + 1) * 34),
  h: 130 + Math.floor(hash(i + 20) * 145),
  hue: i % 3 === 0 ? '#ff2e93' : i % 3 === 1 ? '#00f0ff' : '#9d4edd',
  winSeed: i + 5,
}));

const NEON_BUILDINGS_MID = Array.from({ length: 9 }, (_, i) => ({
  x: i * 130 - 30,
  w: 76 + Math.floor(hash(i + 50) * 40),
  h: 110 + Math.floor(hash(i + 70) * 115),
  hasSign: i % 2 === 0,
  signColor: i % 4 === 0 ? '#00f0ff' : '#ff2e93',
  signW: 44 + Math.floor(hash(i + 90) * 20),
  signH: 18 + (i % 3) * 4,
}));

const NEON_RAIN = Array.from({ length: 36 }, (_, i) => ({
  x: hash(i + 100) * 960,
  y: hash(i + 200) * 430,
  len: 14 + hash(i + 300) * 18,
  speed: 7 + hash(i + 400) * 6,
  alpha: 0.12 + hash(i + 500) * 0.2,
}));

const TEMPLE_PILLARS = Array.from({ length: 6 }, (_, i) => ({
  x: 70 + i * 175,
  w: 44 + (i % 2) * 10,
  broken: i === 2 || i === 4,
  topY: i === 2 ? 175 : i === 4 ? 140 : 40,
}));

const TEMPLE_SHAFTS = [
  { x: 160, topW: 48, botW: 150, alpha: 0.08 },
  { x: 430, topW: 70, botW: 210, alpha: 0.1 },
  { x: 710, topW: 54, botW: 170, alpha: 0.075 },
];

const TEMPLE_BUBBLES = Array.from({ length: 24 }, (_, i) => ({
  x: hash(i + 600) * 960,
  y: hash(i + 700) * 420,
  r: 1.5 + hash(i + 800) * 3.5,
  speed: 0.45 + hash(i + 900) * 0.85,
  wobble: hash(i + 950) * Math.PI * 2,
}));

const FOUNDRY_EMBERS = Array.from({ length: 28 }, (_, i) => ({
  x: 120 + hash(i + 1100) * 720,
  y: hash(i + 1200) * 430,
  r: 1.4 + hash(i + 1300) * 2.4,
  speed: 0.8 + hash(i + 1400) * 1.4,
  drift: (hash(i + 1500) - 0.5) * 0.6,
}));

/**
 * Draw shared sky gradient.
 */
function drawSkyGradient(ctx, width, floorY, palette) {
  const grad = ctx.createLinearGradient(0, 0, 0, floorY);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.58, palette.skyMid);
  grad.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, floorY);
}

/**
 * Render Neon Rooftop background & floor.
 */
function renderNeonRooftop(ctx, arena, frame, cameraX, reducedMotion) {
  const { width, height, floorY, palette } = arena;
  const t = reducedMotion ? 0 : frame;

  drawSkyGradient(ctx, width, floorY, palette);

  // Distant cyber moon / atmospheric halo
  const haloGrad = ctx.createRadialGradient(740 - cameraX * 0.05, 110, 10, 740 - cameraX * 0.05, 110, 170);
  haloGrad.addColorStop(0, 'rgba(255, 46, 147, 0.22)');
  haloGrad.addColorStop(0.5, 'rgba(114, 9, 183, 0.1)');
  haloGrad.addColorStop(1, 'rgba(7, 9, 25, 0)');
  ctx.fillStyle = haloGrad;
  ctx.fillRect(0, 0, width, floorY);

  // Far parallax skyline
  const farOffset = -cameraX * 0.16;
  for (let i = 0; i < NEON_BUILDINGS_FAR.length; i++) {
    const b = NEON_BUILDINGS_FAR[i];
    const bx = ((b.x + farOffset) % 1140 + 1140) % 1140 - 90;
    const by = floorY - b.h;
    ctx.fillStyle = '#0d1028';
    ctx.fillRect(bx, by, b.w, b.h);

    // Subtle rim light
    ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.fillRect(bx, by, 2, b.h);

    // Sparse lit windows (kept dim for fighter readability)
    ctx.fillStyle = 'rgba(160, 220, 255, 0.14)';
    for (let wy = by + 14; wy < floorY - 30; wy += 18) {
      for (let wx = bx + 8; wx < bx + b.w - 10; wx += 12) {
        if (hash(b.winSeed * 31 + wx + wy) > 0.58) {
          ctx.fillRect(wx, wy, 5, 8);
        }
      }
    }
  }

  // Midground towers + animated neon signs
  const midOffset = -cameraX * 0.34;
  for (let i = 0; i < NEON_BUILDINGS_MID.length; i++) {
    const b = NEON_BUILDINGS_MID[i];
    const bx = ((b.x + midOffset) % 1170 + 1170) % 1170 - 100;
    const by = floorY - b.h;
    ctx.fillStyle = '#14193b';
    ctx.fillRect(bx, by, b.w, b.h);

    // Top antenna
    ctx.fillStyle = '#252d5c';
    ctx.fillRect(bx + b.w * 0.5 - 1, by - 22, 2, 22);

    if (b.hasSign) {
      const pulse = reducedMotion ? 0.75 : 0.65 + 0.35 * Math.sin(t * 0.06 + i * 1.7);
      const sx = bx + (b.w - b.signW) * 0.5;
      const sy = by + 22;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = 'rgba(10, 12, 30, 0.85)';
      ctx.fillRect(sx, sy, b.signW, b.signH);
      ctx.strokeStyle = b.signColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, b.signW, b.signH);
      // Inner neon bars
      ctx.fillStyle = b.signColor;
      ctx.fillRect(sx + 6, sy + 5, b.signW - 12, 3);
      ctx.fillRect(sx + 10, sy + 11, b.signW - 20, 2);
      ctx.restore();
    }
  }

  // Rooftop parapet / railing behind fighters
  ctx.fillStyle = '#1b2147';
  ctx.fillRect(0, floorY - 14, width, 14);
  ctx.fillStyle = 'rgba(0, 240, 255, 0.45)';
  ctx.fillRect(0, floorY - 14, width, 2);

  // Electric rain streaks (subtle, behind fighters)
  if (!reducedMotion) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 235, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < NEON_RAIN.length; i++) {
      const r = NEON_RAIN[i];
      const rx = ((r.x - t * 1.8 - cameraX * 0.5) % width + width) % width;
      const ry = (r.y + t * r.speed) % (floorY - 10);
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + r.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Rooftop floor + perspective glowing grid
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, height);
  floorGrad.addColorStop(0, palette.floorTop);
  floorGrad.addColorStop(1, palette.floorBottom);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, width, height - floorY);

  // Horizon glow line
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, floorY, width, 2);

  // Perspective grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
  ctx.lineWidth = 1;
  const vanishX = width * 0.5 - cameraX * 0.25;
  const spacing = 64;
  const shift = ((-cameraX) % spacing + spacing) % spacing;
  ctx.beginPath();
  for (let gx = -128 + shift; gx <= width + 128; gx += spacing) {
    ctx.moveTo(gx, floorY);
    const botX = vanishX + (gx - vanishX) * 1.9;
    ctx.lineTo(botX, height);
  }
  const rows = [floorY + 14, floorY + 34, floorY + 62, floorY + 94];
  for (let i = 0; i < rows.length; i++) {
    ctx.moveTo(0, rows[i]);
    ctx.lineTo(width, rows[i]);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Render Sunken Temple background & floor.
 */
function renderSunkenTemple(ctx, arena, frame, cameraX, reducedMotion) {
  const { width, height, floorY, palette } = arena;
  const t = reducedMotion ? 0 : frame;

  drawSkyGradient(ctx, width, floorY, palette);

  // Distant underwater arch silhouettes
  const farShift = -cameraX * 0.15;
  ctx.fillStyle = '#072838';
  for (let i = 0; i < 5; i++) {
    const ax = ((i * 230 + farShift) % 1150 + 1150) % 1150 - 90;
    ctx.fillRect(ax, 130, 32, floorY - 130);
    ctx.fillRect(ax + 120, 130, 32, floorY - 130);
    ctx.beginPath();
    ctx.arc(ax + 76, 130, 76, Math.PI, 0);
    ctx.fill();
  }

  // Volumetric caustic light shafts
  ctx.save();
  for (let i = 0; i < TEMPLE_SHAFTS.length; i++) {
    const s = TEMPLE_SHAFTS[i];
    const sway = reducedMotion ? 0 : Math.sin(t * 0.02 + i) * 14;
    const sx = s.x - cameraX * 0.22 + sway;
    const shaftGrad = ctx.createLinearGradient(sx, 0, sx, floorY);
    shaftGrad.addColorStop(0, `rgba(120, 240, 225, ${s.alpha * 1.4})`);
    shaftGrad.addColorStop(1, 'rgba(77, 243, 200, 0)');
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(sx - s.topW * 0.5, 0);
    ctx.lineTo(sx + s.topW * 0.5, 0);
    ctx.lineTo(sx + s.botW * 0.5 + 35, floorY);
    ctx.lineTo(sx - s.botW * 0.5 + 35, floorY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Midground ancient stone pillars
  const midShift = -cameraX * 0.36;
  for (let i = 0; i < TEMPLE_PILLARS.length; i++) {
    const p = TEMPLE_PILLARS[i];
    const px = ((p.x + midShift) % 1080 + 1080) % 1080 - 60;
    const py = p.topY;
    const ph = floorY - py;

    ctx.fillStyle = '#0f3947';
    ctx.fillRect(px, py, p.w, ph);
    // Fluted grooves
    ctx.fillStyle = '#0a2934';
    ctx.fillRect(px + 8, py + 10, 5, ph - 20);
    ctx.fillRect(px + p.w - 13, py + 10, 5, ph - 20);
    // Glowing rune band
    const runeAlpha = reducedMotion ? 0.45 : 0.3 + 0.25 * Math.sin(t * 0.04 + i);
    ctx.fillStyle = `rgba(77, 243, 200, ${runeAlpha})`;
    ctx.fillRect(px + 4, floorY - 78, p.w - 8, 4);
    // Stone base
    ctx.fillStyle = '#154754';
    ctx.fillRect(px - 6, floorY - 18, p.w + 12, 18);
  }

  // Drifting bubbles / motes
  if (!reducedMotion) {
    ctx.save();
    for (let i = 0; i < TEMPLE_BUBBLES.length; i++) {
      const b = TEMPLE_BUBBLES[i];
      const bx = ((b.x - cameraX * 0.45 + Math.sin(t * 0.03 + b.wobble) * 10) % width + width) % width;
      const by = ((b.y - t * b.speed) % (floorY - 20) + (floorY - 20)) % (floorY - 20);
      ctx.strokeStyle = 'rgba(155, 250, 235, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Mossy stone temple floor
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, height);
  floorGrad.addColorStop(0, palette.floorTop);
  floorGrad.addColorStop(1, palette.floorBottom);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, width, height - floorY);

  // Stone slab joints
  const tileW = 96;
  const tileShift = ((-cameraX) % tileW + tileW) % tileW;
  ctx.strokeStyle = 'rgba(8, 22, 26, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let sx = -tileW + tileShift; sx <= width + tileW; sx += tileW) {
    ctx.moveTo(sx, floorY);
    ctx.lineTo(sx - 24, height);
  }
  ctx.stroke();

  // Mossy rim highlight
  ctx.fillStyle = '#2e7d6b';
  ctx.fillRect(0, floorY, width, 4);
  ctx.fillStyle = 'rgba(77, 243, 200, 0.35)';
  ctx.fillRect(0, floorY, width, 1.5);
}

/**
 * Render Iron Foundry background & floor.
 */
function renderIronFoundry(ctx, arena, frame, cameraX, reducedMotion) {
  const { width, height, floorY, palette } = arena;
  const t = reducedMotion ? 0 : frame;

  drawSkyGradient(ctx, width, floorY, palette);

  // Distant furnace glow
  const glowPulse = reducedMotion ? 0.28 : 0.24 + 0.08 * Math.sin(t * 0.05);
  const furnaceGlow = ctx.createRadialGradient(480 - cameraX * 0.2, 340, 20, 480 - cameraX * 0.2, 340, 320);
  furnaceGlow.addColorStop(0, `rgba(255, 130, 30, ${glowPulse})`);
  furnaceGlow.addColorStop(0.6, 'rgba(180, 45, 10, 0.12)');
  furnaceGlow.addColorStop(1, 'rgba(20, 9, 8, 0)');
  ctx.fillStyle = furnaceGlow;
  ctx.fillRect(0, 0, width, floorY);

  // Steel ceiling trusses & vertical I-beams
  const beamShift = -cameraX * 0.28;
  ctx.fillStyle = '#1b161a';
  ctx.fillRect(0, 0, width, 26);
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 170 + beamShift) % 1190 + 1190) % 1190 - 80;
    ctx.fillStyle = '#1d181c';
    ctx.fillRect(bx, 26, 22, floorY - 26);
    ctx.fillStyle = '#2b2329';
    ctx.fillRect(bx + 5, 26, 4, floorY - 26);
  }

  // Central molten vat & pouring crucible
  const vatX = 480 - cameraX * 0.32;
  ctx.fillStyle = '#251e22';
  ctx.fillRect(vatX - 130, 290, 260, floorY - 290);
  // Molten metal surface inside vat
  const lavaGrad = ctx.createLinearGradient(0, 305, 0, 335);
  lavaGrad.addColorStop(0, '#ffd147');
  lavaGrad.addColorStop(1, '#ff5e14');
  ctx.fillStyle = lavaGrad;
  ctx.fillRect(vatX - 112, 304, 224, 18);
  // Vat rim
  ctx.fillStyle = '#382f35';
  ctx.fillRect(vatX - 138, 286, 276, 12);

  // Rising embers
  if (!reducedMotion) {
    ctx.save();
    for (let i = 0; i < FOUNDRY_EMBERS.length; i++) {
      const e = FOUNDRY_EMBERS[i];
      const ex = ((e.x - cameraX * 0.4 + Math.sin(t * 0.04 + i) * 14 + t * e.drift) % width + width) % width;
      const ey = ((e.y - t * e.speed) % (floorY - 20) + (floorY - 20)) % (floorY - 20);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 200, 70, 0.7)' : 'rgba(255, 105, 30, 0.6)';
      ctx.beginPath();
      ctx.arc(ex, ey, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Industrial steel floor
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, height);
  floorGrad.addColorStop(0, palette.floorTop);
  floorGrad.addColorStop(1, palette.floorBottom);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, width, height - floorY);

  // Hazard-striped floor edge
  const stripeH = 10;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, floorY, width, stripeH);
  ctx.clip();
  ctx.fillStyle = '#18161a';
  ctx.fillRect(0, floorY, width, stripeH);
  ctx.fillStyle = '#e59a1a';
  const stripeW = 28;
  const stripeShift = ((-cameraX) % (stripeW * 2) + stripeW * 2) % (stripeW * 2);
  for (let sx = -stripeW * 2 + stripeShift; sx < width + stripeW * 2; sx += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(sx, floorY);
    ctx.lineTo(sx + stripeW, floorY);
    ctx.lineTo(sx + stripeW - 10, floorY + stripeH);
    ctx.lineTo(sx - 10, floorY + stripeH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Floor grate plates
  ctx.strokeStyle = 'rgba(255, 123, 28, 0.14)';
  ctx.lineWidth = 1;
  const plateW = 80;
  const plateShift = ((-cameraX) % plateW + plateW) % plateW;
  ctx.beginPath();
  for (let px = -plateW + plateShift; px <= width + plateW; px += plateW) {
    ctx.moveTo(px, floorY + stripeH);
    ctx.lineTo(px, height);
  }
  ctx.stroke();
}

/**
 * Render an arena background and floor cleanly without interfering with fighter readability.
 * @param {CanvasRenderingContext2D} ctx
 * @param {ArenaDefinition|string} arenaOrId
 * @param {number} [frame=0]
 * @param {number} [cameraX=0]
 * @param {boolean} [reducedMotion=false]
 */
export function renderArena(ctx, arenaOrId, frame = 0, cameraX = 0, reducedMotion = false) {
  const arena = typeof arenaOrId === 'string' ? getArena(arenaOrId) : arenaOrId || ARENAS[0];
  if (arena.id === 'sunken-temple') {
    renderSunkenTemple(ctx, arena, frame, cameraX, reducedMotion);
  } else if (arena.id === 'iron-foundry') {
    renderIronFoundry(ctx, arena, frame, cameraX, reducedMotion);
  } else {
    renderNeonRooftop(ctx, arena, frame, cameraX, reducedMotion);
  }
}
