/**
 * Drift Dash — Pure ES Module Race Engine
 * Zero DOM/window dependencies; runs in both browser and Node.js.
 *
 * @module drift-dash/engine
 */

/**
 * 4 colorful miniature car themes for racers.
 * @type {Array<{id: string, name: string, color: string, accent: string, stripe: string}>}
 */
export const CAR_PALETTE = [
  { id: 'blaze', name: 'Blaze Red', color: '#ef4444', accent: '#fde047', stripe: '#ffffff' },
  { id: 'azure', name: 'Azure Bolt', color: '#3b82f6', accent: '#38bdf8', stripe: '#f8fafc' },
  { id: 'emerald', name: 'Emerald Viper', color: '#10b981', accent: '#a3e635', stripe: '#ecfdf5' },
  { id: 'solar', name: 'Solar Flare', color: '#f59e0b', accent: '#f43f5e', stripe: '#fffbeb' }
];

const NUM_CHECKPOINTS = 8;
const TARGET_SAMPLES = 140;
const CAR_RADIUS = 14;

/**
 * Normalize an angle in radians to [-PI, PI].
 * @param {number} angle
 * @returns {number}
 */
function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Evaluate a closed Catmull-Rom spline segment between p1 and p2.
 * @param {{x: number, y: number}} p0
 * @param {{x: number, y: number}} p1
 * @param {{x: number, y: number}} p2
 * @param {{x: number, y: number}} p3
 * @param {number} t - Parameter in [0, 1]
 * @returns {{x: number, y: number}}
 */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
  };
}

/**
 * Build smooth closed-loop track geometry, evenly-spaced samples, and 8 checkpoints.
 * @param {{waypoints: Array<{x: number, y: number}>, roadWidth?: number, laps?: number}} track
 * @returns {{
 *   samples: Array<{x: number, y: number, tx: number, ty: number, nx: number, ny: number, dist: number}>,
 *   totalLength: number,
 *   roadWidth: number,
 *   checkpoints: Array<{index: number, sampleIdx: number, x: number, y: number, nx: number, ny: number, radius: number}>
 * }}
 */
export function buildTrackGeometry(track) {
  const waypoints = track?.waypoints || [];
  const roadWidth = track?.roadWidth || 120;
  const n = waypoints.length;

  if (n < 3) {
    throw new Error('Track must have at least 3 waypoints');
  }

  // Dense sampling along Catmull-Rom closed loop
  const subsPerSeg = 32;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = waypoints[(i - 1 + n) % n];
    const p1 = waypoints[i];
    const p2 = waypoints[(i + 1) % n];
    const p3 = waypoints[(i + 2) % n];
    for (let s = 0; s < subsPerSeg; s++) {
      dense.push(catmullRom(p0, p1, p2, p3, s / subsPerSeg));
    }
  }

  // Compute cumulative arc length
  const cumDist = [0];
  let totalLength = 0;
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    totalLength += Math.hypot(b.x - a.x, b.y - a.y);
    cumDist.push(totalLength);
  }

  // Resample evenly to TARGET_SAMPLES points
  const samples = [];
  let denseIdx = 0;
  for (let k = 0; k < TARGET_SAMPLES; k++) {
    const targetDist = (k / TARGET_SAMPLES) * totalLength;
    while (denseIdx < dense.length - 1 && cumDist[denseIdx + 1] < targetDist) {
      denseIdx++;
    }
    const d0 = cumDist[denseIdx];
    const d1 = cumDist[denseIdx + 1];
    const frac = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0;
    const a = dense[denseIdx];
    const b = dense[(denseIdx + 1) % dense.length];
    samples.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      tx: 1,
      ty: 0,
      nx: 0,
      ny: 1,
      dist: targetDist
    });
  }

  // Compute tangents and normals
  const count = samples.length;
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    samples[i].tx = tx;
    samples[i].ty = ty;
    samples[i].nx = -ty;
    samples[i].ny = tx;
  }

  // 8 evenly-spaced checkpoints; checkpoint 0 is start/finish line
  const checkpoints = [];
  const cpRadius = Math.max(48, roadWidth * 0.65);
  for (let c = 0; c < NUM_CHECKPOINTS; c++) {
    const sampleIdx = Math.floor((c / NUM_CHECKPOINTS) * count) % count;
    const s = samples[sampleIdx];
    checkpoints.push({
      index: c,
      sampleIdx,
      x: s.x,
      y: s.y,
      nx: s.nx,
      ny: s.ny,
      radius: cpRadius
    });
  }

  return {
    samples,
    totalLength,
    roadWidth,
    checkpoints
  };
}

