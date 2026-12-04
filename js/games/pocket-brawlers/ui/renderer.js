/**
 * Pocket Brawlers — Canvas 2D Articulated Fighter, Projectile & VFX Renderer.
 * Zero-dependency ES module compatible with both Browser and Node.js.
 */

import { getArena, renderArena } from '../arenas/arenas.js';

const MAX_PARTICLES = 160;
const MAX_AFTERIMAGES = 16;
const STAGE_W = 960;
const STAGE_H = 540;
const DEFAULT_FLOOR_Y = 430;

/**
 * Character visual profiles for articulated 2D rigs.
 */
const FIGHTER_VISUALS = {
  volt: {
    id: 'volt',
    primary: '#00d8ff',
    secondary: '#12264a',
    armor: '#1e3a6e',
    accent: '#ffee32',
    skin: '#d9e6ff',
    visor: '#ffee32',
    aura: 'rgba(0, 225, 255, 0.32)',
    bulk: 0.92,
    heightScale: 0.98,
    archetype: 'volt',
  },
  bront: {
    id: 'bront',
    primary: '#ff6b2b',
    secondary: '#2d2528',
    armor: '#4a3c40',
    accent: '#ffb830',
    skin: '#c4a89a',
    visor: '#ff4422',
    aura: 'rgba(255, 107, 43, 0.25)',
    bulk: 1.32,
    heightScale: 1.08,
    archetype: 'bront',
  },
  nyx: {
    id: 'nyx',
    primary: '#b34dff',
    secondary: '#171126',
    armor: '#261b3d',
    accent: '#00f5d4',
    skin: '#c9b8e8',
    visor: '#00f5d4',
    aura: 'rgba(179, 77, 255, 0.28)',
    bulk: 0.88,
    heightScale: 0.97,
    archetype: 'nyx',
  },
  sola: {
    id: 'sola',
    primary: '#ffb703',
    secondary: '#3d1528',
    armor: '#6b2038',
    accent: '#fff1a8',
    skin: '#ffe0b8',
    visor: '#fff7cc',
    aura: 'rgba(255, 183, 3, 0.34)',
    bulk: 0.96,
    heightScale: 1.0,
    archetype: 'sola',
  },
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function createNeutralPose() {
  return {
    torsoLean: 0.08,
    hipOffsetY: 0,
    headTilt: 0,
    frontShoulder: -0.45,
    frontElbow: -1.15,
    backShoulder: 0.25,
    backElbow: -1.05,
    frontHip: -0.25,
    frontKnee: 0.35,
    backHip: 0.28,
    backKnee: 0.22,
    scarfLift: 0,
    bodyRotation: 0,
    scaleX: 1,
    scaleY: 1,
  };
}

/**
 * Compute target procedural pose for any of the 14 fighter states.
 */
function computeTargetPose(stateName, stateFrame, globalFrame) {
  const pose = createNeutralPose();
  const f = stateFrame || 0;
  const g = globalFrame || 0;

  switch (stateName) {
    case 'walk': {
      const cyc = f * 0.28;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      pose.torsoLean = 0.16;
      pose.hipOffsetY = Math.abs(s) * -4;
      pose.frontHip = s * 0.65;
      pose.frontKnee = Math.max(0.1, -c * 0.75 + 0.3);
      pose.backHip = -s * 0.65;
      pose.backKnee = Math.max(0.1, c * 0.75 + 0.3);
      pose.frontShoulder = -0.35 - s * 0.45;
      pose.frontElbow = -1.0;
      pose.backShoulder = 0.25 + s * 0.45;
      pose.backElbow = -0.95;
      pose.scarfLift = 0.25;
      break;
    }
    case 'dash': {
      pose.torsoLean = 0.55;
      pose.hipOffsetY = 6;
      pose.headTilt = -0.2;
      pose.frontShoulder = 0.65;
      pose.frontElbow = -0.35;
      pose.backShoulder = 0.85;
      pose.backElbow = -0.25;
      pose.frontHip = -0.75;
      pose.frontKnee = 0.85;
      pose.backHip = 0.7;
      pose.backKnee = 0.25;
      pose.scarfLift = 0.85;
      pose.scaleX = 1.08;
      pose.scaleY = 0.94;
      break;
    }
    case 'jump': {
      pose.torsoLean = 0.12;
      pose.hipOffsetY = -4;
      pose.frontHip = -0.85;
      pose.frontKnee = 1.25;
      pose.backHip = 0.35;
      pose.backKnee = 0.95;
      pose.frontShoulder = -1.1;
      pose.frontElbow = -0.9;
      pose.backShoulder = -0.55;
      pose.backElbow = -1.0;
      pose.scarfLift = 0.55;
      break;
    }
    case 'crouch': {
      pose.torsoLean = 0.32;
      pose.hipOffsetY = 22;
      pose.headTilt = -0.15;
      pose.frontHip = -1.15;
      pose.frontKnee = 1.65;
      pose.backHip = 0.55;
      pose.backKnee = 1.4;
      pose.frontShoulder = -0.55;
      pose.frontElbow = -1.35;
      pose.backShoulder = 0.15;
      pose.backElbow = -1.2;
      break;
    }
    case 'light': {
      const snap = clamp(f / 4, 0, 1);
      const recover = f > 8 ? clamp((f - 8) / 8, 0, 1) : 0;
      const ext = snap * (1 - recover);
      pose.torsoLean = 0.28 * ext;
      pose.frontShoulder = lerp(-0.5, -1.55, ext);
      pose.frontElbow = lerp(-1.2, -0.1, ext);
      pose.backShoulder = 0.55 * ext;
      pose.backElbow = -1.2;
      pose.frontHip = -0.45;
      pose.frontKnee = 0.55;
      pose.backHip = 0.45;
      break;
    }
    case 'heavy': {
      if (f < 7) {
        // Wind-up anticipation
        const w = f / 7;
        pose.torsoLean = -0.22 * w;
        pose.frontShoulder = lerp(-0.4, 0.75, w);
        pose.frontElbow = -0.6;
        pose.backShoulder = -0.8;
      } else {
        // Heavy haymaker / slam
        const s = clamp((f - 7) / 4, 0, 1);
        const rec = f > 15 ? clamp((f - 15) / 10, 0, 1) : 0;
        const ext = s * (1 - rec);
        pose.torsoLean = 0.48 * ext;
        pose.hipOffsetY = 4 * ext;
        pose.frontShoulder = lerp(0.5, -1.7, ext);
        pose.frontElbow = lerp(-0.6, -0.08, ext);
        pose.backShoulder = 0.85 * ext;
        pose.frontHip = -0.65;
        pose.frontKnee = 0.75;
        pose.backHip = 0.65;
      }
      break;
    }
    case 'special': {
      const surge = f < 6 ? f / 6 : clamp(1 - (f - 14) / 10, 0, 1);
      pose.torsoLean = 0.35 * surge;
      pose.hipOffsetY = 5 * surge;
      pose.frontShoulder = lerp(-0.5, -1.52, surge);
      pose.frontElbow = lerp(-1.1, -0.05, surge);
      pose.backShoulder = lerp(0.2, -1.35, surge);
      pose.backElbow = lerp(-1.0, -0.15, surge);
      pose.frontHip = -0.55;
      pose.frontKnee = 0.65;
      pose.backHip = 0.55;
      pose.scarfLift = 0.75 * surge;
      break;
    }
    case 'ultimate': {
      const charge = f < 12 ? f / 12 : 1;
      const unleash = f >= 12 ? clamp((f - 12) / 6, 0, 1) : 0;
      if (f < 12) {
        pose.torsoLean = -0.25 * charge;
        pose.hipOffsetY = 8 * charge;
        pose.frontShoulder = -2.4 * charge;
        pose.frontElbow = -0.4;
        pose.backShoulder = -2.2 * charge;
        pose.backElbow = -0.4;
      } else {
        pose.torsoLean = 0.52 * unleash;
        pose.frontShoulder = -1.6;
        pose.frontElbow = -0.05;
        pose.backShoulder = 0.7;
        pose.backElbow = -0.2;
        pose.scarfLift = 1.0;
      }
      break;
    }
    case 'block': {
      pose.torsoLean = -0.12;
      pose.hipOffsetY = 8;
      pose.headTilt = 0.1;
      pose.frontShoulder = -1.15;
      pose.frontElbow = -1.65;
      pose.backShoulder = -0.95;
      pose.backElbow = -1.55;
      pose.frontHip = -0.45;
      pose.frontKnee = 0.65;
      pose.backHip = 0.45;
      pose.backKnee = 0.45;
      break;
    }
    case 'hitstun': {
      const recoil = Math.exp(-f * 0.12);
      pose.torsoLean = -0.42 * recoil;
      pose.headTilt = -0.35 * recoil;
      pose.frontShoulder = 0.45;
      pose.frontElbow = -0.4;
      pose.backShoulder = 0.75;
      pose.backElbow = -0.3;
      pose.frontHip = -0.2;
      pose.backHip = 0.35;
      break;
    }
    case 'knockdown': {
      pose.bodyRotation = -1.42;
      pose.hipOffsetY = 34;
      pose.torsoLean = 0.1;
      pose.frontShoulder = 0.5;
      pose.frontElbow = -0.3;
      pose.backShoulder = -0.3;
      pose.frontHip = 0.15;
      pose.frontKnee = 0.35;
      pose.backHip = -0.1;
      pose.backKnee = 0.25;
      break;
    }
    case 'victory': {
      const pulse = Math.sin(g * 0.1) * 0.06;
      pose.torsoLean = -0.05;
      pose.hipOffsetY = -2;
      pose.frontShoulder = -2.55 + pulse;
      pose.frontElbow = -0.25;
      pose.backShoulder = 0.35;
      pose.backElbow = -0.8;
      pose.frontHip = -0.22;
      pose.backHip = 0.25;
      pose.scarfLift = 0.4;
      break;
    }
    case 'defeat': {
      pose.torsoLean = 0.55;
      pose.hipOffsetY = 26;
      pose.headTilt = 0.4;
      pose.frontHip = -1.25;
      pose.frontKnee = 1.75;
      pose.backHip = 0.65;
      pose.backKnee = 1.65;
      pose.frontShoulder = 0.45;
      pose.frontElbow = -0.4;
      pose.backShoulder = 0.55;
      pose.backElbow = -0.35;
      break;
    }
    case 'idle':
    default: {
      const breathe = Math.sin(g * 0.11);
      pose.torsoLean = 0.08 + breathe * 0.02;
      pose.hipOffsetY = breathe * 2.2;
      pose.frontShoulder = -0.48 + breathe * 0.06;
      pose.frontElbow = -1.18;
      pose.backShoulder = 0.22 - breathe * 0.05;
      pose.backElbow = -1.08;
      pose.scarfLift = 0.08 + breathe * 0.05;
      break;
    }
  }
  return pose;
}

function lerpPose(curr, target, alpha) {
  const keys = Object.keys(target);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    curr[k] = lerp(curr[k] ?? target[k], target[k], alpha);
  }
  return curr;
}

