/**
 * Visual FX Engine for Drop Four:
 * Canvas confetti cannons, firework/sparkle bursts, board flash, and win banner.
 * Respects `prefers-reduced-motion: reduce` and user `reducedMotion` setting.
 */

const PALETTE = ['#ff4d6d', '#3a86ff', '#12b886', '#ffb703', '#ffffff', '#a78bfa'];

export function createFX(canvasEl, winBannerEl, winTextEl, options = {}) {
  const ctx = canvasEl ? canvasEl.getContext('2d') : null;
  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  let osReducedMotion = mediaQuery ? mediaQuery.matches : false;
  let userReducedMotion = Boolean(options.reducedMotion);
  let particles = [];
  let rafId = 0;
  let lastT = 0;
  let winHideTimer = 0;
  let winOutTimer = 0;
  const timers = new Set();

  function isReducedMotion() {
    return osReducedMotion || userReducedMotion;
  }

  function onMediaChange(e) {
    osReducedMotion = e.matches;
    if (isReducedMotion()) {
      clearParticles();
    }
  }

  if (mediaQuery) {
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onMediaChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(onMediaChange);
    }
  }

  function fitCanvas() {
    if (!canvasEl) return;
    canvasEl.width = window.innerWidth;
    canvasEl.height = window.innerHeight;
  }

  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clearAllTimers() {
    for (const id of timers) {
      clearTimeout(id);
    }
    timers.clear();
    winHideTimer = 0;
    winOutTimer = 0;
  }

  function clearParticles() {
    particles = [];
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (ctx && canvasEl) {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
  }

  function spawnCannon(left, count, color) {
    if (!canvasEl) return;
    const W = canvasEl.width;
    const H = canvasEl.height;
    const speed = Math.min(H, 900) / 40;
    const col = color || PALETTE[0];
    for (let i = 0; i < count; i++) {
      const angle = ((35 + Math.random() * 45) * Math.PI) / 180;
      const v = speed * (0.55 + Math.random() * 0.8);
      particles.push({
        x: left ? 0 : W,
        y: H * 0.92,
        vx: (left ? 1 : -1) * Math.cos(angle) * v,
        vy: -Math.sin(angle) * v,
        g: 0.32,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4,
        w: 6 + Math.random() * 7,
        h: 9 + Math.random() * 9,
        c: Math.random() < 0.45 ? col : PALETTE[i % PALETTE.length],
        t: 0,
        max: 120 + Math.random() * 70,
        kind: 0,
      });
    }
  }

  function spawnBurst(x, y, color, count = 30) {
    const col = color || PALETTE[3];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = 2 + Math.random() * 7;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        g: 0.12,
        drag: 0.965,
        w: 2 + Math.random() * 3,
        c: i % 3 ? col : PALETTE[i % PALETTE.length],
        t: 0,
        max: 45 + Math.random() * 30,
        kind: 1,
      });
    }
  }

  function step(ts) {
    if (!ctx || !canvasEl) {
      rafId = 0;
      return;
    }
    const dt = Math.min(2, (ts - lastT) / 16.67 || 1);
    lastT = ts;

    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    particles = particles.filter((p) => p.t < p.max && p.y < canvasEl.height + 40);

    for (const p of particles) {
      p.t += dt;
      p.vy += p.g * dt;
      if (p.drag) {
        p.vx *= p.drag;
        p.vy *= p.drag;
      } else {
        p.vx *= Math.pow(0.975, dt);
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      ctx.globalAlpha = Math.max(0, Math.min(1, (p.max - p.t) / 25));
      ctx.fillStyle = p.c;

      if (p.kind === 1) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.w, 0, Math.PI * 2);
        ctx.fill();
      } else {
        p.rot += p.vr * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.t * 0.15 + p.rot));
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }

    ctx.globalAlpha = 1;
    if (particles.length > 0 && !isReducedMotion()) {
      rafId = requestAnimationFrame(step);
    } else {
      rafId = 0;
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
  }

  function runLoop() {
    if (!ctx || !canvasEl || isReducedMotion()) return;
    if (!rafId) {
      lastT = performance.now();
      rafId = requestAnimationFrame(step);
    }
  }

  function celebrate(winnerColor, boardEl, onBurst) {
    if (isReducedMotion()) return;

    if (boardEl) {
      if (winnerColor) {
        boardEl.style.setProperty('--pc', winnerColor);
      }
      boardEl.classList.remove('flash');
      void boardEl.offsetWidth;
      boardEl.classList.add('flash');
    }

    if (!canvasEl) return;
    spawnCannon(true, 55, winnerColor);
    spawnCannon(false, 55, winnerColor);
    runLoop();

    schedule(() => {
      spawnCannon(true, 40, winnerColor);
      spawnCannon(false, 40, winnerColor);
      runLoop();
    }, 450);

    const bursts = [
      [0.25, 0.28, 300],
      [0.75, 0.24, 700],
      [0.5, 0.18, 1100],
    ];
    for (const [rx, ry, delay] of bursts) {
      schedule(() => {
        spawnBurst(canvasEl.width * rx, canvasEl.height * ry, winnerColor, 34);
        if (typeof onBurst === 'function') onBurst();
        runLoop();
      }, delay);
    }
  }

  function burstAt(x, y, color, count = 30) {
    if (!canvasEl || isReducedMotion()) return;
    spawnBurst(x, y, color, count);
    runLoop();
  }

  function showWinBanner(text, color = '#7c5cff') {
    if (!winBannerEl || !winTextEl) return;
    if (winHideTimer) {
      clearTimeout(winHideTimer);
      timers.delete(winHideTimer);
      winHideTimer = 0;
    }
    if (winOutTimer) {
      clearTimeout(winOutTimer);
      timers.delete(winOutTimer);
      winOutTimer = 0;
    }

    winTextEl.textContent = text;
    winBannerEl.style.setProperty('--wc', color);
    winBannerEl.hidden = false;
    winBannerEl.classList.remove('out', 'in');

    if (!isReducedMotion()) {
      void winBannerEl.offsetWidth;
      winBannerEl.classList.add('in');
    }

    winOutTimer = schedule(() => {
      winBannerEl.classList.add('out');
      winHideTimer = schedule(() => {
        winBannerEl.hidden = true;
        winBannerEl.classList.remove('in', 'out');
      }, isReducedMotion() ? 0 : 500);
    }, 3200);
  }

  function hideWinBanner() {
    if (winHideTimer) {
      clearTimeout(winHideTimer);
      timers.delete(winHideTimer);
      winHideTimer = 0;
    }
    if (winOutTimer) {
      clearTimeout(winOutTimer);
      timers.delete(winOutTimer);
      winOutTimer = 0;
    }
    if (winBannerEl) {
      winBannerEl.hidden = true;
      winBannerEl.classList.remove('in', 'out');
    }
    clearParticles();
  }

  return {
    get reducedMotion() {
      return userReducedMotion;
    },
    set reducedMotion(val) {
      userReducedMotion = Boolean(val);
      if (isReducedMotion()) {
        clearParticles();
      }
    },
    setReducedMotion(val) {
      userReducedMotion = Boolean(val);
      if (isReducedMotion()) {
        clearParticles();
      }
    },
    isReducedMotion,
    celebrate,
    burstAt,
    showWinBanner,
    hideWinBanner,
    destroy() {
      clearAllTimers();
      clearParticles();
      window.removeEventListener('resize', fitCanvas);
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', onMediaChange);
        } else if (typeof mediaQuery.removeListener === 'function') {
          mediaQuery.removeListener(onMediaChange);
        }
      }
    },
  };
}