/**
 * Sample track position & frame at an arbitrary arc-length distance.
 * @param {ReturnType<typeof buildTrackGeometry>} geom
 * @param {number} dist
 * @returns {{x: number, y: number, tx: number, ty: number, nx: number, ny: number}}
 */
function sampleAtDist(geom, dist) {
  const { samples, totalLength } = geom;
  const count = samples.length;
  const wrapped = ((dist % totalLength) + totalLength) % totalLength;
  const exactIdx = (wrapped / totalLength) * count;
  const i0 = Math.floor(exactIdx) % count;
  const i1 = (i0 + 1) % count;
  const frac = exactIdx - Math.floor(exactIdx);
  const a = samples[i0];
  const b = samples[i1];
  const tx = a.tx + (b.tx - a.tx) * frac;
  const ty = a.ty + (b.ty - a.ty) * frac;
  const tLen = Math.hypot(tx, ty) || 1;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    tx: tx / tLen,
    ty: ty / tLen,
    nx: -ty / tLen,
    ny: tx / tLen
  };
}

/**
 * Project a world coordinate (x, y) onto the closed track spline.
 * @param {ReturnType<typeof buildTrackGeometry>} geom
 * @param {number} x
 * @param {number} y
 * @returns {{
 *   sampleIdx: number,
 *   distAlong: number,
 *   progress: number,
 *   lateralDist: number,
 *   closestX: number,
 *   closestY: number,
 *   tx: number,
 *   ty: number
 * }}
 */
export function projectToTrack(geom, x, y) {
  const { samples, totalLength } = geom;
  const count = samples.length;
  let bestDistSq = Infinity;
  let bestIdx = 0;
  let bestT = 0;
  let bestX = samples[0].x;
  let bestY = samples[0].y;

  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLenSq = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / abLenSq));
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const dx = x - px;
    const dy = y - py;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
      bestT = t;
      bestX = px;
      bestY = py;
    }
  }

  const s0 = samples[bestIdx];
  const s1 = samples[(bestIdx + 1) % count];
  const segLen = Math.hypot(s1.x - s0.x, s1.y - s0.y);
  const distAlong = (s0.dist + segLen * bestT) % totalLength;

  const tx = s0.tx + (s1.tx - s0.tx) * bestT;
  const ty = s0.ty + (s1.ty - s0.ty) * bestT;
  const tLen = Math.hypot(tx, ty) || 1;
  const utx = tx / tLen;
  const uty = ty / tLen;
  const unx = -uty;
  const uny = utx;

  const lateralDist = (x - bestX) * unx + (y - bestY) * uny;

  return {
    sampleIdx: bestIdx,
    distAlong,
    progress: distAlong / totalLength,
    lateralDist,
    closestX: bestX,
    closestY: bestY,
    tx: utx,
    ty: uty
  };
}

/**
 * Resolve world coordinates for a track feature defined with either (x, y) or (progress, lateral).
 * @param {object} item
 * @param {ReturnType<typeof buildTrackGeometry>} geom
 * @returns {{x: number, y: number}}
 */
function resolveTrackPos(item, geom) {
  if (typeof item.x === 'number' && typeof item.y === 'number') {
    return { x: item.x, y: item.y };
  }
  const prog = typeof item.progress === 'number' ? item.progress : 0;
  const lat = typeof item.lateral === 'number' ? item.lateral : 0;
  const frame = sampleAtDist(geom, prog * geom.totalLength);
  return {
    x: frame.x + frame.nx * lat,
    y: frame.y + frame.ny * lat
  };
}

