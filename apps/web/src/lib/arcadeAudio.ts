import { useAppStore } from '../stores/appStore';

export interface ArcadeAudioApi {
  drop: () => void;
  win: () => void;
  draw: () => void;
  click: () => void;
  pop: () => void;
  tick: () => void;
  error: () => void;
  levelUp: () => void;
  achievement: () => void;
}

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {
      // Respect browser autoplay policy silently until user gesture
    });
  }
  return sharedCtx;
}

function playTone(freq: number, durationSec: number, type: OscillatorType = 'sine', gainVal = 0.08): void {
  if (useAppStore.getState().muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  } catch {
    // Ignore WebAudio transient errors
  }
}

export function createArcadeAudioBridge(): ArcadeAudioApi {
  return {
    drop: () => playTone(260, 0.09, 'triangle', 0.09),
    win: () => {
      playTone(523.25, 0.12, 'triangle', 0.09);
      setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.09), 80);
      setTimeout(() => playTone(783.99, 0.22, 'triangle', 0.09), 160);
    },
    draw: () => playTone(330, 0.18, 'sine', 0.07),
    click: () => playTone(620, 0.04, 'sine', 0.05),
    pop: () => playTone(480, 0.06, 'sine', 0.07),
    tick: () => playTone(880, 0.03, 'square', 0.03),
    error: () => playTone(160, 0.16, 'sawtooth', 0.06),
    levelUp: () => {
      playTone(440, 0.1, 'triangle', 0.08);
      setTimeout(() => playTone(660, 0.18, 'triangle', 0.08), 90);
    },
    achievement: () => {
      playTone(587.33, 0.1, 'triangle', 0.08);
      setTimeout(() => playTone(880, 0.2, 'triangle', 0.08), 90);
    },
  };
}

export async function disposeArcadeAudio(): Promise<void> {
  if (sharedCtx && sharedCtx.state !== 'closed') {
    try {
      await sharedCtx.close();
    } catch {
      // Ignore close errors
    }
  }
  sharedCtx = null;
}
