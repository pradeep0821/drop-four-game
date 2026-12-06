import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import Peer from 'peerjs';
import {
  createRoomTransport,
  createWsRoomClient,
  type WsRoomClient,
  type WsRoomClientOptions,
} from '@arcade/networking';
import { getWsBaseUrl, isWsMultiplayerEnabled, isWsSupportedGame } from '../lib/featureFlags';
import { getGameById, getUtcDateString } from '../lib/gamesRegistry';
import {
  adaptLegacyPlugin,
  getLegacyFallbackUrl,
  isLegacyBridgeEnabled,
  type AdaptedLegacyInstance,
} from '../lib/adaptLegacyPlugin';
import { createArcadeAudioBridge } from '../lib/arcadeAudio';
import { triggerGlobalFx } from './GlobalFX';
import { WsArcadeBoard } from './WsArcadeBoard';
import { useAppStore } from '../stores/appStore';

interface ArcadeGameHostProps {
  gameId: string;
}

/**
 * Mounts legacy imperative arcade games into an isolated DOM container via
 * `adaptLegacyPlugin` (`useRef` + `AbortController` + style/listener cleanup)
 * with feature-flagged fallback to the legacy shell.
 */
export function ArcadeGameHost({ gameId }: ArcadeGameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const wsEnabled = isWsMultiplayerEnabled() && isWsSupportedGame(gameId);
  const wsClientRef = useRef<WsRoomClient | null>(null);
  const [wsRoomCode, setWsRoomCode] = useState('');
  const [wsJoinInput, setWsJoinInput] = useState('');
  const [wsStatus, setWsStatus] = useState<'idle' | 'connected' | 'disconnected' | 'settled'>('idle');
  const [wsState, setWsState] = useState<unknown>(null);
  const [wsSeat, setWsSeat] = useState<number | null>(null);
  const [wsSettled, setWsSettled] = useState<{
    matchId: string;
    winnerSeat: number | null;
    xpAwarded: Record<string, number>;
  } | null>(null);
  const [wsChatMessages, setWsChatMessages] = useState<Array<{ sender: string; text: string }>>([]);

  useEffect(() => {
    return () => {
      wsClientRef.current?.close();
      wsClientRef.current = null;
    };
  }, [gameId]);

  const ensureWsClient = useCallback(() => {
    if (wsClientRef.current) return wsClientRef.current;
    if (!isWsSupportedGame(gameId)) throw new Error('UNSUPPORTED_WS_GAME');
    const client = createWsRoomClient({
      wsBaseUrl: getWsBaseUrl(),
      gameId,
      onWelcome: (msg) => {
        setWsRoomCode(msg.roomCode);
        setWsSeat(msg.seat);
        setWsState(msg.state);
        setWsStatus('connected');
      },
      onReconnected: (msg) => {
        setWsRoomCode(msg.roomCode);
        setWsSeat(msg.seat);
        setWsState(msg.state);
        setWsStatus('connected');
      },
      onState: (msg) => {
        setWsState(msg.state);
      },
      onChat: (msg) => {
        const m = msg as { sender?: string; text?: string };
        if (typeof m?.text === 'string') {
          setWsChatMessages((prev) => [...prev.slice(-49), { sender: m.sender ?? 'Player', text: m.text! }]);
        }
      },
      onMatchSettled: (msg) => {
        setWsSettled(msg);
        setWsStatus('settled');
        triggerGlobalFx('confetti');
      },
      onError: (err) => {
        useAppStore.getState().showToast(err.message);
      },
      onClose: () => {
        setWsStatus('disconnected');
      },
    });
    wsClientRef.current = client;
    return client;
  }, [gameId]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'fallback'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  const initialMode = searchParams.get('mode');
  const joinCode = searchParams.get('join') ?? searchParams.get('uttt') ?? searchParams.get('mem');
  const bridgeEnabled = isLegacyBridgeEnabled(location.search);

  useEffect(() => {
    if (!bridgeEnabled) {
      setStatus('fallback');
      return;
    }

    const game = getGameById(gameId);
    const container = containerRef.current;
    if (!game || !game.load || !container) {
      setStatus('error');
      setErrorMsg(`Unknown or unsupported game "${gameId}".`);
      return;
    }

    const abortController = new AbortController();
    let instance: AdaptedLegacyInstance | null = null;
    setStatus('loading');
    setErrorMsg('');

    const store = useAppStore.getState();

    const ctx: Record<string, unknown> = {
      audio: createArcadeAudioBridge(),
      fx: {
        burst: () => triggerGlobalFx('burst'),
        confetti: () => triggerGlobalFx('confetti'),
        showWinBanner: () => triggerGlobalFx('confetti'),
        hideWinBanner: () => {},
      },
      createRoomTransport,
      createWsRoomClient:
        isWsMultiplayerEnabled() && isWsSupportedGame(gameId)
          ? (opts: Omit<WsRoomClientOptions, 'wsBaseUrl' | 'gameId'>) =>
              createWsRoomClient({ wsBaseUrl: getWsBaseUrl(), gameId, ...opts })
          : undefined,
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

    adaptLegacyPlugin(game, container, ctx, abortController.signal)
      .then((adapted) => {
        if (abortController.signal.aborted) {
          adapted.destroy();
          return;
        }
        instance = adapted;
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (abortController.signal.aborted) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load game module.');
      });

    return () => {
      abortController.abort();
      instance?.destroy();
    };
  }, [bridgeEnabled, gameId, initialMode, joinCode, navigate]);

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
          ← Back to Hub
        </button>
        <span className="pill">{getGameById(gameId)?.title ?? gameId}</span>
      </div>

      {wsEnabled && (
        <div className="row" role="group" aria-label="Online WebSocket Room" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const client = ensureWsClient();
              await client.connect();
              client.createRoom();
            }}
          >
            Create WS Room
          </button>
          <input
            aria-label="WS Room Code"
            value={wsJoinInput}
            onChange={(e) => setWsJoinInput(e.target.value)}
            placeholder="CODE"
            maxLength={6}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const client = ensureWsClient();
              await client.connect();
              client.joinRoom(wsJoinInput);
            }}
          >
            Join WS Room
          </button>
          {wsStatus === 'disconnected' && wsRoomCode ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const client = ensureWsClient();
                const sess = client.getSession();
                if (sess.reconnectToken) {
                  await client.connect();
                  client.reconnect(wsRoomCode, sess.reconnectToken);
                }
              }}
            >
              Reconnect WS
            </button>
          ) : null}
          {wsRoomCode ? <span className="pill">WS Room: {wsRoomCode}</span> : null}
        </div>
      )}

      {wsEnabled &&
        wsRoomCode &&
        wsClientRef.current &&
        (gameId === 'memory-match' || gameId === 'ultimate-tic-tac-toe') && (
          <WsArcadeBoard
            gameId={gameId}
            state={wsState}
            seat={wsSeat}
            client={wsClientRef.current}
            settled={wsSettled}
            chatMessages={wsChatMessages}
          />
        )}

      {status === 'loading' && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted" style={{ margin: 0 }}>
            Loading game…
          </p>
        </div>
      )}

      {status === 'fallback' && (
        <div className="card stack" data-testid="legacy-fallback-card">
          <h2 className="section-title" style={{ margin: 0 }}>
            Legacy Mode Enabled
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            The React compatibility bridge is disabled by feature flag. Open this game in the legacy shell:
          </p>
          <div className="row">
            <a className="btn btn-primary btn-sm" href={getLegacyFallbackUrl(gameId)}>
              Launch Legacy Game
            </a>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/')}>
              Return to Hub
            </button>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="card stack">
          <h2 className="section-title" style={{ margin: 0, color: 'var(--err)' }}>
            Could not launch game
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {errorMsg}
          </p>
          <div className="row">
            <a className="btn btn-sm" href={getLegacyFallbackUrl(gameId)}>
              Open Legacy Fallback
            </a>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/')}>
              Return to Hub
            </button>
          </div>
        </div>
      )}

      <div ref={containerRef} data-arcade-host={gameId} />
    </div>
  );
}