/**
 * Create initial race state with cars placed on a staggered 2-column starting grid behind checkpoint 0.
 * @param {object} params
 * @param {object} params.track
 * @param {ReturnType<typeof buildTrackGeometry>} params.geom
 * @param {Array<{id: string, name: string, avatar?: string, color?: string, isAI?: boolean, seat?: number}>} params.racers
 * @param {string} [params.mode='quick']
 * @param {number} [params.totalLaps]
 * @returns {object}
 */
export function createRaceState({ track, geom, racers, mode = 'quick', totalLaps }) {
  const laps = totalLaps || track?.laps || 3;
  const roadWidth = geom.roadWidth || track?.roadWidth || 120;

  const cars = racers.map((racer, idx) => {
    const row = Math.floor(idx / 2);
    const col = idx % 2 === 0 ? -1 : 1;
    const distBehind = 38 + row * 48 + (col > 0 ? 18 : 0);
    const lateralOffset = col * (roadWidth * 0.2);
    const frame = sampleAtDist(geom, geom.totalLength - distBehind);

    return {
      id: racer.id,
      seat: racer.seat ?? idx,
      name: racer.name || `Racer ${idx + 1}`,
      avatar: racer.avatar || '🏎️',
      color: racer.color || CAR_PALETTE[idx % CAR_PALETTE.length].color,
      isAI: Boolean(racer.isAI),
      x: frame.x + frame.nx * lateralOffset,
      y: frame.y + frame.ny * lateralOffset,
      vx: 0,
      vy: 0,
      angle: Math.atan2(frame.ty, frame.tx),
      speed: 0,
      steerAngle: 0,
      lap: 1,
      nextCheckpoint: 1,
      checkpointsPassed: 0,
      totalProgress: 0,
      lapStartMs: 0,
      lapTimes: [],
      bestLapMs: null,
      finished: false,
      finishTimeMs: null,
      nitro: 65,
      nitroActive: false,
      drifting: false,
      driftCharge: 0,
      driftDir: 0,
      shieldMs: 0,
      boostMs: 0,
      spinMs: 0,
      distance: 0,
      nitroUsedCount: 0,
      lastInputSeq: -1
    };
  });

  const rawPickups = Array.isArray(track?.pickups) ? track.pickups : [];
  const pickups = rawPickups.map((p, idx) => {
    const pos = resolveTrackPos(p, geom);
    return {
      id: p.id || `pickup-${idx}`,
      type: p.type || 'nitro',
      x: pos.x,
      y: pos.y,
      radius: p.radius || 20,
      active: true,
      respawnMs: 0
    };
  });

  return {
    trackId: track?.id || 'track',
    mode,
    totalLaps: laps,
    phase: 'countdown',
    countdownMs: 3200,
    _lastCountdownVal: 4,
    raceTimeMs: 0,
    cars,
    pickups,
    finishOrder: [],
    standings: cars.map((c) => c.id)
  };
}

/**
 * Compute smart AI driving input for an AI-controlled car.
 * Looks ahead along track samples, avoids obstacles, brakes/drifts on sharp turns, and uses nitro on straights.
 * @param {object} car
 * @param {object} track
 * @param {ReturnType<typeof buildTrackGeometry>} geom
 * @param {Array<object>} cars
 * @returns {{accel: boolean, brake: boolean, steer: number, nitro: boolean, drift: boolean}}
 */
