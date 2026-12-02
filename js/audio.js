/**
 * Procedural WebAudio Sound & Music Engine + Haptics for Drop Four.
 * Zero external audio files. Never autoplays before user interaction.
 */

const STORAGE_KEYS = {
  mute: 'df-mute',
  music: 'df-music',
  sfxVol: 'df-sfx-vol',
  musVol: 'df-mus-vol',
  haptics: 'df-haptics',
};

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
const PM = [84, 86, 88, 91, 93, 96];

// Background music: relaxed looping groove (C - Am - F - G)
const STEP = 60 / 100 / 4;
const CHORDS = [
  [48, 52, 55],
  [45, 48, 52],
  [41, 45, 48],
  [43, 47, 50],
];
const ARP = [0, 1, 2, 1, 2, 1, 0, 1];
const MELODY = [72, 74, 76, 79, 81, 84];

// Base music gain multiplier (at musicVolume = 0.5, gain = 0.22)
const MUSIC_BASE_GAIN = 0.44;

function clamp01(val, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function noteFreq(base, semitones) {
  return base * Math.pow(2, semitones / 12);
}

function midiFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function createAudio() {
  let AC = null;
  let master = null;
  let sfxBus = null;
  let musBus = null;
  let noiseBuf = null;

  let unlocked = false;
  let musicTimer = null;
  let musicPending = false;
  let mNext = 0;
  let mStep = 0;
  let duckTimer = 0;
  const activeTimers = new Set();

  let muted = readStorage(STORAGE_KEYS.mute) === '1';
  let musicOn = readStorage(STORAGE_KEYS.music) !== '0';
  let sfxVolume = clamp01(readStorage(STORAGE_KEYS.sfxVol) ?? 0.8, 0.8);
  let musicVolume = clamp01(readStorage(STORAGE_KEYS.musVol) ?? 0.5, 0.5);
  let hapticsOn = readStorage(STORAGE_KEYS.haptics) !== '0';

  function targetSfxGain() {
    return muted ? 0 : sfxVolume;
  }

  function targetMusicGain() {
    return musicOn ? musicVolume * MUSIC_BASE_GAIN : 0.0001;
  }

  function applyVolumes() {
    if (!AC) return;
    const now = AC.currentTime;
    if (sfxBus) {
      sfxBus.gain.cancelScheduledValues(now);
      sfxBus.gain.setTargetAtTime(targetSfxGain(), now, 0.02);
    }
    if (musBus && musicTimer) {
      musBus.gain.cancelScheduledValues(now);
      musBus.gain.setTargetAtTime(Math.max(0.0001, targetMusicGain()), now, 0.08);
    }
  }

  function ensureContext() {
    if (!unlocked) return null;
    if (!AC) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        AC = new AudioCtx();
        const comp = AC.createDynamicsCompressor();
        master = AC.createGain();
        master.gain.value = 0.7;

        sfxBus = AC.createGain();
        sfxBus.gain.value = targetSfxGain();

        musBus = AC.createGain();
        musBus.gain.value = 0.0001;

        sfxBus.connect(master);
        musBus.connect(master);
        master.connect(comp);
        comp.connect(AC.destination);
      } catch {
        AC = null;
        return null;
      }
    }
    if (AC.state === 'suspended' && !document.hidden) {
      AC.resume().catch(() => {});
    }
    return AC;
  }

  function playNote(freq, t, dur, type, vol, bus, att = 0.012, freqEnd) {
    if (!AC || !bus) return;
    const osc = AC.createOscillator();
    const gain = AC.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + att);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function playNoise(t, dur, vol, hp, bus) {
    if (!AC || !bus) return;
    if (!noiseBuf) {
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    const src = AC.createBufferSource();
    const filter = AC.createBiquadFilter();
    const gain = AC.createGain();
    src.buffer = noiseBuf;
    filter.type = 'highpass';
    filter.frequency.value = hp;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function tone(freq, tOffset, dur, type = 'sine', vol = 0.2, freqEnd) {
    if (muted || sfxVolume <= 0) return;
    const ctx = ensureContext();
    if (!ctx) return;
    playNote(freq, ctx.currentTime + tOffset, dur, type, vol, sfxBus, 0.012, freqEnd);
  }

  function nz(tOffset, dur, vol, hp) {
    if (muted || sfxVolume <= 0) return;
    const ctx = ensureContext();
    if (!ctx) return;
    playNoise(ctx.currentTime + tOffset, dur, vol, hp, sfxBus);
  }

  function schedStep(step, t) {
    const s = step % 16;
    const chord = CHORDS[Math.floor(step / 16) % 4];
    const b = musBus;
    if (s === 0) {
      chord.forEach((m) => playNote(midiFreq(m), t, STEP * 15.6, 'triangle', 0.05, b, 0.5));
    }
    if (s === 0 || s === 8) {
      playNote(midiFreq(chord[0] - 12), t, STEP * 6, 'sine', 0.34, b, 0.01);
      playNote(120, t, 0.16, 'sine', 0.42, b, 0.002, 45);
    }
    if (s % 2 === 0) {
      playNote(midiFreq(chord[ARP[(s / 2) % 8]] + 12), t, STEP * 3.5, 'triangle', 0.11, b, 0.008);
    }
    if (s === 4 || s === 12) {
      playNoise(t, 0.14, 0.07, 1400, b);
    }
    if (s % 4 === 2) {
      playNoise(t, 0.04, 0.05, 7000, b);
    }
    if ((s === 6 || s === 14) && Math.random() < 0.55) {
      const m = MELODY[Math.floor(Math.random() * MELODY.length)];
      playNote(midiFreq(m), t, STEP * 4, 'sine', 0.07, b, 0.01);
    }
  }

  function musicTick() {
    if (!AC || AC.state !== 'running') return;
    while (mNext < AC.currentTime + 0.25) {
      schedStep(mStep, mNext);
      mNext += STEP;
      mStep++;
    }
  }

  function startMusic() {
    if (!musicOn) return;
    if (!unlocked) {
      musicPending = true;
      return;
    }
    if (musicTimer) return;
    const ctx = ensureContext();
    if (!ctx) return;
    musicPending = false;
    mNext = ctx.currentTime + 0.1;
    mStep = 0;
    musicTimer = setInterval(musicTick, 60);
    musBus.gain.cancelScheduledValues(ctx.currentTime);
    musBus.gain.setTargetAtTime(Math.max(0.0001, targetMusicGain()), ctx.currentTime, 0.4);
  }

  function stopMusic() {
    musicPending = false;
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    if (AC && musBus) {
      musBus.gain.cancelScheduledValues(AC.currentTime);
      musBus.gain.setTargetAtTime(0.0001, AC.currentTime, 0.15);
    }
  }

  function duck(ms = 2000) {
    if (!AC || !musBus) return;
    const t = AC.currentTime;
    const duckGain = Math.min(0.04, Math.max(0.0001, targetMusicGain() * 0.2));
    musBus.gain.cancelScheduledValues(t);
    musBus.gain.setTargetAtTime(duckGain, t, 0.08);
    if (duckTimer) {
      clearTimeout(duckTimer);
      activeTimers.delete(duckTimer);
    }
    duckTimer = setTimeout(() => {
      activeTimers.delete(duckTimer);
      duckTimer = 0;
      if (AC && musBus && musicTimer) {
        musBus.gain.setTargetAtTime(Math.max(0.0001, targetMusicGain()), AC.currentTime, 0.6);
      }
    }, ms);
    activeTimers.add(duckTimer);
  }

  function unlock() {
    if (!unlocked) {
      unlocked = true;
    }
    const ctx = ensureContext();
    if (ctx && musicPending && musicOn) {
      startMusic();
    }
    return Boolean(ctx);
  }

  function vibrate(pattern) {
    if (!hapticsOn) return false;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    try {
      return navigator.vibrate(pattern);
    } catch {
      return false;
    }
  }

  function onVisibilityChange() {
    if (!AC) return;
    if (document.hidden) {
      if (AC.state === 'running') {
        AC.suspend().catch(() => {});
      }
    } else if (AC.state === 'suspended') {
      AC.resume().catch(() => {});
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  const api = {
    get muted() {
      return muted;
    },
    set muted(val) {
      muted = Boolean(val);
      writeStorage(STORAGE_KEYS.mute, muted ? '1' : '0');
      applyVolumes();
    },

    get musicOn() {
      return musicOn;
    },
    set musicOn(val) {
      musicOn = Boolean(val);
      writeStorage(STORAGE_KEYS.music, musicOn ? '1' : '0');
      if (musicOn) {
        startMusic();
      } else {
        stopMusic();
      }
    },

    get sfxVolume() {
      return sfxVolume;
    },
    set sfxVolume(val) {
      sfxVolume = clamp01(val, sfxVolume);
      writeStorage(STORAGE_KEYS.sfxVol, String(sfxVolume));
      applyVolumes();
    },

    get musicVolume() {
      return musicVolume;
    },
    set musicVolume(val) {
      musicVolume = clamp01(val, musicVolume);
      writeStorage(STORAGE_KEYS.musVol, String(musicVolume));
      applyVolumes();
    },

    get hapticsOn() {
      return hapticsOn;
    },
    set hapticsOn(val) {
      hapticsOn = Boolean(val);
      writeStorage(STORAGE_KEYS.haptics, hapticsOn ? '1' : '0');
    },

    setMuted(val) {
      api.muted = val;
    },
    setMusicOn(val) {
      api.musicOn = val;
    },
    setSfxVolume(val) {
      api.sfxVolume = val;
    },
    setMusicVolume(val) {
      api.musicVolume = val;
    },
    setHapticsOn(val) {
      api.hapticsOn = val;
    },

    unlock,
    startMusic,
    stopMusic,
    duck,
    vibrate,

    // Sound effects
    drop(col = 0) {
      const f = noteFreq(262, SCALE[Math.abs(col) % SCALE.length]);
      tone(f, 0.46, 0.22, 'triangle', 0.28, f * 0.7);
      tone(110, 0.46, 0.12, 'sine', 0.4, 48);
      nz(0.46, 0.05, 0.18, 1800);
    },

    click() {
      tone(620, 0, 0.05, 'sine', 0.12, 320);
    },

    turn() {
      tone(784, 0, 0.5, 'sine', 0.13);
      tone(1570, 0, 0.35, 'sine', 0.05);
      tone(988, 0.12, 0.55, 'sine', 0.13);
      tone(1980, 0.12, 0.4, 'sine', 0.05);
    },

    win() {
      [523, 659, 784, 1047].forEach((f, i) => {
        tone(f, i * 0.12, 0.3, 'triangle', 0.22);
        tone(f * 2, i * 0.12, 0.2, 'sine', 0.06);
      });
      [1047, 1319, 1568].forEach((f) => {
        tone(f, 0.5, 1.3, 'triangle', 0.15);
        tone(f / 2, 0.5, 1.3, 'sine', 0.1);
      });
      for (let i = 0; i < 10; i++) {
        tone(midiFreq(PM[Math.floor(Math.random() * PM.length)]), 0.9 + Math.random() * 1.4, 0.3, 'sine', 0.07);
      }
      for (let i = 0; i < 16; i++) {
        nz(0.7 + Math.random() * 1.7, 0.04, 0.07, 2500);
      }
      duck(3400);
    },

    lose() {
      [392, 349, 330, 262].forEach((f, i) => {
        tone(f, i * 0.24, 0.4, 'triangle', 0.18, f * 0.97);
      });
    },

    draw() {
      tone(523, 0, 0.25, 'sine', 0.16);
      tone(392, 0.22, 0.4, 'sine', 0.16);
    },

    join() {
      tone(700, 0, 0.1, 'sine', 0.13);
      tone(1050, 0.09, 0.18, 'sine', 0.13);
    },

    leave() {
      tone(500, 0, 0.14, 'sine', 0.13, 300);
    },

    err() {
      tone(160, 0, 0.22, 'sawtooth', 0.09);
    },

    pop() {
      nz(0, 0.12, 0.12, 900);
      tone(900, 0, 0.1, 'sine', 0.1, 300);
    },

    levelUp() {
      // Ascending major-9th arpeggio + bright shimmer
      [523.25, 659.25, 783.99, 1046.5, 1174.66].forEach((f, i) => {
        tone(f, i * 0.08, 0.35, 'triangle', 0.2);
        tone(f * 2, i * 0.08, 0.25, 'sine', 0.06);
      });
      tone(1567.98, 0.42, 0.7, 'sine', 0.16);
      duck(1800);
    },

    achievement() {
      // Crisp two-step badge chime + sparkle
      tone(880, 0, 0.18, 'triangle', 0.18);
      tone(1318.5, 0.09, 0.45, 'triangle', 0.2);
      tone(1760, 0.18, 0.55, 'sine', 0.12);
      nz(0.18, 0.06, 0.05, 4500);
    },

    dailyComplete() {
      // Triumphant Daily Drop fanfare
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
        tone(f, i * 0.1, 0.32, 'triangle', 0.22);
      });
      [1174.66, 1479.98, 1760].forEach((f) => {
        tone(f, 0.42, 0.9, 'sine', 0.12);
      });
      for (let i = 0; i < 8; i++) {
        nz(0.45 + i * 0.09, 0.04, 0.06, 2800);
      }
      duck(2600);
    },

    tick() {
      tone(980, 0, 0.035, 'sine', 0.09, 640);
    },

    destroy() {
      stopMusic();
      for (const id of activeTimers) {
        clearTimeout(id);
      }
      activeTimers.clear();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (AC && typeof AC.close === 'function') {
        AC.close().catch(() => {});
        AC = null;
      }
    },
  };

  return api;
}
