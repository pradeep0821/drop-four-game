import {
  createGame,
  getValidMoves,
  playMove,
  chooseAIMove
} from './engine.js';

const PEER_PREFIX = 'df-uttt-';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STYLE_ID = 'uttt-scoped-styles';

const BOARD_LABELS = [
  'Top-Left', 'Top-Mid', 'Top-Right',
  'Mid-Left', 'Center', 'Mid-Right',
  'Bot-Left', 'Bot-Mid', 'Bot-Right'
];

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getScopedStyles() {
  return `
.uttt-root {
  --uttt-x: #ff4d6d;
  --uttt-x-soft: rgba(255, 77, 109, 0.12);
  --uttt-o: #3b82f6;
  --uttt-o-soft: rgba(59, 130, 246, 0.12);
  --uttt-accent: var(--bd, #7048e8);
  --uttt-accent-soft: var(--soft, #f3f0ff);
  --uttt-ink: var(--ink, #1f1638);
  --uttt-mute: var(--mute, #6a6280);
  --uttt-card: var(--card, #ffffff);
  --uttt-line: var(--line, #e2dcf0);
  --uttt-ok: var(--ok, #12b886);
  --uttt-warn: var(--warn, #f59f00);
  --uttt-err: var(--err, #e03131);
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  color: var(--uttt-ink);
  font-family: Fredoka, system-ui, -apple-system, sans-serif;
}

.uttt-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.uttt-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.uttt-title {
  font-size: 1.35rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.uttt-btn {
  appearance: none;
  border: 1.5px solid var(--uttt-line);
  background: var(--uttt-card);
  color: var(--uttt-ink);
  font-family: inherit;
  font-weight: 600;
  font-size: 0.9rem;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 14px;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.uttt-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: var(--uttt-accent);
}

.uttt-btn:active:not(:disabled) {
  transform: translateY(0);
}

.uttt-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.uttt-btn-primary {
  background: var(--uttt-accent);
  color: #fff;
  border-color: var(--uttt-accent);
}

.uttt-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.uttt-btn-sm {
  padding: 6px 10px;
  font-size: 0.82rem;
  border-radius: 10px;
}

.uttt-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  background: var(--uttt-card);
  padding: 6px;
  border-radius: 14px;
  border: 1px solid var(--uttt-line);
  margin-bottom: 14px;
}

.uttt-mode-tab {
  flex: 1 1 110px;
  min-height: 42px;
  border: none;
  background: transparent;
  color: var(--uttt-mute);
  font-family: inherit;
  font-weight: 600;
  font-size: 0.9rem;
  padding: 8px 12px;
  border-radius: 10px;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.15s ease, color 0.15s ease;
}

.uttt-mode-tab.is-active {
  background: var(--uttt-accent);
  color: #fff;
}

.uttt-subbar {
  background: var(--uttt-card);
  border: 1px solid var(--uttt-line);
  border-radius: 14px;
  padding: 10px 14px;
  margin-bottom: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.uttt-diff-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.uttt-pill {
  min-height: 38px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1.5px solid var(--uttt-line);
  background: transparent;
  color: var(--uttt-mute);
  font-family: inherit;
  font-weight: 600;
  font-size: 0.84rem;
  cursor: pointer;
  touch-action: manipulation;
}

.uttt-pill.is-active {
  background: var(--uttt-accent-soft);
  color: var(--uttt-accent);
  border-color: var(--uttt-accent);
}

.uttt-online-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.uttt-input {
  border: 1.5px solid var(--uttt-line);
  border-radius: 12px;
  min-height: 44px;
  padding: 8px 11px;
  font-family: inherit;
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  width: 104px;
  text-align: center;
  color: var(--uttt-ink);
  background: var(--uttt-card);
}

.uttt-code-badge {
  font-weight: 700;
  letter-spacing: 0.14em;
  padding: 5px 12px;
  border-radius: 10px;
  background: var(--uttt-accent-soft);
  color: var(--uttt-accent);
  border: 1px dashed var(--uttt-accent);
  font-size: 0.95rem;
}

.uttt-status-text {
  font-size: 0.86rem;
  color: var(--uttt-mute);
  font-weight: 500;
}

.uttt-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 290px;
  gap: 16px;
  align-items: start;
}

@media (max-width: 820px) {
  .uttt-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 520px) {
  .uttt-board-card {
    padding: 10px;
    border-radius: 18px;
  }
  .uttt-macro-grid {
    gap: 6px;
  }
  .uttt-micro-board {
    gap: 3px;
    padding: 4px;
    border-radius: 10px;
  }
  .uttt-cell {
    border-radius: 5px;
    font-size: clamp(0.8rem, 3.2vw, 1.1rem);
  }
}

.uttt-board-card {
  background: var(--uttt-card);
  border: 1px solid var(--uttt-line);
  border-radius: 18px;
  padding: 14px;
  box-shadow: 0 10px 28px rgba(31, 22, 56, 0.06);
}

.uttt-turn-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--uttt-accent-soft);
}

.uttt-turn-player {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 1rem;
}

.uttt-mark-badge {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 0.95rem;
  color: #fff;
}

.uttt-mark-badge.is-x { background: var(--uttt-x); }
.uttt-mark-badge.is-o { background: var(--uttt-o); }
.uttt-mark-badge.is-d { background: var(--uttt-mute); }

.uttt-turn-hint {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--uttt-accent);
}

.uttt-macro-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  aspect-ratio: 1 / 1;
}

.uttt-micro-board {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 6px;
  border-radius: 12px;
  background: #f8f7fc;
  border: 2px solid var(--uttt-line);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease, opacity 0.16s ease;
}

.uttt-micro-board.is-active {
  border-color: var(--uttt-accent);
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(112, 72, 232, 0.2), 0 6px 16px rgba(112, 72, 232, 0.14);
}

.uttt-micro-board.is-dimmed {
  opacity: 0.62;
}

.uttt-micro-board.is-win-line {
  border-color: var(--uttt-ok);
  box-shadow: 0 0 0 3px rgba(18, 184, 134, 0.28);
  animation: utttPulse 1.3s ease-in-out infinite alternate;
}

@keyframes utttPulse {
  from { transform: scale(1); }
  to { transform: scale(1.018); }
}

.uttt-cell {
  appearance: none;
  border: 1px solid rgba(31, 22, 56, 0.08);
  background: #ffffff;
  border-radius: 7px;
  font-family: inherit;
  font-weight: 800;
  font-size: clamp(0.85rem, 2.5vw, 1.25rem);
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  transition: background 0.12s ease, transform 0.1s ease;
}

.uttt-cell:hover:not(:disabled) {
  background: var(--uttt-accent-soft);
  transform: scale(1.04);
}

.uttt-cell:disabled {
  cursor: default;
}

.uttt-cell.is-x { color: var(--uttt-x); }
.uttt-cell.is-o { color: var(--uttt-o); }

.uttt-cell.is-last {
  background: rgba(245, 159, 0, 0.16);
  border-color: var(--uttt-warn);
}

.uttt-board-overlay {
  position: absolute;
  inset: 0;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: clamp(2.1rem, 7vw, 3.4rem);
  pointer-events: none;
  backdrop-filter: blur(1px);
}

.uttt-board-overlay.is-x {
  background: rgba(255, 77, 109, 0.16);
  color: var(--uttt-x);
}

.uttt-board-overlay.is-o {
  background: rgba(59, 130, 246, 0.16);
  color: var(--uttt-o);
}

.uttt-board-overlay.is-d {
  background: rgba(106, 98, 128, 0.14);
  color: var(--uttt-mute);
  font-size: clamp(1.4rem, 4.5vw, 2rem);
}

.uttt-sidebar {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.uttt-panel {
  background: var(--uttt-card);
  border: 1px solid var(--uttt-line);
  border-radius: 16px;
  padding: 12px 14px;
}

.uttt-panel-title {
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--uttt-mute);
  margin-bottom: 8px;
}

.uttt-stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  text-align: center;
}

.uttt-stat-box {
  background: #f8f7fc;
  border-radius: 10px;
  padding: 8px 6px;
}

.uttt-stat-val {
  font-size: 1.15rem;
  font-weight: 700;
}

.uttt-stat-lbl {
  font-size: 0.74rem;
  color: var(--uttt-mute);
}

.uttt-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.uttt-actions .uttt-btn {
  flex: 1 1 110px;
}

.uttt-history-list {
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 0.82rem;
}

.uttt-history-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 8px;
  border-radius: 8px;
  background: #f8f7fc;
}

.uttt-history-empty {
  color: var(--uttt-mute);
  font-size: 0.84rem;
  text-align: center;
  padding: 12px 0;
}

.uttt-toast {
  margin-top: 8px;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--uttt-ok);
  min-height: 1.2em;
}
`;
}