export function computeAIInput(car, track, geom, cars) {
  const { samples, totalLength, roadWidth } = geom;
  const count = samples.length;
  const proj = projectToTrack(geom, car.x, car.y);

  // Lookahead distance scales with speed
  const lookAheadDist = 95 + Math.max(0, car.speed) * 0.28;
  const sampleStep = Math.max(3, Math.round((lookAheadDist / totalLength) * count));
  const targetIdx = (proj.sampleIdx + sampleStep) % count;
  const targetSample = samples[targetIdx];

  // Lateral avoidance of nearby obstacles and cars ahead
  let desiredLateral = 0;
  const obstacles = Array.isArray(track?.obstacles) ? track.obstacles : [];
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const pos = resolveTrackPos(obs, geom);
    const dx = pos.x - car.x;
    const dy = pos.y - car.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 170) {
      const fwdDot = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
      if (fwdDot > 0) {
        const obsProj = projectToTrack(geom, pos.x, pos.y);
        const avoidSign = obsProj.lateralDist >= 0 ? -1 : 1;
        desiredLateral = avoidSign * roadWidth * 0.28;
        break;
      }
    }
  }

  // Slight lateral offset to pass slower cars directly ahead
  if (desiredLateral === 0 && Array.isArray(cars)) {
    for (let i = 0; i < cars.length; i++) {
      const other = cars[i];
      if (other.id === car.id) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 75) {
        const fwdDot = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
        if (fwdDot > 10 && other.speed <= car.speed + 20) {
          const otherProj = projectToTrack(geom, other.x, other.y);
          desiredLateral = (otherProj.lateralDist >= 0 ? -1 : 1) * roadWidth * 0.24;
          break;
        }
      }
    }
  }

  const targetX = targetSample.x + targetSample.nx * desiredLateral;
  const targetY = targetSample.y + targetSample.ny * desiredLateral;
  const desiredAngle = Math.atan2(targetY - car.y, targetX - car.x);
  const angleDiff = normalizeAngle(desiredAngle - car.angle);

  const steer = Math.max(-1, Math.min(1, angleDiff / 0.55));

  // Look further ahead to detect sharp corners
  const farIdx = (proj.sampleIdx + Math.round(sampleStep * 1.6)) % count;
  const farSample = samples[farIdx];
  const curAngle = Math.atan2(samples[proj.sampleIdx].ty, samples[proj.sampleIdx].tx);
  const farAngle = Math.atan2(farSample.ty, farSample.tx);
  const turnAngle = Math.abs(normalizeAngle(farAngle - curAngle));

  const sharpTurn = turnAngle > 0.55;
  const brake = sharpTurn && car.speed > 270;
  const accel = !brake;
  const drift = Math.abs(steer) > 0.65 && car.speed > 235 && turnAngle > 0.42;
  const nitro = car.nitro > 40 && turnAngle < 0.22 && Math.abs(angleDiff) < 0.25 && !brake;

  return { accel, brake, steer, nitro, drift };
}

/**
 * Check whether a car has passed its next sequential checkpoint.
 * Prevents skipping checkpoints or reverse-crossing the start/finish line.
 * @param {object} car
 * @param {{index: number, sampleIdx: number, x: number, y: number, radius: number}} cp
 * @param {ReturnType<typeof projectToTrack>} proj
 * @param {ReturnType<typeof buildTrackGeometry>} geom
 * @returns {boolean}
 */
function hasPassedCheckpoint(car, cp, proj, geom) {
  const distToCp = Math.hypot(car.x - cp.x, car.y - cp.y);
  if (distToCp <= cp.radius) {
    return true;
  }

  const count = geom.samples.length;
  const halfRoad = (geom.roadWidth || 120) * 0.85;
  if (Math.abs(proj.lateralDist) > halfRoad) {
    return false;
  }

  let delta = proj.sampleIdx - cp.sampleIdx;
  if (delta > count / 2) delta -= count;
  if (delta < -count / 2) delta += count;

  return delta >= 0 && delta <= 6;
}

/**
 * Advance the race simulation by dtMs milliseconds.
 * Mutates `state` in place and appends race events to `eventsOut`.
 *
 * @param {object} state
 * @param {Record<string, {accel?: boolean, brake?: boolean, steer?: number, nitro?: boolean, drift?: boolean, seq?: number}>} inputsByCarId
 * @param {object} track
 * @param {ReturnType<typeof buildTrackGeometry>} geom
 * @param {number} dtMs
 * @param {Array<object>} [eventsOut=[]]
 * @returns {object}
 */
