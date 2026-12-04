/**
 * Upgraded PeerJS WebRTC multiplayer client-host module for Drop Four.
 * Requires global `Peer` from PeerJS CDN when used in browser.
 */

const PEER_PREFIX = 'df4-';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CONNECT_TIMEOUT_MS = 20000;
const HOST_OPEN_TIMEOUT_MS = 15000;
const MOVE_TIMEOUT_MS = 8000;
const HEARTBEAT_INTERVAL_MS = 3000;
const HEALTH_CHECK_INTERVAL_MS = 2500;
const SLOW_THRESHOLD_MS = 10000;
const DISCONNECT_THRESHOLD_MS = 22000;
const MOVE_RATE_LIMIT_MS = 120;
const MAX_SEEN_REQUEST_IDS = 100;
const MAX_HOST_RETRIES = 5;

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function sanitizeName(name, fallback = 'Player') {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim().slice(0, 24);
  return trimmed || fallback;
}

function sanitizeAvatar(avatar, fallback = '🔴') {
  return typeof avatar === 'string' && avatar.trim() ? avatar.trim().slice(0, 8) : fallback;
}

function newGame(n) {
  const cols = n > 2 ? 8 : 7;
  const rows = n > 2 ? 7 : 6;
  return {
    n,
    cols,
    rows,
    g: Array(cols * rows).fill(-1),
    turn: 0,
    win: null,
    last: -1,
    over: false,
    draw: false,
    alone: false,
    started: true,
    mv: 0,
    gone: []
  };
}

function advanceTurn(s) {
  for (let k = 0; k < s.n; k++) {
    s.turn = (s.turn + 1) % s.n;
    if (!s.gone.includes(s.turn)) return;
  }
}

function checkWin(s, r, c) {
  const p = s.g[r * s.cols + c];
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [[r, c]];
    for (const d of [-1, 1]) {
      let rr = r + dr * d;
      let cc = c + dc * d;
      while (rr >= 0 && rr < s.rows && cc >= 0 && cc < s.cols && s.g[rr * s.cols + cc] === p) {
        cells.push([rr, cc]);
        rr += dr * d;
        cc += dc * d;
      }
    }
    if (cells.length >= 4) return cells.map(([a, b]) => a * s.cols + b);
  }
  return null;
}

function playMove(s, c) {
  if (!s || s.over || !Number.isInteger(c) || c < 0 || c >= s.cols) return false;
  for (let r = s.rows - 1; r >= 0; r--) {
    const idx = r * s.cols + c;
    if (s.g[idx] < 0) {
      s.g[idx] = s.turn;
      s.last = idx;
      s.mv++;
      const w = checkWin(s, r, c);
      if (w) {
        s.win = w;
        s.over = true;
      } else if (s.g.every(v => v >= 0)) {
        s.over = true;
        s.draw = true;
      } else {
        advanceTurn(s);
      }
      return true;
    }
  }
  return false;
}

export function validGameState(s) {
  if (!s || typeof s !== 'object') return false;
  if (!Number.isInteger(s.n) || s.n < 2 || s.n > 4) return false;
  if (!Number.isInteger(s.cols) || !Number.isInteger(s.rows)) return false;
  if (s.cols !== (s.n > 2 ? 8 : 7) || s.rows !== (s.n > 2 ? 7 : 6)) return false;
  if (!Array.isArray(s.g) || s.g.length !== s.cols * s.rows) return false;
  if (!s.g.every(v => Number.isInteger(v) && v >= -1 && v < s.n)) return false;
  if (!Number.isInteger(s.turn) || s.turn < 0 || s.turn >= s.n) return false;
  if (!Number.isInteger(s.mv) || s.mv < 0) return false;
  if (!Array.isArray(s.gone) || !s.gone.every(v => Number.isInteger(v) && v >= 0 && v < s.n)) return false;
  if (s.win !== null && (!Array.isArray(s.win) || !s.win.every(v => Number.isInteger(v) && v >= 0 && v < s.g.length))) return false;
  return typeof s.over === 'boolean' && typeof s.draw === 'boolean';
}

function normalizePlayerMeta(p, fallbackSeat = 0) {
  return {
    seat: Number.isInteger(p?.seat) ? p.seat : fallbackSeat,
    name: sanitizeName(p?.name, `Player ${fallbackSeat + 1}`),
    avatar: sanitizeAvatar(p?.avatar),
    ready: Boolean(p?.ready),
    connected: p?.connected !== false
  };
}

