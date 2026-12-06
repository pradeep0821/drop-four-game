import { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';

export type FxKind = 'confetti' | 'burst';

export interface GlobalFxEvent {
  id: number;
  kind: FxKind;
  color?: string;
}

type FxListener = (event: GlobalFxEvent) => void;
const listeners = new Set<FxListener>();

export function triggerGlobalFx(kind: FxKind, color?: string): void {
  const evt: GlobalFxEvent = { id: Date.now() + Math.random(), kind, color };
  listeners.forEach((fn) => fn(evt));
}

function isReducedMotionActive(): boolean {
  const pref = useAppStore.getState().reducedMotion;
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * Lightweight, pointer-events-none global FX layer that honors reduced-motion settings.
 */
export function GlobalFX() {
  const [activeFx, setActiveFx] = useState<GlobalFxEvent | null>(null);

  useEffect(() => {
    const onEvent: FxListener = (evt) => {
      if (isReducedMotionActive()) return;
      setActiveFx(evt);
    };
    listeners.add(onEvent);
    return () => {
      listeners.delete(onEvent);
    };
  }, []);

  useEffect(() => {
    if (!activeFx) return;
    const timer = window.setTimeout(() => setActiveFx(null), 900);
    return () => window.clearTimeout(timer);
  }, [activeFx]);

  if (!activeFx) return null;

  return (
    <div
      id="global-fx-layer"
      className={`global-fx-layer fx-${activeFx.kind}`}
      aria-hidden="true"
      data-testid="global-fx-layer"
    />
  );
}
