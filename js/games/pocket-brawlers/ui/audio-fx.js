/**
 * Pocket Brawlers — Procedural WebAudio Combat SFX & Haptics.
 * Reuses hostAudio settings (muted, sfxVolume, vibrate) and safely
 * initializes a WebAudio context on user gesture.
 * Zero external audio assets; safe in both Browser and Node.js.
 */

/**
 * Create a procedural combat audio controller.
 * @param {Object} [hostAudio] - Host audio API from Drop Four (`muted`, `sfxVolume`, `vibrate`, `unlock`).
 */
export function createCombatAudio(hostAudio = null) {
  let ctx = null;
  let noiseBuffer = null;
  const lastPlayedAt = new Map();

  function isMuted() {
    return Boolean(hostAudio && hostAudio.muted);
  }

  function getVolume() {
    if (isMuted()) return 0;
    const vol = hostAudio && typeof hostAudio.sfxVolume === 'number' ? hostAudio.sfxVolume : 0.8;
    return Math.max(0, Math.min(1, vol));
  }

  function vibrate(pattern) {
    if (isMuted()) return;
    if (hostAudio && typeof hostAudio.vibrate === 'function') {
      hostAudio.vibrate(pattern);
    }
  }

  function ensureContext() {
    if (isMuted()) return null;
    if (hostAudio && typeof hostAudio.unlock === 'function') {
      try {
        hostAudio.unlock();
      } catch {
        // Ignore host unlock errors
      }
    }
    if (ctx) {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      noiseBuffer = createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  function createNoiseBuffer(audioCtx) {
    const sampleRate = audioCtx.sampleRate || 44100;
    const len = Math.floor(sampleRate * 0.5);
    const buffer = audioCtx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function canPlay(tag, cooldownMs = 28) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = lastPlayedAt.get(tag) || 0;
    if (now - prev < cooldownMs) return false;
    lastPlayedAt.set(tag, now);
    return true;
  }

  function playTone({
    freq = 220,
    endFreq = 110,
    duration = 0.1,
    type = 'triangle',
    gain = 0.25,
    delay = 0,
  }) {
    const ac = ensureContext();
    const vol = getVolume();
    if (!ac || vol <= 0) return;

    const start = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const amp = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    const peak = Math.max(0.0001, gain * vol);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(peak, start + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function playNoise({
    duration = 0.08,
    filterFreq = 1800,
    filterType = 'bandpass',
    gain = 0.2,
    delay = 0,
    q = 1.4,
  }) {
    const ac = ensureContext();
    const vol = getVolume();
    if (!ac || !noiseBuffer || vol <= 0) return;

    const start = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ac.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, start);
    filter.Q.setValueAtTime(q, start);

    const amp = ac.createGain();
    const peak = Math.max(0.0001, gain * vol);
    amp.gain.setValueAtTime(peak, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(ac.destination);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  const api = {
    unlock() {
      return Boolean(ensureContext());
    },

    /** Crisp snap + quick pop for light attacks. */
    playLight() {
      if (!canPlay('light', 25)) return;
      playTone({ freq: 420, endFreq: 130, duration: 0.075, type: 'triangle', gain: 0.24 });
      playNoise({ duration: 0.045, filterFreq: 2800, gain: 0.16 });
      vibrate(12);
    },

    /** Deep sub-bass thump + crunchy mid impact for heavy attacks. */
    playHeavy() {
      if (!canPlay('heavy', 40)) return;
      playTone({ freq: 185, endFreq: 42, duration: 0.2, type: 'sawtooth', gain: 0.34 });
      playTone({ freq: 110, endFreq: 38, duration: 0.24, type: 'sine', gain: 0.38 });
      playNoise({ duration: 0.12, filterFreq: 1200, filterType: 'lowpass', gain: 0.28 });
      vibrate([25, 15, 35]);
    },

    /** Metallic resonant clang for blocked hits. */
    playBlock() {
      if (!canPlay('block', 30)) return;
      playTone({ freq: 920, endFreq: 640, duration: 0.09, type: 'square', gain: 0.16 });
      playTone({ freq: 1380, endFreq: 1020, duration: 0.11, type: 'triangle', gain: 0.14 });
      playNoise({ duration: 0.04, filterFreq: 4200, filterType: 'highpass', gain: 0.12 });
      vibrate(18);
    },

    /** Rising energy surge for special moves & projectiles. */
    playSpecial() {
      if (!canPlay('special', 50)) return;
      playTone({ freq: 260, endFreq: 780, duration: 0.16, type: 'sawtooth', gain: 0.22 });
      playTone({ freq: 520, endFreq: 1040, duration: 0.18, type: 'triangle', gain: 0.18, delay: 0.03 });
      playNoise({ duration: 0.14, filterFreq: 2400, gain: 0.16 });
      vibrate([18, 10, 22]);
    },

    /** Dramatic cinematic power-surge + sub-drop for Ultimate attacks. */
    playUltimate() {
      if (!canPlay('ultimate', 120)) return;
      playTone({ freq: 140, endFreq: 680, duration: 0.26, type: 'sawtooth', gain: 0.3 });
      playTone({ freq: 880, endFreq: 220, duration: 0.38, type: 'square', gain: 0.2, delay: 0.12 });
      playTone({ freq: 95, endFreq: 34, duration: 0.42, type: 'sine', gain: 0.42, delay: 0.1 });
      playNoise({ duration: 0.28, filterFreq: 1600, gain: 0.28, delay: 0.08 });
      vibrate([40, 25, 60]);
    },

    /** Quick aerodynamic whoosh for dashes. */
    playDash() {
      if (!canPlay('dash', 45)) return;
      playNoise({ duration: 0.09, filterFreq: 1900, filterType: 'bandpass', gain: 0.18, q: 0.9 });
      playTone({ freq: 310, endFreq: 170, duration: 0.07, type: 'sine', gain: 0.1 });
    },

    /** Dramatic KO boom + descending synth impact. */
    playKO() {
      if (!canPlay('ko', 250)) return;
      playTone({ freq: 150, endFreq: 28, duration: 0.55, type: 'sine', gain: 0.48 });
      playTone({ freq: 320, endFreq: 65, duration: 0.45, type: 'sawtooth', gain: 0.28 });
      playNoise({ duration: 0.35, filterFreq: 900, filterType: 'lowpass', gain: 0.34 });
      vibrate([60, 30, 80]);
    },

    /** Arcade 3-2-1 Fight! fanfare chime. */
    playRoundStart() {
      if (!canPlay('roundStart', 200)) return;
      playTone({ freq: 440, endFreq: 440, duration: 0.09, type: 'triangle', gain: 0.2, delay: 0 });
      playTone({ freq: 554.37, endFreq: 554.37, duration: 0.09, type: 'triangle', gain: 0.2, delay: 0.1 });
      playTone({ freq: 659.25, endFreq: 880, duration: 0.22, type: 'sawtooth', gain: 0.24, delay: 0.2 });
    },

    /** Triumphant round victory chord arpeggio. */
    playRoundWin() {
      if (!canPlay('roundWin', 250)) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        playTone({
          freq: notes[i],
          endFreq: notes[i],
          duration: i === notes.length - 1 ? 0.38 : 0.14,
          type: 'triangle',
          gain: 0.22,
          delay: i * 0.08,
        });
      }
      vibrate([25, 20, 40]);
    },

    /**
     * Dispatch combat sound effects from an array of engine events.
     * @param {Array<Object>} events
     */
    processEvents(events) {
      if (!Array.isArray(events) || events.length === 0) return;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev) continue;
        const type = String(ev.type || ev.kind || '').toLowerCase();
        const moveType = String(ev.moveType || ev.attackType || '').toLowerCase();

        if (type === 'hit' || type === 'attack_hit' || type === 'damage' || type === 'projectile_hit') {
          if (moveType === 'ultimate') {
            api.playUltimate();
          } else if (moveType === 'heavy' || moveType === 'special' || (ev.damage ?? 0) >= 14) {
            api.playHeavy();
          } else {
            api.playLight();
          }
        } else if (type === 'block' || type === 'blocked' || type === 'guard') {
          api.playBlock();
        } else if (type === 'special' || type === 'projectile_spawn') {
          api.playSpecial();
        } else if (type === 'ultimate' || type === 'super') {
          api.playUltimate();
        } else if (type === 'dash') {
          api.playDash();
        } else if (type === 'ko') {
          api.playKO();
        } else if (type === 'round_start' || type === 'fight_start') {
          api.playRoundStart();
        } else if (type === 'round_win' || type === 'match_win') {
          api.playRoundWin();
        }
      }
    },

    destroy() {
      lastPlayedAt.clear();
      if (ctx && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
        ctx = null;
      }
      noiseBuffer = null;
    },
  };

  return api;
}