/**
 * Creates a PeerJS multiplayer network manager with clean lifecycle,
 * player metadata, heartbeat monitoring, and host-authoritative state.
 * @param {{
 *   onLobbyUpdate?: (lobby: object) => void,
 *   onGameState?: (state: object, meta: object) => void,
 *   onError?: (err: { code: string, message: string }) => void,
 *   onToast?: (msg: string) => void,
 *   onConnectionState?: (status: 'connecting'|'connected'|'slow'|'disconnected') => void,
 *   onLeft?: (reason: string) => void
 * }} [callbacks]
 */
export function createNetworkManager(callbacks = {}) {
  const cb = {
    onLobbyUpdate: typeof callbacks.onLobbyUpdate === 'function' ? callbacks.onLobbyUpdate : () => {},
    onGameState: typeof callbacks.onGameState === 'function' ? callbacks.onGameState : () => {},
    onError: typeof callbacks.onError === 'function' ? callbacks.onError : () => {},
    onToast: typeof callbacks.onToast === 'function' ? callbacks.onToast : () => {},
    onChat: typeof callbacks.onChat === 'function' ? callbacks.onChat : () => {},
    onConnectionState: typeof callbacks.onConnectionState === 'function' ? callbacks.onConnectionState : () => {},
    onLeft: typeof callbacks.onLeft === 'function' ? callbacks.onLeft : () => {}
  };

  let peer = null;
  let hostConn = null;
  let conns = [];
  let isHost = false;
  let roomCode = null;
  let mySeat = 0;
  let gameState = null;
  let hostPlayer = { seat: 0, name: 'Host', avatar: '🔴', ready: true, connected: true };
  let remotePlayers = [];
  let pendingMove = null;
  let lastMsgAt = 0;
  let connectionStatus = 'disconnected';
  let destroyed = false;
  let hostRetries = 0;
  let lastPlayerInfo = {};
  let hasOpenedHost = false;

  let connectTimer = null;
  let pendingTimer = null;
  let heartbeatTimer = null;
  let healthTimer = null;
  const auxTimers = new Set();

  function setConnState(next) {
    if (connectionStatus === next) return;
    connectionStatus = next;
    cb.onConnectionState(next);
  }

  function clearAllTimers() {
    if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
    for (const t of auxTimers) clearTimeout(t);
    auxTimers.clear();
  }

  function clearPendingMove() {
    pendingMove = null;
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function resetState() {
    clearAllTimers();
    clearPendingMove();

    for (const c of conns) {
      try { c.close(); } catch {}
    }
    conns = [];

    if (hostConn) {
      try { hostConn.close(); } catch {}
      hostConn = null;
    }

    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }

    isHost = false;
    roomCode = null;
    mySeat = 0;
    gameState = null;
    remotePlayers = [];
    lastMsgAt = 0;
    hasOpenedHost = false;
  }

  function buildHostPlayersList() {
    const list = [
      {
        seat: 0,
        name: hostPlayer.name,
        avatar: hostPlayer.avatar,
        ready: hostPlayer.ready,
        connected: true
      }
    ];

    for (const c of conns) {
      if (!c._meta) continue;
      list.push({
        seat: c._meta.seat,
        name: c._meta.name,
        avatar: c._meta.avatar,
        ready: c._meta.ready,
        connected: Boolean(c.open && c._meta.connected)
      });
    }

    list.sort((a, b) => a.seat - b.seat);
    return list;
  }

  function emitHostLobby() {
    const players = buildHostPlayersList();
    const canStart = players.length >= 2 && players.every(p => p.ready);
    const openConns = conns.filter(c => c.open);

    for (const c of openConns) {
      try {
        c.send({
          t: 'lobby',
          code: roomCode,
          you: c._meta.seat,
          players,
          canStart
        });
      } catch {}
    }

    cb.onLobbyUpdate({
      roomCode,
      isHost: true,
      mySeat: 0,
      players,
      canStart
    });
  }

  function sendStateToConn(c, rejected = false, requestId = null) {
    if (!c || !c.open || !gameState) return;
    try {
      c.send({
        t: 'state',
        s: gameState,
        you: c._meta.seat,
        players: buildHostPlayersList(),
        rej: Boolean(rejected),
        requestId: requestId || null
      });
    } catch {}
  }

  function broadcastState(targetConn = null, rejected = false, requestId = null) {
    if (!gameState) return;
    for (const c of conns) {
      if (!c.open) continue;
      const isTarget = targetConn && c === targetConn;
      sendStateToConn(c, isTarget ? rejected : false, isTarget ? requestId : null);
    }
  }

  function emitHostGameState(rejected = false, requestId = null) {
    cb.onGameState(gameState, {
      mySeat: 0,
      players: buildHostPlayersList(),
      rejected,
      requestId
    });
  }

  function handleGuestDisconnect(c) {
    const seat = c._meta?.seat;
    const name = c._meta?.name || `Player ${(seat ?? 0) + 1}`;

    if (!gameState) {
      conns = conns.filter(x => x !== c);
      conns.forEach((x, idx) => {
        if (x._meta) x._meta.seat = idx + 1;
      });
      cb.onToast(`${name} left the room`);
      emitHostLobby();
      return;
    }

    if (c._meta) c._meta.connected = false;
    cb.onToast(`${name} left the game`);

    if (Number.isInteger(seat) && !gameState.gone.includes(seat)) {
      gameState.gone.push(seat);
    }

    if (!gameState.over) {
      if (gameState.gone.length >= gameState.n - 1) {
        gameState.over = true;
        gameState.alone = true;
      } else if (gameState.turn === seat) {
        advanceTurn(gameState);
      }
    }

    broadcastState();
    emitHostGameState();
  }

  function startHostTimers() {
    const activePeer = peer;
    heartbeatTimer = setInterval(() => {
      if (destroyed || peer !== activePeer || !activePeer) return;
      const now = Date.now();
      for (const c of conns) {
        if (!c.open) continue;
        try { c.send({ t: 'ping', ts: now }); } catch {}
        if (gameState && !gameState.over) {
          sendStateToConn(c);
        }
      }
    }, HEARTBEAT_INTERVAL_MS);

    healthTimer = setInterval(() => {
      if (destroyed || peer !== activePeer || !activePeer) return;
      const openConns = conns.filter(c => c.open && c._meta);
      if (!openConns.length) {
        setConnState('connected');
        return;
      }
      const now = Date.now();
      const anySlow = openConns.some(c => now - c._meta.lastSeen > SLOW_THRESHOLD_MS);
      setConnState(anySlow ? 'slow' : 'connected');
    }, HEALTH_CHECK_INTERVAL_MS);
  }

  function startGuestHealthMonitor() {
    const activePeer = peer;
    healthTimer = setInterval(() => {
      if (destroyed || peer !== activePeer || !activePeer || !hostConn || !hostConn.open) return;
      const elapsed = Date.now() - lastMsgAt;
      if (elapsed > DISCONNECT_THRESHOLD_MS) {
        setConnState('disconnected');
      } else if (elapsed > SLOW_THRESHOLD_MS) {
        setConnState('slow');
      } else {
        setConnState('connected');
      }
    }, HEALTH_CHECK_INTERVAL_MS);
  }

  function requirePeerJS() {
    if (typeof globalThis.Peer === 'undefined') {
      cb.onError({ code: 'peerjs-missing', message: 'Online play needs an internet connection' });
      cb.onToast('Online play needs an internet connection');
      return false;
    }
    return true;
  }

  /**
   * Creates and hosts a new 4-char PeerJS room (or re-claims a specific code).
   * @param {{ name?: string, avatar?: string }} [playerInfo]
   * @param {{ code?: string }} [options]
   */
  function hostRoom(playerInfo = {}, options = {}) {
    if (destroyed) return;
    resetState();
    if (!requirePeerJS()) return;

    lastPlayerInfo = { ...playerInfo };
    isHost = true;
    mySeat = 0;
    hostPlayer = {
      seat: 0,
      name: sanitizeName(playerInfo.name, 'Host'),
      avatar: sanitizeAvatar(playerInfo.avatar),
      ready: true,
      connected: true
    };

    const requested = typeof options.code === 'string' ? options.code.toUpperCase().trim() : '';
    const code = /^[A-Z]{4}$/.test(requested) ? requested : generateRoomCode();
    roomCode = code;
    setConnState('connecting');

    const activePeer = new globalThis.Peer(PEER_PREFIX + code);
    peer = activePeer;

    connectTimer = setTimeout(() => {
      if (peer !== activePeer || destroyed) return;
      resetState();
      setConnState('disconnected');
      cb.onError({ code: 'host-timeout', message: 'Could not reach the matchmaking service' });
      cb.onToast('Could not reach the matchmaking service');
    }, HOST_OPEN_TIMEOUT_MS);

    activePeer.on('disconnected', () => {
      if (peer !== activePeer || destroyed) return;
      setConnState('slow');
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try { activePeer.reconnect(); } catch {}
      }
    });

    activePeer.on('error', err => {
      if (peer !== activePeer || destroyed) return;
      if (err?.type === 'unavailable-id' && hostRetries < MAX_HOST_RETRIES) {
        hostRetries += 1;
        clearAllTimers();
        try { activePeer.destroy(); } catch {}
        peer = null;
        hostRoom(playerInfo);
        return;
      }
      // Keep room alive on transient network/socket errors after initial open (e.g. mobile backgrounding)
      if (hasOpenedHost && (err?.type === 'network' || err?.type === 'socket-error' || err?.type === 'server-error' || err?.type === 'socket-closed')) {
        setConnState('disconnected');
        return;
      }
      resetState();
      setConnState('disconnected');
      cb.onError({ code: err?.type || 'peer-error', message: 'Could not reach the matchmaking service' });
      cb.onToast('Could not reach the matchmaking service');
    });

    activePeer.on('open', () => {
      if (peer !== activePeer || destroyed) return;
      hostRetries = 0;
      hasOpenedHost = true;
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      setConnState('connected');
      if (!heartbeatTimer && !healthTimer) startHostTimers();
      emitHostLobby();
    });

    activePeer.on('connection', c => {
      if (peer !== activePeer || destroyed) return;

      const openCount = conns.filter(x => x.open).length;
      if (gameState || openCount >= 3) {
        c.on('open', () => {
          try { c.send({ t: 'full' }); } catch {}
          const t = setTimeout(() => {
            auxTimers.delete(t);
            try { c.close(); } catch {}
          }, 300);
          auxTimers.add(t);
        });
        return;
      }

      const seat = conns.length + 1;
      c._meta = {
        seat,
        name: `Player ${seat + 1}`,
        avatar: '🔵',
        ready: false,
        connected: true,
        lastSeen: Date.now(),
        lastMoveAt: 0,
        seenRequestIds: new Set()
      };
      conns.push(c);

      c.on('open', () => {
        if (peer !== activePeer || destroyed) return;
        c._meta.lastSeen = Date.now();
        emitHostLobby();
      });

      c.on('data', msg => {
        if (peer !== activePeer || destroyed || !msg || typeof msg !== 'object') return;
        c._meta.lastSeen = Date.now();

        if (msg.t === 'pong') return;

        if (msg.t === 'chat' && msg.message && typeof msg.message.text === 'string') {
          const message = {
            gameId: 'drop-four',
            id: String(msg.message.id || '').slice(0, 64),
            name: c._meta.name,
            text: msg.message.text.slice(0, 160),
            at: Number(msg.message.at) || Date.now()
          };
          if (!message.id || !message.text.trim()) return;
          cb.onChat(message);
          for (const target of conns) {
            if (target.open) { try { target.send({ t: 'chat', message }); } catch {} }
          }
          return;
        }

        if (msg.t === 'hello') {
          c._meta.name = sanitizeName(msg.name, `Player ${c._meta.seat + 1}`);
          c._meta.avatar = sanitizeAvatar(msg.avatar, '🔵');
          if (!gameState) emitHostLobby();
          return;
        }

        if (msg.t === 'ready') {
          c._meta.ready = Boolean(msg.ready);
          if (!gameState) emitHostLobby();
          return;
        }

        if (msg.t === 'rematch') {
          cb.onToast(`${c._meta.name} wants a rematch!`);
          return;
        }

        if (msg.t === 'move' && gameState) {
          const reqId = typeof msg.requestId === 'string' ? msg.requestId.slice(0, 64) : null;
          if (reqId) {
            if (c._meta.seenRequestIds.has(reqId)) return;
            if (c._meta.seenRequestIds.size >= MAX_SEEN_REQUEST_IDS) {
              const oldest = c._meta.seenRequestIds.values().next().value;
              c._meta.seenRequestIds.delete(oldest);
            }
            c._meta.seenRequestIds.add(reqId);
          }

          const now = Date.now();
          if (now - c._meta.lastMoveAt < MOVE_RATE_LIMIT_MS) {
            sendStateToConn(c, true, reqId);
            return;
          }
          c._meta.lastMoveAt = now;

          const validCol = Number.isInteger(msg.c) && msg.c >= 0 && msg.c < gameState.cols;
          if (
            validCol &&
            !gameState.over &&
            gameState.turn === c._meta.seat &&
            !gameState.gone.includes(c._meta.seat) &&
            playMove(gameState, msg.c)
          ) {
            broadcastState(c, false, reqId);
            emitHostGameState(false, reqId);
          } else {
            sendStateToConn(c, true, reqId);
          }
        }
      });

      c.on('close', () => {
        if (peer !== activePeer || destroyed) return;
        handleGuestDisconnect(c);
      });

      c.on('error', () => {
        if (peer !== activePeer || destroyed) return;
        handleGuestDisconnect(c);
      });
    });
  }

  /**
   * Joins an existing 4-letter PeerJS room.
   * Connection timeout covers BOTH signaling server and peer data channel open.
   * @param {string} code
   * @param {{ name?: string, avatar?: string }} [playerInfo]
   */
  function joinRoom(code, playerInfo = {}) {
    if (destroyed) return;
    const cleanCode = typeof code === 'string' ? code.toUpperCase().trim() : '';
    if (cleanCode.length !== 4) {
      cb.onError({ code: 'invalid-code', message: 'Enter the 4-letter code' });
      cb.onToast('Enter the 4-letter code');
      return;
    }

    resetState();
    if (!requirePeerJS()) return;

    lastPlayerInfo = { ...playerInfo };
    isHost = false;
    roomCode = cleanCode;
    mySeat = 1;
    const guestName = sanitizeName(playerInfo.name, 'Player');
    const guestAvatar = sanitizeAvatar(playerInfo.avatar, '🔵');
    setConnState('connecting');

    const activePeer = new globalThis.Peer();
    peer = activePeer;

    activePeer.on('disconnected', () => {
      if (peer !== activePeer || destroyed) return;
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try { activePeer.reconnect(); } catch {}
      }
    });

    // Covers BOTH signaling server open AND data channel open.
    connectTimer = setTimeout(() => {
      if (peer !== activePeer || destroyed) return;
      resetState();
      setConnState('disconnected');
      cb.onError({ code: 'connect-timeout', message: 'Connection timed out. Please check the code and try again.' });
      cb.onToast('Connection timed out. Please check the code and try again.');
      cb.onLeft('timeout');
    }, CONNECT_TIMEOUT_MS);

    activePeer.on('error', err => {
      if (peer !== activePeer || destroyed) return;
      const notFound = err?.type === 'peer-unavailable';
      const message = notFound
        ? 'Room not found. Check the code.'
        : 'Connection problem. Please try again.';
      resetState();
      setConnState('disconnected');
      cb.onError({ code: err?.type || 'peer-error', message });
      cb.onToast(message);
      cb.onLeft(notFound ? 'not-found' : 'error');
    });

    activePeer.on('open', () => {
      if (peer !== activePeer || destroyed) return;
      const conn = activePeer.connect(PEER_PREFIX + cleanCode, {
        reliable: true,
        serialization: 'json'
      });
      hostConn = conn;

      conn.on('open', () => {
        if (peer !== activePeer || hostConn !== conn || destroyed) return;
        if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
        lastMsgAt = Date.now();
        setConnState('connected');
        startGuestHealthMonitor();

        try {
          conn.send({ t: 'hello', name: guestName, avatar: guestAvatar });
        } catch {}
      });

      conn.on('data', msg => {
        if (peer !== activePeer || hostConn !== conn || destroyed || !msg || typeof msg !== 'object') return;
        lastMsgAt = Date.now();
        if (connectionStatus === 'slow' || connectionStatus === 'disconnected') {
          setConnState('connected');
        }

        if (Number.isInteger(msg.you)) mySeat = msg.you;
        if (Array.isArray(msg.players)) {
          remotePlayers = msg.players.map((p, idx) => normalizePlayerMeta(p, idx));
        }

        if (msg.t === 'ping') {
          try { conn.send({ t: 'pong', ts: msg.ts }); } catch {}
          return;
        }

        if (msg.t === 'chat' && msg.message && typeof msg.message.text === 'string') {
          const message = {
            gameId: 'drop-four',
            id: String(msg.message.id || '').slice(0, 64),
            name: String(msg.message.name || 'Player').slice(0, 24),
            text: msg.message.text.slice(0, 160),
            at: Number(msg.message.at) || Date.now()
          };
          if (message.id && message.text.trim()) cb.onChat(message);
          return;
        }

        if (msg.t === 'full') {
          resetState();
          setConnState('disconnected');
          cb.onError({ code: 'room-full', message: 'That room is full or already started' });
          cb.onToast('That room is full or already started');
          cb.onLeft('full');
          return;
        }

        if (msg.t === 'kicked') {
          resetState();
          setConnState('disconnected');
          cb.onToast('You were removed from the room');
          cb.onLeft('kicked');
          return;
        }

        if (msg.t === 'lobby') {
          gameState = null;
          cb.onLobbyUpdate({
            roomCode,
            isHost: false,
            mySeat,
            players: remotePlayers,
            canStart: Boolean(msg.canStart)
          });
          return;
        }

        if (msg.t === 'state') {
          if (!validGameState(msg.s)) return;
          // Ignore stale heartbeat snapshots while awaiting move confirmation.
          if (pendingMove && !msg.rej && msg.s.mv <= pendingMove.baseMv) return;
          if (pendingMove && (msg.rej || msg.s.mv > pendingMove.baseMv)) {
            clearPendingMove();
          }
          gameState = msg.s;
          cb.onGameState(gameState, {
            mySeat,
            players: remotePlayers,
            rejected: Boolean(msg.rej),
            requestId: msg.requestId || null
          });
        }
      });

      conn.on('error', () => {
        if (peer !== activePeer || destroyed) return;
        resetState();
        setConnState('disconnected');
        cb.onError({ code: 'conn-error', message: 'Could not join the room. Please try again.' });
        cb.onToast('Could not join the room. Please try again.');
        cb.onLeft('error');
      });

      conn.on('close', () => {
        if (peer !== activePeer || destroyed) return;
        const wasConnecting = connectTimer !== null;
        resetState();
        setConnState('disconnected');
        if (wasConnecting) {
          cb.onToast('Could not join the room. Please try again.');
          cb.onLeft('connect-failed');
        } else {
          cb.onToast('The host left the game');
          cb.onLeft('host-left');
        }
      });
    });
  }

  /**
   * Sets ready status in the lobby for host or guest.
   * @param {boolean} ready
   */
  function setReady(ready) {
    if (destroyed || !peer) return;
    if (isHost) {
      hostPlayer.ready = Boolean(ready);
      if (!gameState) emitHostLobby();
    } else if (hostConn && hostConn.open) {
      try { hostConn.send({ t: 'ready', ready: Boolean(ready) }); } catch {}
    }
  }

  /**
   * Host-only: starts or restarts a game with all currently open connections.
   */
  function startGame() {
    if (destroyed || !isHost || !peer) return false;
    clearPendingMove();

    conns = conns.filter(c => {
      if (c.open) return true;
      try { c.close(); } catch {}
      return false;
    });
    conns.forEach((c, idx) => {
      if (c._meta) c._meta.seat = idx + 1;
    });

    if (!conns.length) {
      cb.onToast('No other players are connected');
      return false;
    }

    gameState = newGame(1 + conns.length);
    broadcastState();
    emitHostGameState();
    return true;
  }

  /**
   * Host-only: kicks a guest by seat number.
   * @param {number} seat
   */
  function kickGuest(seat) {
    if (destroyed || !isHost || !Number.isInteger(seat) || seat <= 0) return false;
    const target = conns.find(c => c._meta?.seat === seat);
    if (!target) return false;

    try { target.send({ t: 'kicked' }); } catch {}
    conns = conns.filter(c => c !== target);

    const t = setTimeout(() => {
      auxTimers.delete(t);
      try { target.close(); } catch {}
    }, 150);
    auxTimers.add(t);

    if (!gameState) {
      conns.forEach((c, idx) => {
        if (c._meta) c._meta.seat = idx + 1;
      });
      cb.onToast(`${target._meta?.name || 'Player'} was kicked`);
      emitHostLobby();
    } else {
      if (!gameState.gone.includes(seat)) gameState.gone.push(seat);
      if (!gameState.over) {
        if (gameState.gone.length >= gameState.n - 1) {
          gameState.over = true;
          gameState.alone = true;
        } else if (gameState.turn === seat) {
          advanceTurn(gameState);
        }
      }
      broadcastState();
      emitHostGameState();
    }
    return true;
  }

  /**
   * Requests a rematch (starts new game if host, or notifies host if guest).
   */
  function requestRematch() {
    if (destroyed || !peer) return false;
    if (isHost) {
      return startGame();
    }
    if (hostConn && hostConn.open) {
      try {
        hostConn.send({ t: 'rematch' });
        cb.onToast('Rematch requested');
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  /**
   * Submits a move in column `col` with requestId deduplication.
   * @param {number} col
   */
  function sendMove(col) {
    if (destroyed || !gameState || gameState.over) return false;
    if (!Number.isInteger(col) || col < 0 || col >= gameState.cols) return false;
    if (gameState.turn !== mySeat || gameState.gone.includes(mySeat)) return false;

    if (isHost) {
      if (playMove(gameState, col)) {
        broadcastState();
        emitHostGameState();
        return true;
      }
      return false;
    }

    if (!hostConn || !hostConn.open || pendingMove) return false;

    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    pendingMove = { id: requestId, baseMv: gameState.mv, t: Date.now() };

    try {
      hostConn.send({ t: 'move', c: col, requestId });
      pendingTimer = setTimeout(() => {
        if (pendingMove && pendingMove.id === requestId) {
          clearPendingMove();
          cb.onToast('Move confirmation timed out. Please try again.');
          cb.onGameState(gameState, {
            mySeat,
            players: remotePlayers,
            rejected: true,
            requestId
          });
        }
      }, MOVE_TIMEOUT_MS);
      return true;
    } catch {
      clearPendingMove();
      cb.onToast('Could not send your move. Check your connection.');
      return false;
    }
  }

  function sendChat(message) {
    if (destroyed || !message || typeof message.text !== 'string') return false;
    const payload = {
      id: String(message.id || '').slice(0, 64),
      name: sanitizeName(message.name, 'Player'),
      text: message.text.slice(0, 160),
      at: Number(message.at) || Date.now()
    };
    if (!payload.id || !payload.text.trim()) return false;
    if (isHost) {
      let delivered = false;
      for (const c of conns) {
        if (!c.open) continue;
        try { c.send({ t: 'chat', message: payload }); delivered = true; } catch {}
      }
      return delivered;
    }
    if (!hostConn || !hostConn.open) return false;
    try { hostConn.send({ t: 'chat', message: payload }); return true; } catch { return false; }
  }

  /**
   * Cleanly leaves the current room without reloading the page.
   */
  function leaveRoom(reason = 'left') {
    if (destroyed) return;
    resetState();
    setConnState('disconnected');
    cb.onLeft(reason);
  }

  /**
   * Permanently tears down the network manager, clearing all intervals, timeouts, and connections.
   */
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    resetState();
    setConnState('disconnected');
  }

  /**
   * Reconnects signaling or re-claims the room after mobile app-switching / minimize.
   */
  function ensureConnected() {
    if (destroyed || !roomCode) return;
    if (peer && !peer.destroyed) {
      if (peer.disconnected) {
        setConnState('connecting');
        try { peer.reconnect(); } catch {}
      }
      return;
    }
    if (isHost && !gameState) {
      const codeToRestore = roomCode;
      hostRoom(lastPlayerInfo, { code: codeToRestore });
    } else if (!isHost && !gameState) {
      const codeToRejoin = roomCode;
      joinRoom(codeToRejoin, lastPlayerInfo);
    }
  }

  return {
    hostRoom,
    joinRoom,
    ensureConnected,
    leaveRoom,
    setReady,
    startGame,
    kickGuest,
    requestRematch,
    sendMove,
    sendChat,
    destroy,
    getState: () => ({
      isHost,
      roomCode,
      mySeat,
      connectionStatus,
      gameState,
      players: isHost ? buildHostPlayersList() : remotePlayers
    })
  };
}