export function mount(container, ctx = {}) {
  let destroyed = false;
  const timers = new Set();

  // Inject scoped stylesheet once
  let styleEl = document.getElementById(STYLE_ID);
  let createdStyle = false;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = getScopedStyles();
    document.head.appendChild(styleEl);
    createdStyle = true;
  }

  // App state
  let mode = (ctx?.initialMode === 'local' || ctx?.initialMode === 'online' || ctx?.initialMode === 'ai')
    ? ctx.initialMode
    : 'ai'; // 'local' | 'ai' | 'online'
  let difficulty = 'medium'; // 'easy' | 'medium' | 'hard'
  let aiSide = 'O'; // human is X, AI is O
  let game = createGame();
  let aiThinking = false;
  let toastMsg = '';

  // Session stats + optional arcade stats
  const sessionStats = { wins: 0, losses: 0, draws: 0 };

  // Online PeerJS state
  let peer = null;
  let conn = null;
  let onlineRole = null; // 'host' | 'guest' | null
  let myOnlineMark = 'X';
  let roomCode = '';
  let joinInput = '';
  let onlineStatus = 'Host a room or enter a 4-char code to join.';
  let onlineConnected = false;

  // Check URL for ?uttt=CODE invite
  try {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('uttt');
    if (codeParam && /^[A-Za-z0-9]{4}$/.test(codeParam.trim())) {
      mode = 'online';
      joinInput = codeParam.trim().toUpperCase();
    }
  } catch {
    // ignore URL parsing errors
  }

  function addTimer(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!destroyed) fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clearAllTimers() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  }

  function showToast(msg) {
    toastMsg = msg;
    render();
    addTimer(() => {
      if (toastMsg === msg) {
        toastMsg = '';
        render();
      }
    }, 2400);
  }

  function cleanupNetwork() {
    if (conn) {
      try { conn.close(); } catch { /* ignore */ }
      conn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch { /* ignore */ }
      peer = null;
    }
    onlineRole = null;
    onlineConnected = false;
    roomCode = '';
    onlineStatus = 'Host a room or enter a 4-char code to join.';
  }

  function serializeState(s) {
    return {
      boards: s.boards.map((b) => b.slice()),
      macro: s.macro.slice(),
      turn: s.turn,
      activeBoard: s.activeBoard,
      winner: s.winner,
      winLine: s.winLine ? s.winLine.slice() : null,
      moves: s.moves.slice()
    };
  }

  function applySerializedState(data) {
    if (!data || !Array.isArray(data.boards) || !Array.isArray(data.macro)) return;
    game = {
      boards: data.boards.map((b) => b.slice()),
      macro: data.macro.slice(),
      turn: data.turn,
      activeBoard: data.activeBoard,
      winner: data.winner,
      winLine: Array.isArray(data.winLine) ? data.winLine.slice() : null,
      moves: Array.isArray(data.moves) ? data.moves.slice() : []
    };
  }

  function onGameChatSend(event) {
    if (event.detail?.gameId === 'ultimate-tic-tac-toe' && mode === 'online') {
      sendNet({ type: 'chat', message: event.detail.message });
    }
  }
  window.addEventListener('gamechat:send', onGameChatSend);

  function sendNet(payload) {
    if (conn && conn.open) {
      try {
        conn.send(payload);
      } catch {
        // ignore send errors
      }
    }
  }

  function recordOutcomeIfFinished() {
    if (!game.winner) return;
    let result = 'win';
    if (mode === 'ai') {
      if (game.winner === 'D') { sessionStats.draws++; result = 'draw'; }
      else if (game.winner === aiSide) { sessionStats.losses++; result = 'loss'; }
      else { sessionStats.wins++; result = 'win'; }
    } else if (mode === 'online') {
      if (game.winner === 'D') { sessionStats.draws++; result = 'draw'; }
      else if (game.winner === myOnlineMark) { sessionStats.wins++; result = 'win'; }
      else { sessionStats.losses++; result = 'loss'; }
    } else {
      if (game.winner === 'D') { sessionStats.draws++; result = 'draw'; }
      else { sessionStats.wins++; result = 'win'; }
    }
    try {
      ctx?.recordArcadeResult?.({
        gameId: 'ultimate-tic-tac-toe',
        mode,
        result,
        xpBase: result === 'win' ? 40 : result === 'draw' ? 20 : 12,
        statsPatch: {
          moves: Array.isArray(game.moves) ? game.moves.length : 0,
          aiBestDifficulty: mode === 'ai' && result === 'win' ? difficulty : undefined,
        },
      });
    } catch {
      // Ignore host callback errors
    }
  }

  function getStatsDisplay() {
    const arcade = typeof ctx.getArcadeStats === 'function'
      ? ctx.getArcadeStats('ultimate-tic-tac-toe')
      : null;
    if (arcade && typeof arcade === 'object') {
      return {
        wins: Number(arcade.wins || 0) + sessionStats.wins,
        losses: Number(arcade.losses || 0) + sessionStats.losses,
        draws: Number(arcade.draws || 0) + sessionStats.draws
      };
    }
    return sessionStats;
  }

  function resetGame({ broadcast = true } = {}) {
    aiThinking = false;
    game = createGame();
    if (mode === 'online' && onlineRole === 'host' && broadcast && onlineConnected) {
      sendNet({ type: 'state', state: serializeState(game) });
    }
    render();
  }

  function triggerAIMoveIfNeeded() {
    if (destroyed || mode !== 'ai' || game.winner !== null || game.turn !== aiSide) return;
    aiThinking = true;
    render();
    addTimer(() => {
      if (destroyed || mode !== 'ai' || game.winner !== null || game.turn !== aiSide) {
        aiThinking = false;
        return;
      }
      const move = chooseAIMove(game, difficulty);
      aiThinking = false;
      if (move) {
        playMove(game, move.board, move.cell);
        recordOutcomeIfFinished();
      }
      render();
    }, 180);
  }

  function handleCellClick(boardIdx, cellIdx) {
    if (game.winner !== null || aiThinking) return;

    if (mode === 'ai' && game.turn === aiSide) return;

    if (mode === 'online') {
      if (!onlineConnected) return;
      if (game.turn !== myOnlineMark) return;

      if (onlineRole === 'guest') {
        // Guest sends move request to authoritative host
        sendNet({ type: 'move', board: boardIdx, cell: cellIdx });
        return;
      }

      // Host validates and broadcasts
      if (playMove(game, boardIdx, cellIdx)) {
        recordOutcomeIfFinished();
        sendNet({ type: 'state', state: serializeState(game) });
        render();
      }
      return;
    }

    // Local or AI human turn
    if (playMove(game, boardIdx, cellIdx)) {
      recordOutcomeIfFinished();
      render();
      triggerAIMoveIfNeeded();
    }
  }

  function getPeerConstructor() {
    if (typeof ctx.getPeerClass === 'function') {
      return ctx.getPeerClass();
    }
    return typeof globalThis.Peer === 'function' ? globalThis.Peer : null;
  }

  function checkOnlineAvailable() {
    if (typeof ctx.isOnline === 'function' && !ctx.isOnline()) {
      onlineStatus = 'You appear to be offline. Connect to internet for Online Duel.';
      render();
      return false;
    }
    const PeerCtor = getPeerConstructor();
    if (!PeerCtor) {
      onlineStatus = 'PeerJS is unavailable in this environment.';
      render();
      return false;
    }
    return PeerCtor;
  }

  function bindConnection(connection, role) {
    conn = connection;
    conn.on('open', () => {
      if (destroyed) return;
      onlineConnected = true;
      onlineStatus = role === 'host'
        ? 'Friend connected! You play as X.'
        : 'Connected to host! You play as O.';
      if (role === 'host') {
        game = createGame();
        sendNet({ type: 'state', state: serializeState(game) });
      }
      render();
    });

    conn.on('data', (msg) => {
      if (destroyed || !msg || typeof msg !== 'object') return;
      if (msg.type === 'chat' && msg.message && typeof msg.message.text === 'string') {
        window.dispatchEvent(new CustomEvent('dropfour:chat', { detail: { gameId: 'ultimate-tic-tac-toe', ...msg.message } }));
        return;
      }
      if (role === 'host') {
        if (msg.type === 'move') {
          if (game.turn === 'O' && game.winner === null) {
            const ok = playMove(game, msg.board, msg.cell);
            if (ok) {
              recordOutcomeIfFinished();
            }
          }
          // Host always replies with authoritative state
          sendNet({ type: 'state', state: serializeState(game) });
          render();
        } else if (msg.type === 'rematch-request') {
          resetGame({ broadcast: true });
          showToast('Friend started a rematch!');
        }
      } else {
        if (msg.type === 'state' && msg.state) {
          const prevWinner = game.winner;
          applySerializedState(msg.state);
          if (!prevWinner && game.winner) {
            recordOutcomeIfFinished();
          }
          render();
        }
      }
    });

    conn.on('close', () => {
      if (destroyed) return;
      onlineConnected = false;
      onlineStatus = 'Friend disconnected.';
      render();
    });

    conn.on('error', () => {
      if (destroyed) return;
      onlineConnected = false;
      onlineStatus = 'Connection error.';
      render();
    });
  }

  function startHostRoom() {
    const PeerCtor = checkOnlineAvailable();
    if (!PeerCtor) return;
    cleanupNetwork();

    onlineRole = 'host';
    myOnlineMark = 'X';
    roomCode = generateRoomCode();
    onlineStatus = `Creating room ${roomCode}...`;
    render();

    try {
      peer = new PeerCtor(PEER_PREFIX + roomCode);
    } catch {
      onlineStatus = 'Failed to initialize PeerJS host.';
      cleanupNetwork();
      render();
      return;
    }

    peer.on('open', () => {
      if (destroyed) return;
      onlineStatus = `Waiting for friend to join room ${roomCode}...`;
      render();
    });

    peer.on('connection', (incoming) => {
      if (destroyed) return;
      if (conn && conn.open) {
        try { incoming.close(); } catch { /* ignore */ }
        return;
      }
      bindConnection(incoming, 'host');
    });

    peer.on('disconnected', () => {
      if (destroyed || !peer || peer.destroyed) return;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try { peer.reconnect(); } catch { /* ignore */ }
      }
    });

    peer.on('error', (err) => {
      if (destroyed) return;
      onlineStatus = `Room error: ${err?.type || 'connection failed'}`;
      render();
    });
  }

  function joinRoom(codeRaw) {
    const code = String(codeRaw || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      onlineStatus = 'Enter a valid 4-character room code.';
      render();
      return;
    }

    const PeerCtor = checkOnlineAvailable();
    if (!PeerCtor) return;
    cleanupNetwork();

    onlineRole = 'guest';
    myOnlineMark = 'O';
    roomCode = code;
    onlineStatus = `Connecting to room ${code}...`;
    render();

    try {
      peer = new PeerCtor();
    } catch {
      onlineStatus = 'Failed to initialize PeerJS client.';
      cleanupNetwork();
      render();
      return;
    }

    peer.on('open', () => {
      if (destroyed) return;
      const out = peer.connect(PEER_PREFIX + code, { reliable: true });
      bindConnection(out, 'guest');
    });

    peer.on('disconnected', () => {
      if (destroyed || !peer || peer.destroyed) return;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try { peer.reconnect(); } catch { /* ignore */ }
      }
    });

    peer.on('error', (err) => {
      if (destroyed) return;
      onlineConnected = false;
      onlineStatus = `Could not join ${code}: ${err?.type || 'room not found'}`;
      render();
    });
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg),
        () => showToast('Copy failed — copy manually.')
      );
    } else {
      showToast('Clipboard unavailable.');
    }
  }

  function shareInviteLink() {
    if (!roomCode) return;
    const url = new URL(window.location.href);
    url.searchParams.set('uttt', roomCode);
    copyText(url.toString(), `Invite link (${roomCode}) copied!`);
  }

  function shareResults() {
    const emojiMap = { X: '❌', O: '⭕', D: '➖', null: '⬜' };
    const rows = [0, 3, 6].map((r) =>
      [0, 1, 2].map((c) => emojiMap[String(game.macro[r + c])]).join('')
    );
    const outcome = game.winner === 'D'
      ? 'Draw!'
      : game.winner
        ? `${game.winner} Won!`
        : `In Progress (${game.moves.length} moves)`;
    const text = `Ultimate Tic Tac Toe — ${outcome}\n${rows.join('\n')}`;
    copyText(text, 'Results copied to clipboard!');
  }

  function switchMode(nextMode) {
    if (mode === nextMode) return;
    cleanupNetwork();
    mode = nextMode;
    resetGame({ broadcast: false });
  }

  function render() {
    if (destroyed) return;
    const validMoves = getValidMoves(game);
    const validSet = new Set(validMoves.map((m) => `${m.board}:${m.cell}`));
    const lastMove = game.moves.length > 0 ? game.moves[game.moves.length - 1] : null;
    const stats = getStatsDisplay();

    const canHumanAct =
      game.winner === null &&
      !aiThinking &&
      (mode === 'local' ||
        (mode === 'ai' && game.turn !== aiSide) ||
        (mode === 'online' && onlineConnected && game.turn === myOnlineMark));

    let turnLabel = '';
    let hintLabel = '';
    if (game.winner === 'D') {
      turnLabel = 'Match Draw!';
      hintLabel = `Finished in ${game.moves.length} moves`;
    } else if (game.winner) {
      turnLabel = `Player ${game.winner} Wins!`;
      hintLabel = '3-in-a-row on the macro board';
    } else if (mode === 'online' && !onlineConnected) {
      turnLabel = 'Waiting for opponent';
      hintLabel = onlineStatus;
    } else if (aiThinking) {
      turnLabel = `AI (${aiSide}) is thinking...`;
      hintLabel = difficulty.toUpperCase();
    } else {
      const who =
        mode === 'ai'
          ? game.turn === aiSide
            ? `AI (${game.turn})`
            : `Your Turn (${game.turn})`
          : mode === 'online'
            ? game.turn === myOnlineMark
              ? `Your Turn (${myOnlineMark})`
              : `Friend's Turn (${game.turn})`
            : `Player ${game.turn}'s Turn`;
      turnLabel = who;
      hintLabel =
        game.activeBoard !== null && game.macro[game.activeBoard] === null
          ? `Must play in ${BOARD_LABELS[game.activeBoard]} (#${game.activeBoard + 1})`
          : 'Free choice — any open board!';
    }

    const markClass =
      game.winner === 'D' ? 'is-d' : (game.winner || game.turn) === 'X' ? 'is-x' : 'is-o';
    const markGlyph = game.winner === 'D' ? 'D' : game.winner || game.turn;

    let subbarHtml = '';
    if (mode === 'ai') {
      subbarHtml = `
        <div class="uttt-diff-group">
          <span class="uttt-status-text">AI Difficulty:</span>
          ${['easy', 'medium', 'hard']
            .map(
              (d) =>
                `<button type="button" class="uttt-pill ${difficulty === d ? 'is-active' : ''}" data-diff="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`
            )
            .join('')}
        </div>
        <span class="uttt-status-text">You: <strong>X</strong> · AI: <strong>O</strong></span>
      `;
    } else if (mode === 'online') {
      subbarHtml = `
        <div class="uttt-online-controls">
          <button type="button" class="uttt-btn uttt-btn-sm uttt-btn-primary" data-action="host">Host Room</button>
          <input type="text" maxlength="4" class="uttt-input" placeholder="CODE" value="${escapeHtml(joinInput)}" data-role="join-input" aria-label="4-character room code" />
          <button type="button" class="uttt-btn uttt-btn-sm" data-action="join">Join</button>
          ${roomCode ? `<span class="uttt-code-badge">${escapeHtml(roomCode)}</span>` : ''}
          ${roomCode && onlineRole === 'host' ? `<button type="button" class="uttt-btn uttt-btn-sm" data-action="copy-invite">Copy Invite</button>` : ''}
          ${onlineRole ? `<button type="button" class="uttt-btn uttt-btn-sm" data-action="leave-online">Leave</button>` : ''}
        </div>
        <div class="uttt-status-text">${escapeHtml(onlineStatus)}</div>
      `;
    } else {
      subbarHtml = `
        <span class="uttt-status-text">Pass &amp; Play on the same device. X moves first.</span>
        <span class="uttt-status-text">Moves: <strong>${game.moves.length}</strong></span>
      `;
    }

    const boardsHtml = game.boards
      .map((cells, bIdx) => {
        const claimed = game.macro[bIdx];
        const isPlayableBoard =
          game.winner === null &&
          claimed === null &&
          (game.activeBoard === null ||
            game.macro[game.activeBoard] !== null ||
            game.activeBoard === bIdx);
        const isWinLineBoard = Array.isArray(game.winLine) && game.winLine.includes(bIdx);

        const boardClasses = [
          'uttt-micro-board',
          isWinLineBoard ? 'is-win-line' : '',
          isPlayableBoard ? 'is-active' : game.winner === null ? 'is-dimmed' : ''
        ]
          .filter(Boolean)
          .join(' ');

        const cellsHtml = cells
          .map((val, cIdx) => {
            const canClick = canHumanAct && validSet.has(`${bIdx}:${cIdx}`);
            const isLast = lastMove && lastMove.board === bIdx && lastMove.cell === cIdx;
            const cls = [
              'uttt-cell',
              val === 'X' ? 'is-x' : val === 'O' ? 'is-o' : '',
              isLast ? 'is-last' : ''
            ]
              .filter(Boolean)
              .join(' ');
            return `<button type="button" class="${cls}" data-board="${bIdx}" data-cell="${cIdx}" ${canClick ? '' : 'disabled'} aria-label="Board ${bIdx + 1} Cell ${cIdx + 1}${val ? ' ' + val : ''}">${val || ''}</button>`;
          })
          .join('');

        const overlayHtml = claimed
          ? `<div class="uttt-board-overlay is-${claimed.toLowerCase()}">${claimed === 'D' ? 'DRAW' : claimed}</div>`
          : '';

        return `<div class="${boardClasses}" data-macro-idx="${bIdx}">${cellsHtml}${overlayHtml}</div>`;
      })
      .join('');

    const historyHtml =
      game.moves.length === 0
        ? `<div class="uttt-history-empty">No moves yet. Make the opening move!</div>`
        : game.moves
            .slice()
            .reverse()
            .map((m, revIdx) => {
              const num = game.moves.length - revIdx;
              const badge = m.claimed
                ? `<strong>${m.claimed === 'D' ? 'Draw' : 'Won B' + (m.board + 1)}</strong>`
                : '';
              return `
                <div class="uttt-history-item">
                  <span>#${num} <strong>${m.player}</strong> → B${m.board + 1}·C${m.cell + 1}</span>
                  <span>${badge}</span>
                </div>
              `;
            })
            .join('');

    container.innerHTML = `
      <div class="uttt-root">
        <header class="uttt-header">
          <div class="uttt-title-wrap">
            <button type="button" class="uttt-btn uttt-btn-sm" data-action="exit">← Hub</button>
            <h2 class="uttt-title">Ultimate Tic Tac Toe</h2>
          </div>
          <div class="uttt-actions" style="flex:0 0 auto;">
            <button type="button" class="uttt-btn uttt-btn-sm" data-action="rematch">${mode === 'online' && onlineRole === 'guest' ? 'Request Rematch' : 'Rematch'}</button>
            <button type="button" class="uttt-btn uttt-btn-sm" data-action="share">Share Results</button>
          </div>
        </header>

        <div class="uttt-modes" role="tablist" aria-label="Game Mode">
          <button type="button" class="uttt-mode-tab ${mode === 'local' ? 'is-active' : ''}" data-mode="local">Local 2-Player</button>
          <button type="button" class="uttt-mode-tab ${mode === 'ai' ? 'is-active' : ''}" data-mode="ai">Practice vs AI</button>
          <button type="button" class="uttt-mode-tab ${mode === 'online' ? 'is-active' : ''}" data-mode="online">Online Friend Duel</button>
        </div>

        <div class="uttt-subbar">${subbarHtml}</div>

        <div class="uttt-layout">
          <section class="uttt-board-card">
            <div class="uttt-turn-banner">
              <div class="uttt-turn-player">
                <span class="uttt-mark-badge ${markClass}">${markGlyph}</span>
                <span>${escapeHtml(turnLabel)}</span>
              </div>
              <div class="uttt-turn-hint">${escapeHtml(hintLabel)}</div>
            </div>
            <div class="uttt-macro-grid" role="grid" aria-label="Ultimate Tic Tac Toe Board">
              ${boardsHtml}
            </div>
          </section>

          <aside class="uttt-sidebar">
            <div class="uttt-panel">
              <div class="uttt-panel-title">Match Statistics</div>
              <div class="uttt-stats-grid">
                <div class="uttt-stat-box">
                  <div class="uttt-stat-val">${stats.wins}</div>
                  <div class="uttt-stat-lbl">Wins</div>
                </div>
                <div class="uttt-stat-box">
                  <div class="uttt-stat-val">${stats.losses}</div>
                  <div class="uttt-stat-lbl">Losses</div>
                </div>
                <div class="uttt-stat-box">
                  <div class="uttt-stat-val">${stats.draws}</div>
                  <div class="uttt-stat-lbl">Draws</div>
                </div>
              </div>
              <div class="uttt-toast" aria-live="polite">${escapeHtml(toastMsg)}</div>
            </div>

            <div class="uttt-panel">
              <div class="uttt-panel-title">Move History (${game.moves.length})</div>
              <div class="uttt-history-list">${historyHtml}</div>
            </div>
          </aside>
        </div>
      </div>
    `;
  }

  function onClick(e) {
    const target = e.target.closest('button');
    if (!target || !container.contains(target)) return;

    if (target.dataset.board !== undefined && target.dataset.cell !== undefined) {
      handleCellClick(Number(target.dataset.board), Number(target.dataset.cell));
      return;
    }

    if (target.dataset.mode) {
      switchMode(target.dataset.mode);
      return;
    }

    if (target.dataset.diff) {
      difficulty = target.dataset.diff;
      resetGame({ broadcast: false });
      return;
    }

    const action = target.dataset.action;
    if (action === 'exit') {
      if (typeof ctx.onExit === 'function') ctx.onExit();
    } else if (action === 'rematch') {
      if (mode === 'online' && onlineRole === 'guest') {
        sendNet({ type: 'rematch-request' });
        showToast('Rematch requested...');
      } else {
        resetGame({ broadcast: true });
      }
    } else if (action === 'share') {
      shareResults();
    } else if (action === 'host') {
      startHostRoom();
    } else if (action === 'join') {
      joinRoom(joinInput);
    } else if (action === 'copy-invite') {
      shareInviteLink();
    } else if (action === 'leave-online') {
      cleanupNetwork();
      resetGame({ broadcast: false });
    }
  }

  function onInput(e) {
    if (e.target && e.target.dataset && e.target.dataset.role === 'join-input') {
      joinInput = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      e.target.value = joinInput;
    }
  }

  container.addEventListener('click', onClick);
  function onVisibilityReconnect() {
    if (destroyed || !peer || peer.destroyed) return;
    if (document.visibilityState === 'visible' && peer.disconnected) {
      try { peer.reconnect(); } catch { /* ignore */ }
    }
  }
  document.addEventListener('visibilitychange', onVisibilityReconnect);

  container.addEventListener('input', onInput);

  render();

  return {
    destroy() {
      destroyed = true;
      window.removeEventListener('gamechat:send', onGameChatSend);
      document.removeEventListener('visibilitychange', onVisibilityReconnect);
      clearAllTimers();
      cleanupNetwork();
      container.removeEventListener('click', onClick);
      container.removeEventListener('input', onInput);
      container.innerHTML = '';
      if (createdStyle && styleEl && styleEl.parentNode) {
        styleEl.parentNode.removeChild(styleEl);
      }
    }
  };
}
