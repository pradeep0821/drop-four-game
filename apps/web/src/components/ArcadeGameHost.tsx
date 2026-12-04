import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import Peer from 'peerjs';
import { getGameById, getUtcDateString, type LegacyGameHandle } from '../lib/gamesRegistry';
import { useAppStore } from '../stores/appStore';

interface ArcadeGameHostProps {
  gameId: string;
}

const noopAudio = {
  drop: () => {},
  win: () => {},
  draw: () => {},
  click: () => {},
  pop: () => {},
  tick: () => {},
  error: () => {},
  levelUp: () => {},
  achievement: () => {},
};

const noopFx = {
  burst: () => {},
  confetti: () => {},
  showWinBanner: () => {},
  hideWinBanner: () => {},
};

/**
 * Mounts legacy imperative arcade games into an isolated DOM container via
 * `useRef` + `AbortController` + `destroy()` cleanup with zero per-frame React rerenders.
 * Bundles `peerjs` via npm instead of relying on CDN globals.
 */
export function ArcadeGameHost({ gameId }: ArcadeGameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  const initialMode = searchParams.get('mode');
  const joinCode = searchParams.get('join') ?? searchParams.get('uttt') ?? searchParams.get('mem');

  useEffect(() => {
    const game = getGameById(gameId);
    const container = containerRef.current;
    if (!game || !game.load || !container) {
      setStatus('error');
      setErrorMsg(`Unknown or unsupported game "${gameId}".`);
      return;
    }

    const abortController = new AbortController();
    let handle: LegacyGameHandle | void;
    setStatus('loading');
    setErrorMsg('');
    container.innerHTML = '';

    const store = useAppStore.getState();

    const ctx = {
      audio: noopAudio,
      fx: noopFx,
      toast: (msg: string) => useAppStore.getState().showToast(msg),
      shareText: async (text: string) => {
        if (navigator.share) {
          try {
            await navigator.share({ text });
            return true;
          } catch {
            // Fall through to clipboard
          }
        }
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          useAppStore.getState().showToast('Copied to clipboard!');
          return true;
        }
        return false;
      },
      profile: store.profile,
      getUTCDateString: () => getUtcDateString(),
      getArcadeStats: (id: string) => useAppStore.getState().arcadeStats[id] ?? { played: 0, wins: 0 },
      getArcadeDailyHistory: () => useAppStore.getState().dailyCompletions,
      recordArcadeResult: (payload: {
        gameId?: string;
        won?: boolean;
        score?: number;
        xp?: number;
        dailyKey?: string;
      }) =>
        useAppStore.getState().recordGameResult({
          gameId: payload.gameId ?? gameId,
          won: payload.won,
          score: payload.score,
          xp: payload.xp,
          dailyKey: payload.dailyKey,
        }),
      onExit: () => navigate('/'),
      isOnline: () => useAppStore.getState().online,
      isMuted: () => useAppStore.getState().muted,
      getPeerClass: () => Peer,
      initialMode,
      joinCode,
    };

    game
      .load()
      .then((mod) => {
        if (abortController.signal.aborted || !containerRef.current) return;
        handle = mod.mount(containerRef.current, ctx);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (abortController.signal.aborted) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load game module.');
      });

    return () => {
      abortController.abort();
      try {
        handle?.destroy?.();
      } catch (err) {
        console.warn(`[ArcadeGameHost:${gameId}] destroy error:`, err);
      }
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [gameId, initialMode, joinCode, navigate]);

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
          ← Back to Hub
        </button>
        <span className="pill">{getGameById(gameId)?.title ?? gameId}</span>
      </div>

      {status === 'loading' && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted" style={{ margin: 0 }}>
            Loading game…
          </p>
        </div>
      )}

      {status === 'error' && (
        <div className="card stack" role="alert">
          <p style={{ margin: 0, fontWeight: 700 }}>Could not load game</p>
          <p className="muted" style={{ margin: 0 }}>
            {errorMsg}
          </p>
        </div>
      )}

      <div ref={containerRef} />
    </div>
  );
}