/**
 * Draw a tapered anatomical/armored limb segment between (x1, y1) and (x2, y2).
 */
function drawLimbSegment(ctx, x1, y1, x2, y2, r1, r2, fill, stroke = '#070913') {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.arc(x2, y2, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.arc(x1, y1, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  // Subtle cel-shaded top rim highlight
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * (r1 * 0.65), y1 + ny * (r1 * 0.65));
  ctx.lineTo(x2 + nx * (r2 * 0.65), y2 + ny * (r2 * 0.65));
  ctx.stroke();
  ctx.restore();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.1;
    ctx.stroke();
  }
}

/**
 * Draw character-specific headgear & face (NO emoji faces!).
 */
function drawCharacterHead(ctx, vis, hx, hy, tilt, frame, reducedMotion) {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(tilt);

  if (vis.archetype === 'volt') {
    // Sleek cyber-helmet + spiky electric hair/crest + glowing visor
    ctx.fillStyle = vis.secondary;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();

    // Spiky electric crest
    ctx.fillStyle = vis.accent;
    ctx.beginPath();
    ctx.moveTo(-8, -8);
    ctx.lineTo(-14, -20);
    ctx.lineTo(-2, -13);
    ctx.lineTo(4, -23);
    ctx.lineTo(7, -11);
    ctx.lineTo(14, -14);
    ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill();

    // Angular speed visor
    ctx.fillStyle = vis.visor;
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.lineTo(13, -5);
    ctx.lineTo(10, 3);
    ctx.lineTo(-1, 3);
    ctx.closePath();
    ctx.fill();
  } else if (vis.archetype === 'bront') {
    // Heavy horned juggernaut helm + glowing slit visor
    ctx.fillStyle = vis.armor;
    ctx.beginPath();
    ctx.roundRect(-14, -13, 27, 25, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Twin forward horns
    ctx.fillStyle = vis.accent;
    ctx.beginPath();
    ctx.moveTo(4, -12);
    ctx.lineTo(16, -22);
    ctx.lineTo(11, -9);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-6, -12);
    ctx.lineTo(-14, -20);
    ctx.lineTo(-10, -8);
    ctx.closePath();
    ctx.fill();

    // Visor slit
    ctx.fillStyle = vis.visor;
    ctx.fillRect(0, -3, 12, 4);
  } else if (vis.archetype === 'nyx') {
    // Sleek assassin hood + glowing eyes/visor
    ctx.fillStyle = vis.secondary;
    ctx.beginPath();
    ctx.moveTo(-14, 10);
    ctx.quadraticCurveTo(-15, -14, 2, -15);
    ctx.lineTo(14, -6);
    ctx.lineTo(10, 10);
    ctx.closePath();
    ctx.fill();

    // Hood shadow trim
    ctx.strokeStyle = vis.primary;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Glowing crescent eye-slit
    ctx.fillStyle = vis.visor;
    ctx.beginPath();
    ctx.moveTo(2, -3);
    ctx.lineTo(11, -5);
    ctx.lineTo(9, 1);
    ctx.closePath();
    ctx.fill();
  } else {
    // Sola: Radiant solar crest + noble circlet
    ctx.fillStyle = vis.skin;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    // Hair / helm crown
    ctx.fillStyle = vis.secondary;
    ctx.beginPath();
    ctx.arc(-2, -2, 11.5, Math.PI * 0.75, Math.PI * 2.05);
    ctx.fill();

    // Radiant solar crest
    const pulse = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(frame * 0.14);
    ctx.fillStyle = vis.primary;
    ctx.beginPath();
    ctx.moveTo(-2, -11);
    ctx.lineTo(4, -24 * pulse);
    ctx.lineTo(9, -11);
    ctx.lineTo(16, -16 * pulse);
    ctx.lineTo(10, -4);
    ctx.closePath();
    ctx.fill();

    // Focused visor/eyes
    ctx.fillStyle = vis.accent;
    ctx.fillRect(2, -3, 8, 3);
  }

  ctx.restore();
}