export function stepRace(state, inputsByCarId, track, geom, dtMs, eventsOut = []) {
  if (!state || state.phase === 'finished') {
    return state;
  }

  const clampedDtMs = Math.max(0, Math.min(dtMs, 50));
  const dt = clampedDtMs / 1000;

  // Countdown phase
  if (state.phase === 'countdown') {
    state.countdownMs -= clampedDtMs;
    const countVal = state.countdownMs > 0 ? Math.min(3, Math.ceil(state.countdownMs / 1000)) : 0;
    if (countVal < state._lastCountdownVal) {
      state._lastCountdownVal = countVal;
      eventsOut.push({ type: 'countdown', value: countVal });
    }
    if (state.countdownMs <= 0) {
      state.countdownMs = 0;
      state.phase = 'racing';
      eventsOut.push({ type: 'race_start' });
    }
    return state;
  }

  state.raceTimeMs += clampedDtMs;

  // Update pickup respawn timers
  for (let i = 0; i < state.pickups.length; i++) {
    const p = state.pickups[i];
    if (!p.active) {
      p.respawnMs -= clampedDtMs;
      if (p.respawnMs <= 0) {
        p.active = true;
        p.respawnMs = 0;
      }
    }
  }

  const boostPads = Array.isArray(track?.boostPads) ? track.boostPads : [];
  const obstacles = Array.isArray(track?.obstacles) ? track.obstacles : [];
  const numCp = geom.checkpoints.length;
  const maxLat = (geom.roadWidth || 120) * 0.52;

  // Step each car
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];

    // Timers
    car.shieldMs = Math.max(0, car.shieldMs - clampedDtMs);
    car.boostMs = Math.max(0, car.boostMs - clampedDtMs);
    car.spinMs = Math.max(0, car.spinMs - clampedDtMs);

    if (car.finished) {
      // Gently coast to a stop after crossing finish line
      const drag = Math.exp(-2.8 * dt);
      car.vx *= drag;
      car.vy *= drag;
      car.speed = Math.hypot(car.vx, car.vy);
      car.x += car.vx * dt;
      car.y += car.vy * dt;
      car.nitroActive = false;
      car.drifting = false;
      continue;
    }

    const input = inputsByCarId?.[car.id] || {};
    if (typeof input.seq === 'number') {
      car.lastInputSeq = input.seq;
    }

    const steerInput = Math.max(-1, Math.min(1, Number(input.steer) || 0));
    car.steerAngle = steerInput * 0.45;

    if (car.spinMs > 0) {
      // Spinning out from oil slick
      car.angle = normalizeAngle(car.angle + 9.5 * dt);
      const spinDrag = Math.exp(-2.4 * dt);
      car.vx *= spinDrag;
      car.vy *= spinDrag;
      car.speed = Math.hypot(car.vx, car.vy);
      car.nitroActive = false;
      car.drifting = false;
      car.driftCharge = 0;
    } else {
      // Nitro
      if (input.nitro && car.nitro > 0) {
        if (!car.nitroActive) {
          car.nitroUsedCount += 1;
          eventsOut.push({ type: 'nitro', carId: car.id });
        }
        car.nitroActive = true;
        car.nitro = Math.max(0, car.nitro - 28 * dt);
      } else {
        car.nitroActive = false;
      }

      // Drifting & mini-turbo charge
      if (input.drift && car.speed > 150 && Math.abs(steerInput) > 0.15) {
        if (!car.drifting) {
          car.drifting = true;
          car.driftDir = Math.sign(steerInput);
        }
        car.driftCharge = Math.min(100, car.driftCharge + 55 * dt);
      } else if (car.drifting) {
        if (car.driftCharge >= 35) {
          const bonusMs = car.driftCharge >= 75 ? 1100 : 650;
          car.boostMs = Math.max(car.boostMs, bonusMs);
          eventsOut.push({ type: 'drift_boost', carId: car.id, level: car.driftCharge >= 75 ? 2 : 1 });
        }
        car.drifting = false;
        car.driftCharge = 0;
        car.driftDir = 0;
      }

      // Steering
      const speedFactor = Math.min(1, Math.abs(car.speed) / 135);
      const reverseSign = car.speed < -10 ? -1 : 1;
      const baseTurnRate = car.drifting ? 3.55 : 2.85;
      car.angle = normalizeAngle(car.angle + steerInput * baseTurnRate * speedFactor * reverseSign * dt);

      // Forward acceleration / braking
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      const rx = -fy;
      const ry = fx;

      let fwdSpeed = car.vx * fx + car.vy * fy;
      let latSpeed = car.vx * rx + car.vy * ry;

      const maxSpeed = 390 + (car.nitroActive ? 130 : 0) + (car.boostMs > 0 ? 110 : 0);
      const accelRate = 350 + (car.nitroActive ? 220 : 0) + (car.boostMs > 0 ? 180 : 0);

      if (input.accel) {
        fwdSpeed += accelRate * dt;
      } else if (input.brake) {
        if (fwdSpeed > 15) {
          fwdSpeed -= 460 * dt;
        } else {
          fwdSpeed -= 210 * dt;
        }
      } else {
        // Rolling resistance
        fwdSpeed *= Math.exp(-1.5 * dt);
      }

      fwdSpeed = Math.max(-130, Math.min(maxSpeed, fwdSpeed));

      // Lateral grip (reduced during drift for controlled slide)
      const gripDecay = car.drifting ? Math.exp(-3.1 * dt) : Math.exp(-10.5 * dt);
      latSpeed *= gripDecay;

      car.vx = fx * fwdSpeed + rx * latSpeed;
      car.vy = fy * fwdSpeed + ry * latSpeed;
      car.speed = fwdSpeed;
    }

    // Integrate position
    const stepX = car.vx * dt;
    const stepY = car.vy * dt;
    car.x += stepX;
    car.y += stepY;
    car.distance += Math.hypot(stepX, stepY);

    // Boost pads
    for (let b = 0; b < boostPads.length; b++) {
      const pad = boostPads[b];
      const pos = resolveTrackPos(pad, geom);
      const padRadius = pad.radius || 26;
      if (Math.hypot(car.x - pos.x, car.y - pos.y) <= padRadius + CAR_RADIUS * 0.5) {
        if (car.boostMs < 900) {
          eventsOut.push({ type: 'boost_pad', carId: car.id });
        }
        car.boostMs = Math.max(car.boostMs, 1200);
      }
    }

    // Obstacles
    for (let o = 0; o < obstacles.length; o++) {
      const obs = obstacles[o];
      const pos = resolveTrackPos(obs, geom);
      const obsRadius = obs.radius || 16;
      const dx = car.x - pos.x;
      const dy = car.y - pos.y;
      const dist = Math.hypot(dx, dy);
      const minDist = obsRadius + CAR_RADIUS;

      if (dist < minDist) {
        if (car.shieldMs > 0) {
          continue;
        }
        const obsType = obs.type || 'barrier';
        if (obsType === 'oil') {
          if (car.spinMs <= 0) {
            car.spinMs = 650;
            car.vx *= 0.65;
            car.vy *= 0.65;
            eventsOut.push({ type: 'hit_obstacle', carId: car.id, obstacleType: 'oil' });
          }
        } else {
          // Cone / barrier bounce & slow
          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          car.x = pos.x + nx * minDist;
          car.y = pos.y + ny * minDist;
          const vn = car.vx * nx + car.vy * ny;
          if (vn < 0) {
            car.vx -= 1.5 * vn * nx;
            car.vy -= 1.5 * vn * ny;
          }
          car.vx *= 0.58;
          car.vy *= 0.58;
          car.speed *= 0.58;
          eventsOut.push({ type: 'hit_obstacle', carId: car.id, obstacleType: obsType });
        }
      }
    }

    // Power-up pickups
    for (let p = 0; p < state.pickups.length; p++) {
      const pickup = state.pickups[p];
      if (!pickup.active) continue;
      if (Math.hypot(car.x - pickup.x, car.y - pickup.y) <= pickup.radius + CAR_RADIUS) {
        pickup.active = false;
        pickup.respawnMs = 7000;
        if (pickup.type === 'nitro') {
          car.nitro = Math.min(100, car.nitro + 45);
        } else if (pickup.type === 'speed') {
          car.boostMs = Math.max(car.boostMs, 1800);
        } else if (pickup.type === 'shield') {
          car.shieldMs = Math.max(car.shieldMs, 4500);
        }
        eventsOut.push({ type: 'pickup', carId: car.id, pickupType: pickup.type });
      }
    }

    // Track boundary collision (soft wall pushback + speed damping)
    let proj = projectToTrack(geom, car.x, car.y);
    if (Math.abs(proj.lateralDist) > maxLat) {
      const sign = Math.sign(proj.lateralDist);
      const unx = -proj.ty;
      const uny = proj.tx;
      car.x = proj.closestX + unx * sign * maxLat;
      car.y = proj.closestY + uny * sign * maxLat;

      const latVel = car.vx * unx + car.vy * uny;
      if (latVel * sign > 0) {
        car.vx -= latVel * unx * 1.25;
        car.vy -= latVel * uny * 1.25;
      }
      car.vx *= 0.85;
      car.vy *= 0.85;
      car.speed *= 0.85;
      proj = projectToTrack(geom, car.x, car.y);
    }

    // Anti-cheat sequential checkpoint & lap counting
    const cp = geom.checkpoints[car.nextCheckpoint];
    if (hasPassedCheckpoint(car, cp, proj, geom)) {
      if (car.nextCheckpoint === 0) {
        const lapTime = state.raceTimeMs - car.lapStartMs;
        car.lapTimes.push(lapTime);
        if (car.bestLapMs === null || lapTime < car.bestLapMs) {
          car.bestLapMs = lapTime;
        }
        car.lapStartMs = state.raceTimeMs;
        car.checkpointsPassed += 1;

        eventsOut.push({ type: 'lap', carId: car.id, lap: car.lap, lapTimeMs: lapTime });

        if (car.lap >= state.totalLaps) {
          car.finished = true;
          car.finishTimeMs = state.raceTimeMs;
          state.finishOrder.push(car.id);
          eventsOut.push({
            type: 'finish',
            carId: car.id,
            place: state.finishOrder.length,
            finishTimeMs: car.finishTimeMs
          });
        } else {
          car.lap += 1;
          car.nextCheckpoint = 1;
        }
      } else {
        car.checkpointsPassed += 1;
        car.nextCheckpoint = (car.nextCheckpoint + 1) % numCp;
      }
    }

    // Update totalProgress
    const prevCpIdx = (car.nextCheckpoint - 1 + numCp) % numCp;
    const prevProg = prevCpIdx / numCp;
    let localProg = proj.progress - prevProg;
    if (localProg < -0.5) localProg += 1;
    if (localProg < 0) localProg = 0;
    const cpFraction = (car.checkpointsPassed % numCp) / numCp;
    car.totalProgress = car.finished
      ? state.totalLaps + 1
      : car.lap - 1 + cpFraction + Math.min(0.99, localProg * numCp) * (0.1 / numCp) * numCp;
  }

  // Car-to-car elastic collision
  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) {
      const a = state.cars[i];
      const b = state.cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CAR_RADIUS * 2;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const restitution = 0.6;
          const impulse = (-(1 + restitution) * velAlongNormal) * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
        }
      }
    }
  }

  // Update standings
  const sorted = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  state.standings = sorted.map((c) => c.id);

  // Check race finish condition (all human cars finished, or all cars finished)
  const humanCars = state.cars.filter((c) => !c.isAI);
  const allHumansFinished = humanCars.length > 0 && humanCars.every((c) => c.finished);
  const allCarsFinished = state.cars.every((c) => c.finished);
  if (allHumansFinished || allCarsFinished) {
    state.phase = 'finished';
    eventsOut.push({ type: 'race_finished', standings: [...state.standings] });
  }

  return state;
}

/**
 * Format a lap or race time in milliseconds as M:SS.cc (e.g. "0:24.85"), or "--:--.--" if null.
 * @param {number|null|undefined} ms
 * @returns {string}
 */
export function formatLapTime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return '--:--.--';
  }
  const totalCentis = Math.floor(ms / 10);
  const centis = totalCentis % 100;
  const totalSecs = Math.floor(totalCentis / 100);
  const secs = totalSecs % 60;
  const mins = Math.floor(totalSecs / 60);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}
