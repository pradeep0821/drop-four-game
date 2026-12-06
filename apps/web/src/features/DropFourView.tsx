import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  COLORS,
  NAMES,
  appendDropFourMatchHistory,
  chooseAIMove,
  cloneState,
  getDailyPuzzle,
  getUTCDateString,
  newGame,
  playMove,
  recordDropFourDailyCompletion,
} from '@arcade/drop-four';
import { createWsRoomClient, type WsRoomClient } from '@arcade/networking';
import { createArcadeAudioBridge } from '../lib/arcadeAudio';
import { getWsBaseUrl, isWsMultiplayerEnabled } from '../lib/featureFlags';
import { triggerGlobalFx } from '../components/GlobalFX';
import { useAppStore } from '../stores/appStore';

type GameMode = 'ai' | 'local' | 'daily' | 'online';
type Difficulty = 'easy' | 'medium' | 'hard';

interface DropFourState {
  n: number;
  cols: number;
  rows: number;
  g: number[];
  turn: number;
  win: number[] | null;
  last: number;
  over: boolean;
  draw: boolean;
  mv: number;
  history: Array<{ p: number; c: number; r: number; i: number }>;
}

export function DropFourView() {
  const [mode, setMode] = useState<GameMode>('ai');
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [state, setState] = useState<DropFourState>(() => newGame(2) as DropFourState);
  const [aiThinking, setAiThinking] = useState(false);
  const wsEnabled = isWsMultiplayerEnabled();
  const wsClientRef = useRef<WsRoomClient | null>(null);
  const [wsRoomCode, setWsRoomCode] = useState<string>('');
  const [wsJoinInput, setWsJoinInput] = useState<string>('');
  const [wsSeat, setWsSeat] = useState<number | null>(null);
  const [wsStatus, setWsStatus] = useState<string>('idle');

  useEffect(() => {
    return () => {
      wsClientRef.current?.close();
      wsClientRef.current = null;
    };
  }, []);

  const ensureWsClient = useCallback(() => {
    if (wsClientRef.current) return wsClientRef.current;
    const client = createWsRoomClient({
      wsBaseUrl: getWsBaseUrl(),
      gameId: 'drop-four',
      onWelcome: (msg) => {
        setWsRoomCode(msg.roomCode);
        setWsSeat(msg.seat);
        setWsStatus('connected');
        if (msg.state) setState(msg.state as DropFourState);
      },
      onReconnected: (msg) => {
        setWsRoomCode(msg.roomCode);
        setWsSeat(msg.seat);
        setWsStatus('connected');
        if (msg.state) setState(msg.state as DropFourState);
      },
      onState: (msg) => {
        if (msg.state) setState(msg.state as DropFourState);
      },
      onMatchSettled: () => {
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
  }, []);

  const recordGameResult = useAppStore((s) => s.recordGameResult);
  const showToast = useAppStore((s) => s.showToast);
  const audio = useMemo(() => createArcadeAudioBridge(), []);

  const startFreshGame = useCallback(
    (nextMode: GameMode, nextPlayers: number) => {
      setAiThinking(false);
      if (nextMode === 'daily') {
        const puzzle = getDailyPuzzle(getUTCDateString()) as { board: number[] };
        const dailyState = newGame(2) as DropFourState;
        dailyState.g = [...puzzle.board];
        dailyState.turn = 0;
        setState(dailyState);
        return;
      }
      const count = nextMode === 'ai' ? 2 : nextPlayers;
      setState(newGame(count) as DropFourState);
    },
    [],
  );

  const handleModeChange = (nextMode: GameMode) => {
    setMode(nextMode);
    startFreshGame(nextMode, playerCount);
  };

  const handlePlayerCountChange = (count: number) => {
    setPlayerCount(count);
    startFreshGame(mode, count);
  };

  const applyColumnMove = useCallback(
    (col: number) => {
      setState((prev) => {
        if (prev.over) return prev;
        const next = cloneState(prev) as DropFourState;
        const moved = playMove(next, col);
        if (!moved) return prev;
        audio.drop();

        if (next.over) {
          const winner = next.win ? next.g[next.win[0]] : -1;
          const humanWon = mode === 'ai' || mode === 'daily' ? winner === 0 : winner >= 0;
          if (humanWon) {
            audio.win();
            triggerGlobalFx('confetti');
          } else if (next.draw) {
            audio.draw();
          }
          const today = getUTCDateString();
          recordGameResult({
            gameId: 'drop-four',
            won: humanWon,
            xp: humanWon ? 30 : 10,
            dailyKey: mode === 'daily' && humanWon ? `drop-four:${today}` : undefined,
          });
          appendDropFourMatchHistory({ mode, won: humanWon, moves: next.mv, ts: Date.now() });
          if (mode === 'daily' && humanWon) {
            recordDropFourDailyCompletion(today, { solved: true, movesUsed: next.mv });
          }
          if (next.draw) {
            showToast("It's a draw! +10 XP");
          } else if (winner >= 0) {
            showToast(`${NAMES[winner]} wins! +${humanWon ? 30 : 10} XP`);
          }
        }
        return next;
      });
    },
    [audio, mode, recordGameResult, showToast],
  );

  // Trigger AI move on player 1's turn in 'ai' mode
  useEffect(() => {
    if (mode !== 'ai' || state.over || state.turn !== 1) {
      setAiThinking(false);
      return;
    }
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const col = chooseAIMove(state, difficulty);
      setAiThinking(false);
      if (col !== null) {
        applyColumnMove(col);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [mode, state, difficulty, applyColumnMove]);

  const handleCellClick = (col: number) => {
    if (state.over || aiThinking) return;
    if (mode === 'online') {
      if (wsSeat !== null && state.turn !== wsSeat) return;
      wsClientRef.current?.sendMove({ col });
      return;
    }
    if (mode === 'ai' && state.turn !== 0) return;
    applyColumnMove(col);
  };

  const handleUndo = () => {
    if (state.history.length === 0 || aiThinking) return;
    const stepsToUndo = mode === 'ai' && state.turn === 0 && state.history.length >= 2 ? 2 : 1;
    const targetMoves = state.history.slice(0, state.history.length - stepsToUndo);
    const rebuilt = newGame(state.n) as DropFourState;
    for (const m of targetMoves) {
      playMove(rebuilt, m.c);
    }
    setState(rebuilt);
  };

  const winnerIdx = state.win ? state.g[state.win[0]] : -1;
  const winSet = new Set(state.win ?? []);

  let statusText = `${NAMES[state.turn]}'s Turn`;
  if (mode === 'ai') {
    statusText = state.turn === 0 ? 'Your Turn (Red)' : 'AI is thinking…';
  }
  if (state.over) {
    if (state.draw) {
      statusText = 'Game Over — Draw!';
    } else if (winnerIdx >= 0) {
      statusText =
        mode === 'ai'
          ? winnerIdx === 0
            ? 'You Win! 🎉'
            : 'AI Wins!'
          : `${NAMES[winnerIdx]} Wins! 🎉`;
    }
  }

  return (
    <div className="df-layout">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <Link to="/" className="btn btn-sm">
          ← Hub
        </Link>
        <h1 className="section-title" style={{ margin: 0 }}>
          🔴 Drop Four
        </h1>
        <span className="pill">Moves: {state.mv}</span>
      </div>

      <div className="card df-controls">
        <div className="df-seg" role="group" aria-label="Game mode">
          <button
            type="button"
            className={mode === 'ai' ? 'active' : ''}
            onClick={() => handleModeChange('ai')}
          >
            vs AI
          </button>
          <button
            type="button"
            className={mode === 'local' ? 'active' : ''}
            onClick={() => handleModeChange('local')}
          >
            Pass &amp; Play
          </button>
          <button
            type="button"
            className={mode === 'daily' ? 'active' : ''}
            onClick={() => handleModeChange('daily')}
          >
            Daily Drop
          </button>
          {wsEnabled ? (
            <button
              type="button"
              className={mode === 'online' ? 'active' : ''}
              onClick={() => handleModeChange('online')}
            >
              Online (WS)
            </button>
          ) : null}
        </div>

        {mode === 'online' && wsEnabled ? (
          <div className="df-seg" role="group" aria-label="Online WebSocket Room">
            <button
              type="button"
              onClick={async () => {
                const client = ensureWsClient();
                await client.connect();
                client.createRoom(playerCount);
              }}
            >
              Create Room
            </button>
            <input
              aria-label="Room Code"
              value={wsJoinInput}
              onChange={(e) => setWsJoinInput(e.target.value)}
              placeholder="CODE"
              maxLength={6}
            />
            <button
              type="button"
              onClick={async () => {
                const client = ensureWsClient();
                await client.connect();
                client.joinRoom(wsJoinInput);
              }}
            >
              Join
            </button>
            {wsStatus === 'disconnected' && wsRoomCode ? (
              <button
                type="button"
                onClick={async () => {
                  const client = ensureWsClient();
                  const sess = client.getSession();
                  if (sess.reconnectToken) {
                    await client.connect();
                    client.reconnect(wsRoomCode, sess.reconnectToken);
                  }
                }}
              >
                Reconnect
              </button>
            ) : null}
            {wsRoomCode ? <span className="pill">Room: {wsRoomCode}</span> : null}
          </div>
        ) : mode === 'daily' ? (
          <span className="pill">UTC Daily Puzzle ({getUTCDateString()})</span>
        ) : mode === 'ai' ? (
          <div className="df-seg" role="group" aria-label="AI Difficulty">
            {(['easy', 'medium', 'hard'] as Difficulty[]).map((level) => (
              <button
                key={level}
                type="button"
                className={difficulty === level ? 'active' : ''}
                onClick={() => setDifficulty(level)}
              >
                {level[0].toUpperCase() + level.slice(1)}
              </button>
            ))}
          </div>
        ) : (
          <div className="df-seg" role="group" aria-label="Player count">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                className={playerCount === n ? 'active' : ''}
                onClick={() => handlePlayerCountChange(n)}
              >
                {n}P
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="df-status-bar">
        <div className="row" style={{ gap: '10px' }}>
          <span
            className="df-turn-dot"
            style={{
              background: state.over
                ? winnerIdx >= 0
                  ? COLORS[winnerIdx]
                  : 'var(--mute)'
                : COLORS[state.turn],
            }}
          />
          <strong>{statusText}</strong>
        </div>

        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            disabled={state.history.length === 0 || aiThinking}
            onClick={handleUndo}
          >
            ↩ Undo
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => startFreshGame(mode, playerCount)}
          >
            New Game
          </button>
        </div>
      </div>

      <div className="df-board-wrap">
        <div
          className="df-board"
          style={{ gridTemplateColumns: `repeat(${state.cols}, minmax(0, 1fr))` }}
          role="grid"
          aria-label="Drop Four board"
        >
          {state.g.map((cell, idx) => {
            const col = idx % state.cols;
            const row = Math.floor(idx / state.cols);
            const isWin = winSet.has(idx);
            const isLast = state.last === idx;
            const color = cell >= 0 ? COLORS[cell] : undefined;

            return (
              <button
                key={idx}
                type="button"
                className={`df-cell ${isWin ? 'win' : ''} ${isLast ? 'last' : ''}`}
                style={color ? { background: color } : undefined}
                aria-label={`Row ${row + 1}, Column ${col + 1}${cell >= 0 ? `, ${NAMES[cell]}` : ', empty'}`}
                disabled={state.over || aiThinking}
                onClick={() => handleCellClick(col)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