/**
 * Draw character-specific weapon/gauntlet/cape accessories.
 */
function drawBackAccessory(ctx, vis, shoulderX, shoulderY, hipX, hipY, pose, frame, reducedMotion) {
  const wave = reducedMotion ? 0 : Math.sin(frame * 0.18) * 5;
  if (vis.archetype === 'volt') {
    // Flowing electric speed scarf
    ctx.save();
    ctx.fillStyle = vis.accent;
    ctx.beginPath();
    ctx.moveTo(shoulderX - 2, shoulderY - 6);
    const tailLen = 28 + pose.scarfLift * 24;
    ctx.quadraticCurveTo(
      shoulderX - tailLen * 0.55,
      shoulderY - 12 - pose.scarfLift * 14 + wave,
      shoulderX - tailLen,
      shoulderY - 2 - pose.scarfLift * 16 - wave
    );
    ctx.lineTo(shoulderX - tailLen + 6, shoulderY + 7 - pose.scarfLift * 12 - wave);
    ctx.quadraticCurveTo(shoulderX - tailLen * 0.4, shoulderY + 2 + wave * 0.5, shoulderX, shoulderY + 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (vis.archetype === 'nyx') {
    // Sleek hooded cloak
    ctx.save();
    ctx.fillStyle = vis.secondary;
    ctx.beginPath();
    ctx.moveTo(shoulderX - 4, shoulderY - 8);
    ctx.lineTo(hipX - 24 - pose.scarfLift * 18, hipY + 18 + wave * 0.6);
    ctx.lineTo(hipX - 4, hipY + 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = vis.primary;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  } else if (vis.archetype === 'sola') {
    // Flowing solar cape/ribbon
    ctx.save();
    const grad = ctx.createLinearGradient(shoulderX, shoulderY, hipX - 30, hipY + 20);
    grad.addColorStop(0, vis.primary);
    grad.addColorStop(1, '#ff4d6d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(shoulderX - 4, shoulderY - 6);
    ctx.quadraticCurveTo(
      hipX - 26 - pose.scarfLift * 18,
      shoulderY + 8 + wave,
      hipX - 32 - pose.scarfLift * 24,
      hipY + 20 - wave * 0.7
    );
    ctx.lineTo(hipX - 10, hipY + 16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawHandOrWeapon(ctx, vis, hx, hy, armAngle, stateName) {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(armAngle);

  if (vis.archetype === 'bront') {
    // Heavy power gauntlet
    ctx.fillStyle = vis.primary;
    ctx.beginPath();
    ctx.roundRect(-6, -7, 16, 14, 4);
    ctx.fill();
    ctx.fillStyle = vis.accent;
    ctx.fillRect(4, -5, 4, 10);
  } else if (vis.archetype === 'nyx') {
    // Glowing crescent blade
    ctx.fillStyle = vis.accent;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.quadraticCurveTo(16, -12, 22, 2);
    ctx.quadraticCurveTo(12, -2, 0, 3);
    ctx.closePath();
    ctx.fill();
  } else if (vis.archetype === 'sola') {
    // Energy gauntlet
    ctx.fillStyle = vis.primary;
    ctx.beginPath();
    ctx.roundRect(-4, -5, 13, 10, 3);
    ctx.fill();
    if (stateName === 'light' || stateName === 'heavy' || stateName === 'special' || stateName === 'ultimate') {
      ctx.fillStyle = vis.accent;
      ctx.beginPath();
      ctx.arc(8, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Volt: sleek electric glove
    ctx.fillStyle = vis.primary;
    ctx.beginPath();
    ctx.arc(2, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draw active attack slash/burst arc on attacking frames.
 */
function drawAttackArc(ctx, vis, stateName, stateFrame) {
  const isAttack =
    stateName === 'light' ||
    stateName === 'heavy' ||
    stateName === 'special' ||
    stateName === 'ultimate';
  if (!isAttack) return;

  const activeStart = stateName === 'heavy' ? 7 : stateName === 'ultimate' ? 12 : 3;
  const activeEnd = stateName === 'light' ? 10 : stateName === 'heavy' ? 17 : 20;
  if (stateFrame < activeStart || stateFrame > activeEnd) return;

  const progress = (stateFrame - activeStart) / Math.max(1, activeEnd - activeStart);
  const alpha = 1 - progress;
  const radius = stateName === 'light' ? 38 : stateName === 'heavy' ? 54 : 66;

  ctx.save();
  ctx.globalAlpha = alpha * 0.85;
  ctx.strokeStyle = vis.accent;
  ctx.lineWidth = stateName === 'light' ? 4 : 7;
  ctx.beginPath();
  ctx.arc(26, -48, radius, -0.75, 0.75);
  ctx.stroke();

  ctx.strokeStyle = vis.primary;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(30, -48, radius + 5, -0.55, 0.55);
  ctx.stroke();
  ctx.restore();
}

/**
 * Resolve fighter state fields flexibly across engine conventions.
 */
function extractFighters(state) {
  if (!state) return [];
  if (Array.isArray(state.fighters)) return state.fighters;
  if (Array.isArray(state.players)) return state.players;
  const list = [];
  if (state.p1) list.push(state.p1);
  if (state.p2) list.push(state.p2);
  return list;
}

function getFighterVisual(fighter, fightersMap) {
  const id = String(fighter?.id || fighter?.fighterId || fighter?.characterId || 'volt').toLowerCase();
  const base = FIGHTER_VISUALS[id] || FIGHTER_VISUALS.volt;
  let custom = null;
  if (fightersMap instanceof Map) {
    custom = fightersMap.get(id);
  } else if (fightersMap && typeof fightersMap === 'object') {
    custom = fightersMap[id];
  }
  if (!custom) return base;
  return {
    ...base,
    primary: custom.color || custom.primary || base.primary,
    accent: custom.accent || base.accent,
  };
}

function normalizeBox(box) {
  if (!box) return null;
  const x = box.x ?? box.left ?? 0;
  const y = box.y ?? box.top ?? 0;
  const w = box.w ?? box.width ?? 0;
  const h = box.h ?? box.height ?? 0;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/**
 * Create the Pocket Brawlers Canvas 2D fight renderer.
 * @param {HTMLCanvasElement} canvas
 * @param {Object} [options]
 */
export function createFightRenderer(canvas, options = {}) {
  const ctx = canvas?.getContext ? canvas.getContext('2d') : null;

  /** @type {Array<Object>} Capped particle pool (max 160) */
  const particles = [];
  /** @type {Array<Object>} Capped dash afterimages */
  const afterimages = [];
  /** @type {Map<string, Object>} Smooth pose interpolation state per fighter slot */
  const poseCache = new Map();
  /** @type {Map<string, string>} Previous fighter action state for transition FX */
  const prevStateCache = new Map();

  let shakeFrames = 0;
  let shakeIntensity = 0;
  let ultimateFlashFrames = 0;
  let ultimateDarkenFrames = 0;
  let koFlashFrames = 0;
  let koZoomFrames = 0;
  let koFocusX = STAGE_W * 0.5;
  let koFocusY = DEFAULT_FLOOR_Y - 50;

  function addParticle(p) {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    particles.push(p);
  }

  function spawnSparks(x, y, color, count, speed = 5, size = 3.5) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.5 + Math.random() * 0.9);
      addParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.2,
        size: size * (0.7 + Math.random() * 0.6),
        color,
        life: 14 + Math.floor(Math.random() * 10),
        maxLife: 24,
        gravity: 0.22,
      });
    }
  }

  function spawnDust(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      addParticle({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 24,
        y: y - 2,
        vx: (Math.random() - 0.5) * 2.8,
        vy: -0.6 - Math.random() * 1.4,
        size: 5 + Math.random() * 6,
        color: 'rgba(215, 225, 240, 0.55)',
        life: 16 + Math.floor(Math.random() * 8),
        maxLife: 24,
        gravity: -0.02,
      });
    }
  }

  function spawnBlockShield(x, y) {
    addParticle({
      kind: 'shield',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 28,
      color: '#38bdf8',
      life: 14,
      maxLife: 14,
      gravity: 0,
    });
    spawnSparks(x, y, '#7dd3fc', 7, 3.6, 2.5);
  }

  function spawnAfterimage(fighter, vis, pose) {
    if (afterimages.length >= MAX_AFTERIMAGES) {
      afterimages.shift();
    }
    afterimages.push({
      x: fighter.x ?? 0,
      y: fighter.y ?? DEFAULT_FLOOR_Y,
      facing: fighter.facing === -1 || fighter.facing === 'left' ? -1 : 1,
      color: vis.primary,
      pose: { ...pose },
      vis,
      life: 10,
      maxLife: 10,
    });
  }

  function triggerShake(intensity, frames) {
    if (intensity > shakeIntensity || shakeFrames <= 0) {
      shakeIntensity = intensity;
      shakeFrames = Math.max(shakeFrames, frames);
    }
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.life -= 1;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
    for (let i = afterimages.length - 1; i >= 0; i--) {
      afterimages[i].life -= 1;
      if (afterimages[i].life <= 0) {
        afterimages.splice(i, 1);
      }
    }
  }

  function drawParticles(c) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      c.save();
      c.globalAlpha = alpha;
      if (p.kind === 'shield') {
        const radius = p.size * (1 + (1 - alpha) * 0.45);
        c.strokeStyle = p.color;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(p.x, p.y, radius, -Math.PI * 0.45, Math.PI * 0.45);
        c.stroke();
        c.fillStyle = 'rgba(56, 189, 248, 0.2)';
        c.beginPath();
        c.arc(p.x, p.y, radius * 0.85, 0, Math.PI * 2);
        c.fill();
      } else if (p.kind === 'dust') {
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, p.size * (1.2 - alpha * 0.3), 0, Math.PI * 2);
        c.fill();
      } else {
        // Spark
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  }

function resolveFighterAction(fighter, globalFrame) {
  const raw = fighter?.state || fighter?.action || fighter?.moveState || 'idle';
  const moveId = fighter?.moveId || '';
  if (raw === 'attack') {
    let action = moveId || 'light';
    if (moveId === 'crouchLight') action = 'light';
    else if (moveId === 'crouchHeavy' || moveId === 'airAttack' || moveId === 'throw') action = 'heavy';
    return {
      action,
      stateFrame: fighter.moveTimer ?? fighter.stateFrame ?? 0,
    };
  }
  return {
    action: raw,
    stateFrame: fighter?.stateFrame ?? fighter?.actionFrame ?? fighter?.stunTimer ?? globalFrame ?? 0,
  };
}

function drawArticulatedFighter(c, fighter, vis, pose, frame, reducedMotion, isGhost = false) {
    const x = fighter.x ?? 0;
    const y = fighter.y ?? DEFAULT_FLOOR_Y;
    const facing = fighter.facing === -1 || fighter.facing === 'left' ? -1 : 1;
    const { action: stateName, stateFrame } = resolveFighterAction(fighter, frame);
    const modelScale = 1.26;

    c.save();
    c.translate(x, y);
    c.scale(facing * pose.scaleX * modelScale, pose.scaleY * modelScale);

    if (pose.bodyRotation) {
      c.translate(0, -14);
      c.rotate(pose.bodyRotation);
      c.translate(0, 14);
    }

    const bulk = vis.bulk;
    const hScale = vis.heightScale;
    const hipX = 0;
    const hipY = (-40 + pose.hipOffsetY) * hScale;

    // Torso vector
    const torsoLen = 30 * hScale;
    const shoulderX = hipX + Math.sin(pose.torsoLean) * torsoLen;
    const shoulderY = hipY - Math.cos(pose.torsoLean) * torsoLen;
    const headX = shoulderX + Math.sin(pose.torsoLean * 0.7) * 14 * hScale;
    const headY = shoulderY - Math.cos(pose.torsoLean * 0.7) * 14 * hScale;

    // Limb lengths
    const thighLen = 21 * hScale;
    const shinLen = 20 * hScale;
    const upperArmLen = 17 * hScale;
    const foreArmLen = 16 * hScale;

    // Back leg
    const bKneeX = hipX + Math.sin(pose.backHip) * thighLen;
    const bKneeY = hipY + Math.cos(pose.backHip) * thighLen;
    const bFootX = bKneeX + Math.sin(pose.backHip - pose.backKnee) * shinLen;
    const bFootY = bKneeY + Math.cos(pose.backHip - pose.backKnee) * shinLen;

    // Front leg
    const fKneeX = hipX + Math.sin(pose.frontHip) * thighLen;
    const fKneeY = hipY + Math.cos(pose.frontHip) * thighLen;
    const fFootX = fKneeX + Math.sin(pose.frontHip - pose.frontKnee) * shinLen;
    const fFootY = fKneeY + Math.cos(pose.frontHip - pose.frontKnee) * shinLen;

    // Back arm
    const bElbowX = shoulderX + Math.sin(pose.backShoulder) * upperArmLen;
    const bElbowY = shoulderY + Math.cos(pose.backShoulder) * upperArmLen;
    const bHandX = bElbowX + Math.sin(pose.backShoulder + pose.backElbow) * foreArmLen;
    const bHandY = bElbowY + Math.cos(pose.backShoulder + pose.backElbow) * foreArmLen;

    // Front arm
    const fElbowX = shoulderX + Math.sin(pose.frontShoulder) * upperArmLen;
    const fElbowY = shoulderY + Math.cos(pose.frontShoulder) * upperArmLen;
    const fHandX = fElbowX + Math.sin(pose.frontShoulder + pose.frontElbow) * foreArmLen;
    const fHandY = fElbowY + Math.cos(pose.frontShoulder + pose.frontElbow) * foreArmLen;

    if (!isGhost) {
      // Character aura for Volt / Sola / Ultimate
      if (vis.archetype === 'volt' || stateName === 'ultimate' || stateName === 'special') {
        const auraR = (stateName === 'ultimate' ? 54 : 38) + (reducedMotion ? 0 : Math.sin(frame * 0.25) * 4);
        const auraGrad = c.createRadialGradient(0, -45, 6, 0, -45, auraR);
        auraGrad.addColorStop(0, vis.aura);
        auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = auraGrad;
        c.beginPath();
        c.arc(0, -45, auraR, 0, Math.PI * 2);
        c.fill();
      }
      drawBackAccessory(c, vis, shoulderX, shoulderY, hipX, hipY, pose, frame, reducedMotion);
    }

    // Hit flash tint
    const hitFlashing = !isGhost && (fighter.hitFlash > 0 || (stateName === 'hitstun' && stateFrame % 4 < 2));
    const limbFill = hitFlashing ? '#ffffff' : vis.secondary;
    const armorFill = hitFlashing ? '#ffffff' : vis.armor;
    const primaryFill = hitFlashing ? '#ffffff' : vis.primary;

    // Back leg + boot
    drawLimbSegment(c, hipX - 2, hipY, bKneeX, bKneeY, 6 * bulk, 5 * bulk, limbFill);
    drawLimbSegment(c, bKneeX, bKneeY, bFootX, bFootY, 5 * bulk, 4.2 * bulk, armorFill);

    // Back arm
    drawLimbSegment(c, shoulderX - 2, shoulderY, bElbowX, bElbowY, 4.8 * bulk, 4 * bulk, limbFill);
    drawLimbSegment(c, bElbowX, bElbowY, bHandX, bHandY, 4 * bulk, 3.5 * bulk, armorFill);

    // Torso & chest armor
    drawLimbSegment(c, hipX, hipY, shoulderX, shoulderY, 8.5 * bulk, 11.5 * bulk, armorFill);
    // Chest core accent
    c.fillStyle = primaryFill;
    c.beginPath();
    c.arc((hipX + shoulderX) * 0.5 + 3, (hipY + shoulderY) * 0.5 - 2, 4.2 * bulk, 0, Math.PI * 2);
    c.fill();

    // Bront massive armored pauldrons
    if (vis.archetype === 'bront') {
      c.fillStyle = primaryFill;
      c.beginPath();
      c.arc(shoulderX + 2, shoulderY - 3, 11.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.45)';
      c.lineWidth = 1.5;
      c.stroke();
    }

    // Front leg + boot
    drawLimbSegment(c, hipX + 2, hipY, fKneeX, fKneeY, 6.4 * bulk, 5.2 * bulk, armorFill);
    drawLimbSegment(c, fKneeX, fKneeY, fFootX, fFootY, 5.2 * bulk, 4.5 * bulk, primaryFill);

    // Head / Helmet / Hood
    if (!isGhost) {
      drawCharacterHead(c, vis, headX, headY, pose.headTilt + pose.torsoLean * 0.4, frame, reducedMotion);
    } else {
      c.fillStyle = primaryFill;
      c.beginPath();
      c.arc(headX, headY, 11, 0, Math.PI * 2);
      c.fill();
    }

    // Front arm & weapon/gauntlet
    drawLimbSegment(c, shoulderX + 2, shoulderY, fElbowX, fElbowY, 5 * bulk, 4.2 * bulk, armorFill);
    drawLimbSegment(c, fElbowX, fElbowY, fHandX, fHandY, 4.2 * bulk, 3.8 * bulk, primaryFill);
    if (!isGhost) {
      drawHandOrWeapon(c, vis, fHandX, fHandY, -(pose.frontShoulder + pose.frontElbow), stateName);
      drawAttackArc(c, vis, stateName, stateFrame);
    }

    c.restore();
  }

  function drawProjectiles(c, projectiles, frame, reducedMotion) {
    if (!Array.isArray(projectiles)) return;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const px = p.x ?? 0;
      const py = p.y ?? DEFAULT_FLOOR_Y - 50;
      const r = p.radius ?? 14;
      const vx = p.vx ?? 0;
      const dir = vx >= 0 ? -1 : 1;

      c.save();
      // Glowing solar trail
      const trailLen = 38;
      const grad = c.createLinearGradient(px, py, px + dir * trailLen, py);
      grad.addColorStop(0, p.color || '#ffb703');
      grad.addColorStop(1, 'rgba(255, 100, 0, 0)');
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(px, py - r * 0.9);
      c.lineTo(px + dir * trailLen, py);
      c.lineTo(px, py + r * 0.9);
      c.closePath();
      c.fill();

      // Core orb
      const pulse = reducedMotion ? 1 : 1 + 0.12 * Math.sin(frame * 0.4 + i);
      c.fillStyle = p.color || '#ffb703';
      c.beginPath();
      c.arc(px, py, r * pulse, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = '#fff9d6';
      c.beginPath();
      c.arc(px, py, r * 0.52, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  function drawHitboxesOverlay(c, fighters, projectiles) {
    c.save();
    c.lineWidth = 2;
    c.font = 'bold 10px monospace';

    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i];
      if (!f) continue;

      // Hurtbox (green)
      const hurt = normalizeBox(f.hurtbox) || {
        x: (f.x ?? 0) - 24,
        y: (f.y ?? DEFAULT_FLOOR_Y) - 92,
        w: 48,
        h: 92,
      };
      c.fillStyle = 'rgba(34, 197, 94, 0.2)';
      c.strokeStyle = '#22c55e';
      c.fillRect(hurt.x, hurt.y, hurt.w, hurt.h);
      c.strokeRect(hurt.x, hurt.y, hurt.w, hurt.h);

      // Active Hitbox(es) (red)
      const boxes = [];
      if (Array.isArray(f.hitboxes)) {
        for (let j = 0; j < f.hitboxes.length; j++) boxes.push(f.hitboxes[j]);
      } else if (f.activeHitbox || f.hitbox) {
        boxes.push(f.activeHitbox || f.hitbox);
      }

      for (let j = 0; j < boxes.length; j++) {
        const hb = normalizeBox(boxes[j]);
        if (!hb) continue;
        c.fillStyle = 'rgba(239, 68, 68, 0.28)';
        c.strokeStyle = '#ef4444';
        c.fillRect(hb.x, hb.y, hb.w, hb.h);
        c.strokeRect(hb.x, hb.y, hb.w, hb.h);
      }
    }

    if (Array.isArray(projectiles)) {
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        const hb = normalizeBox(p.hitbox) || {
          x: (p.x ?? 0) - (p.radius ?? 14),
          y: (p.y ?? 0) - (p.radius ?? 14),
          w: (p.radius ?? 14) * 2,
          h: (p.radius ?? 14) * 2,
        };
        c.fillStyle = 'rgba(239, 68, 68, 0.28)';
        c.strokeStyle = '#ef4444';
        c.fillRect(hb.x, hb.y, hb.w, hb.h);
        c.strokeRect(hb.x, hb.y, hb.w, hb.h);
      }
    }

    c.restore();
  }

  return {
    /**
     * Trigger visual particles & camera FX from combat events.
     * @param {Array<Object>} events
     * @param {Object} [state]
     */
    spawnEventFX(events, state) {
      if (!Array.isArray(events) || events.length === 0) return;
      const fighters = extractFighters(state);

      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev) continue;
        const type = String(ev.type || ev.kind || '').toLowerCase();
        const ex = ev.x ?? STAGE_W * 0.5;
        const ey = ev.y ?? DEFAULT_FLOOR_Y - 56;

        if (type === 'hit' || type === 'attack_hit' || type === 'damage' || type === 'projectile_hit') {
          const moveType = String(ev.moveType || ev.attackType || '').toLowerCase();
          const isHeavy = moveType === 'heavy' || moveType === 'special' || moveType === 'ultimate' || (ev.damage ?? 0) >= 14;
          const sparkColor = moveType === 'ultimate' ? '#fff066' : isHeavy ? '#ff8c24' : '#38bdf8';
          spawnSparks(ex, ey, sparkColor, isHeavy ? 16 : 9, isHeavy ? 6.5 : 4.5, isHeavy ? 4.2 : 3);
          triggerShake(isHeavy ? 8 : 3.5, isHeavy ? 10 : 5);
        } else if (type === 'block' || type === 'blocked' || type === 'guard') {
          spawnBlockShield(ex, ey);
          triggerShake(2.5, 4);
        } else if (type === 'dash') {
          spawnDust(ex, ev.y ?? DEFAULT_FLOOR_Y, 5);
        } else if (type === 'jump' || type === 'land') {
          spawnDust(ex, ev.y ?? DEFAULT_FLOOR_Y, 7);
        } else if (type === 'ultimate' || type === 'ult' || type === 'super') {
          ultimateDarkenFrames = 28;
          ultimateFlashFrames = 12;
          spawnSparks(ex, ey, '#ffe066', 24, 8, 4.8);
          triggerShake(11, 14);
        } else if (type === 'special') {
          spawnSparks(ex, ey, '#38bdf8', 12, 5.5, 3.6);
          triggerShake(4, 6);
        } else if (type === 'ko') {
          koFlashFrames = 14;
          koZoomFrames = 48;
          koFocusX = ev.x ?? fighters[1]?.x ?? STAGE_W * 0.5;
          koFocusY = ev.y ?? DEFAULT_FLOOR_Y - 56;
          spawnSparks(koFocusX, koFocusY, '#ff4d6d', 24, 8, 5);
          triggerShake(12, 16);
        } else if (type === 'clash') {
          spawnSparks(ex, ey, '#ffffff', 16, 6, 4);
          triggerShake(6, 8);
        }
      }
    },

    /**
     * Render the full stage, articulated fighters, projectiles, VFX, and optional debug overlay.
     * @param {Object} state
     * @param {Map|Object} fightersMap
     * @param {Object|string} arenaOrId
     * @param {Object} [viewOpts]
     */
    render(state, fightersMap, arenaOrId, viewOpts = {}) {
      if (!ctx || !canvas) return;
      const arena = typeof arenaOrId === 'string' ? getArena(arenaOrId) : arenaOrId || getArena('neon-rooftop');
      const frame = state?.frame ?? 0;
      const cameraX = state?.cameraX ?? 0;
      const reducedMotion = Boolean(viewOpts.reducedMotion ?? options.reducedMotion);
      const showHitboxes = Boolean(viewOpts.showHitboxes ?? options.showHitboxes);
      const cameraShakeEnabled = (viewOpts.cameraShakeEnabled ?? options.cameraShakeEnabled ?? true) && !reducedMotion;

      updateParticles();

      // Sync state-driven freeze/KO effects if provided directly on state
      if ((state?.ultimateFreeze ?? state?.superFreeze ?? 0) > 0) {
        ultimateDarkenFrames = Math.max(ultimateDarkenFrames, 4);
      }
      if (state?.phase === 'ko' || (state?.koSlowMo ?? 0) > 0) {
        koZoomFrames = Math.max(koZoomFrames, 2);
      }

      ctx.save();
      // Scale logical 960x540 stage to physical canvas dimensions
      const scaleX = canvas.width / STAGE_W;
      const scaleY = canvas.height / STAGE_H;
      ctx.scale(scaleX, scaleY);

      // Camera shake & KO zoom transform
      let offsetX = 0;
      let offsetY = 0;
      if (cameraShakeEnabled && shakeFrames > 0) {
        offsetX = (Math.random() - 0.5) * shakeIntensity * 2;
        offsetY = (Math.random() - 0.5) * shakeIntensity * 2;
        shakeFrames -= 1;
        shakeIntensity *= 0.88;
      } else {
        shakeFrames = 0;
      }

      if (koZoomFrames > 0 && !reducedMotion) {
        const zoom = 1 + 0.12 * Math.min(1, koZoomFrames / 24);
        ctx.translate(koFocusX, koFocusY);
        ctx.scale(zoom, zoom);
        ctx.translate(-koFocusX, -koFocusY);
        koZoomFrames -= 1;
      }
      ctx.translate(offsetX, offsetY);

      // 1. Arena background & floor
      renderArena(ctx, arena, frame, cameraX, reducedMotion);

      // 2. Ultimate cinematic darken backdrop
      if (ultimateDarkenFrames > 0) {
        const alpha = Math.min(0.68, (ultimateDarkenFrames / 26) * 0.72);
        ctx.fillStyle = `rgba(4, 6, 18, ${alpha})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        ultimateDarkenFrames -= 1;
      }

      const fighters = extractFighters(state);
      const floorY = arena.floorY ?? DEFAULT_FLOOR_Y;

      // 3. Ground shadows
      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        if (!f) continue;
        const fx = f.x ?? STAGE_W * 0.5;
        const fy = f.y ?? floorY;
        const airDist = Math.max(0, floorY - fy);
        const shadowScale = clamp(1 - airDist / 240, 0.35, 1);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * shadowScale})`;
        ctx.beginPath();
        ctx.ellipse(fx, floorY + 3, 28 * shadowScale, 7 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Dash afterimages
      for (let i = 0; i < afterimages.length; i++) {
        const ghost = afterimages[i];
        ctx.save();
        ctx.globalAlpha = (ghost.life / ghost.maxLife) * 0.32;
        drawArticulatedFighter(ctx, ghost, ghost.vis, ghost.pose, frame, reducedMotion, true);
        ctx.restore();
      }

      // 5. Articulated fighters
      for (let i = 0; i < fighters.length; i++) {
        const f = fighters[i];
        if (!f) continue;
        const slotKey = String(f.slot ?? f.player ?? f.playerIndex ?? i);
        const vis = getFighterVisual(f, fightersMap);
        const { action } = resolveFighterAction(f, frame);

        const targetPose = computeTargetPose(action, resolveFighterAction(f, frame).stateFrame, frame);
        let currPose = poseCache.get(slotKey);
        if (!currPose) {
          currPose = { ...targetPose };
          poseCache.set(slotKey, currPose);
        } else {
          lerpPose(currPose, targetPose, reducedMotion ? 1 : 0.38);
        }

        // Spawn dash afterimages & jump/land dust on state transitions
        const prevAction = prevStateCache.get(slotKey);
        if (action === 'dash' && frame % 3 === 0 && !reducedMotion) {
          spawnAfterimage(f, vis, currPose);
        }
        if (prevAction && prevAction !== action) {
          if (action === 'jump' || (prevAction === 'jump' && action === 'idle')) {
            spawnDust(f.x ?? 0, floorY, 6);
          }
        }
        prevStateCache.set(slotKey, action);

        drawArticulatedFighter(ctx, f, vis, currPose, frame, reducedMotion, false);
      }

      // 6. Projectiles
      drawProjectiles(ctx, state?.projectiles, frame, reducedMotion);

      // 7. Particles & block shields
      drawParticles(ctx);

      // 8. Hitbox / Hurtbox debug overlay
      if (showHitboxes) {
        drawHitboxesOverlay(ctx, fighters, state?.projectiles);
      }

      // 9. Ultimate & KO screen flashes
      if (ultimateFlashFrames > 0 && !reducedMotion) {
        ctx.fillStyle = `rgba(255, 250, 210, ${(ultimateFlashFrames / 10) * 0.45})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        ultimateFlashFrames -= 1;
      }
      if (koFlashFrames > 0 && !reducedMotion) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(koFlashFrames / 14) * 0.55})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        koFlashFrames -= 1;
      }

      // 10. Dramatic On-Canvas Arcade Callouts (ROUND / FIGHT / KO / TIME OVER)
      const phase = state?.phase || '';
      if (phase === 'intro' || phase === 'ko' || phase === 'round_over') {
        ctx.save();
        let bannerText = '';
        let subText = '';
        let fillCol = '#fde047';
        if (phase === 'intro') {
          const t = state.phaseTimer ?? 0;
          if (t < 42) {
            bannerText = `ROUND ${state.roundNumber || 1}`;
            subText = 'GET READY';
            fillCol = '#38bdf8';
          } else {
            bannerText = 'FIGHT!';
            fillCol = '#fde047';
          }
        } else if (phase === 'ko') {
          bannerText = 'K.O.!';
          subText = 'FINISHING BLOW';
          fillCol = '#ff2e63';
        } else if (phase === 'round_over') {
          if (state.roundWinner === 0) {
            bannerText = 'DRAW';
            fillCol = '#94a3b8';
          } else {
            bannerText = (state.roundReason === 'time') ? 'TIME OVER' : 'ROUND CLEAR';
            fillCol = '#fde047';
          }
        }
        if (bannerText) {
          ctx.translate(STAGE_W * 0.5, STAGE_H * 0.42);
          ctx.transform(1, 0, -0.14, 1, 0, 0);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '900 72px Fredoka, system-ui, sans-serif';
          ctx.lineWidth = 10;
          ctx.strokeStyle = '#070913';
          ctx.strokeText(bannerText, 0, 0);
          const g = ctx.createLinearGradient(0, -36, 0, 36);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.45, fillCol);
          g.addColorStop(1, '#f97316');
          ctx.fillStyle = g;
          ctx.fillText(bannerText, 0, 0);
          if (subText) {
            ctx.font = '800 18px Fredoka, system-ui, sans-serif';
            ctx.lineWidth = 5;
            ctx.strokeText(subText, 0, -52);
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(subText, 0, -52);
          }
        }
        ctx.restore();
      }

      ctx.restore();
    },

    /**
     * Clear pooled particles, afterimages, and pose interpolation caches.
     */
    reset() {
      particles.length = 0;
      afterimages.length = 0;
      poseCache.clear();
      prevStateCache.clear();
      shakeFrames = 0;
      shakeIntensity = 0;
      ultimateFlashFrames = 0;
      ultimateDarkenFrames = 0;
      koFlashFrames = 0;
      koZoomFrames = 0;
    },

    /**
     * Clean up renderer state.
     */
    destroy() {
      this.reset();
    },
  };
}
