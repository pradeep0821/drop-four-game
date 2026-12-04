/**
 * Host-authoritative PeerJS WebRTC multiplayer manager for Drift Dash (2-4 players).
 *
 * Note: PeerJS uses public WebRTC signaling (0.peerjs.com) and STUN servers by default.
 * Some symmetric-NAT mobile carrier or strict corporate networks may block direct
 * peer-to-peer ICE candidates and require a TURN relay server in `peerOptions.config.iceServers`.
 */

export const PEER_PREFIX = 'df-drift-';
export const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const MAX_PLAYERS = 4;
const MAX_HOST_RETRIES = 5;
const HOST_OPEN_TIMEOUT_MS = 15000;
const CONNECT_TIMEOUT_MS = 20000;
const HEARTBEAT_INTERVAL_MS = 4000;
const HEALTH_CHECK_INTERVAL_MS = 3000;
const DISCONNECT_THRESHOLD_MS = 20000;

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

const TRANSIENT_PEER_ERRORS = new Set([
  'network',
  'server-error',
  'socket-error',
  'socket-closed',
  'webrtc',
  'peer-unavailable'
]);

/**
 * Generates a 4-character room code using unambiguous uppercase letters.
 * @returns {string}
 */
export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function sanitizeCode(code) {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

function sanitizeName(name, fallback = 'Player') {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim().slice(0, 24);
  return trimmed || fallback;
}

function sanitizeAvatar(avatar, fallback = '🏎️') {
  if (typeof avatar !== 'string') return fallback;
  const trimmed = avatar.trim().slice(0, 8);
  return trimmed || fallback;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function isPageVisible() {
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

function safeCall(fn, ...args) {
  if (typeof fn === 'function') {
    fn(...args);
  }
}

/**
 * Creates a host-authoritative PeerJS multiplayer manager for Drift Dash.
 *
 * @param {Object} [callbacks]
 * @param {Function} [callbacks.onLobbyUpdate] - Called with `{ roomCode, trackId, players, isHost, mySeat }`.
 * @param {Function} [callbacks.onRaceStart] - Called with `{ trackId, racers }`.
 * @param {Function} [callbacks.onRaceState] - Called with authoritative state snapshot from host.
 * @param {Function} [callbacks.onRemoteInput] - Called on host with `(seat, input)` for validated guest inputs.
 * @param {Function} [callbacks.onConnectionState] - Called with connection status string.
 * @param {Function} [callbacks.onToast] - Called with human-readable notification string.
 * @param {Function} [callbacks.onError] - Called with Error object.
 * @param {Function} [callbacks.onLeft] - Called with reason string when leaving a room.
 * @param {Function} [callbacks.getPeerClass] - Optional factory returning the PeerJS Peer constructor.
 * @returns {Object} Drift Dash network manager API.
 */
export function createDriftNetwork(callbacks = {}) {
  let isHost = false;
  let roomCode = null;
  let mySeat = -1;
  let trackId = 'neon-circuit';
  let connectionStatus = 'idle';
  let raceActive = false;
  let destroyed = false;

  /** @type {Array<{seat: number, name: string, avatar: string, ready: boolean, connected: boolean}>} */
  let players = [];

  /** @type {any} */
  let peer = null;
  /** @type {any} */
  let hostConn = null;
  /** @type {Map<number, any>} */
  const conns = new Map();
  /** @type {Map<number, number>} */
  const lastSeqBySeat = new Map();
  /** @type {Map<number, number>} */
  const lastPongBySeat = new Map();

  let inputSeq = 0;
  let lastHostMessageAt = 0;

  let heartbeatTimer = null;
  let healthTimer = null;
  let connectTimeoutTimer = null;
  let hostOpenTimeoutTimer = null;

  function setStatus(nextStatus) {
    if (connectionStatus === nextStatus) return;
    connectionStatus = nextStatus;
    safeCall(callbacks.onConnectionState, nextStatus);
  }

  function getPeerConstructor() {
    const ctor = typeof callbacks.getPeerClass === 'function'
      ? callbacks.getPeerClass()
      : globalThis.Peer;
    return typeof ctor === 'function' ? ctor : null;
  }

  function getLobbyPlayers() {
    return players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map(p => ({ ...p }));
  }

  function getLobbyPayload() {
    return {
      roomCode,
      trackId,
      isHost,
      mySeat,
      players: getLobbyPlayers()
    };
  }

  function clearTimers() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (healthTimer) {
      clearInterval(healthTimer);
      healthTimer = null;
    }
    if (connectTimeoutTimer) {
      clearTimeout(connectTimeoutTimer);
      connectTimeoutTimer = null;
    }
    if (hostOpenTimeoutTimer) {
      clearTimeout(hostOpenTimeoutTimer);
      hostOpenTimeoutTimer = null;
    }
  }

  function safeSend(conn, payload) {
    if (!conn || !conn.open) return false;
    try {
      conn.send(payload);
      return true;
    } catch {
      return false;
    }
  }

  function broadcastToGuests(payload) {
    for (const conn of conns.values()) {
      safeSend(conn, payload);
    }
  }

  function broadcastLobby() {
    if (!isHost) return;
    const lobbyPlayers = getLobbyPlayers();
    broadcastToGuests({
      t: 'lobby',
      trackId,
      players: lobbyPlayers
    });
    safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
  }

  function findNextFreeSeat() {
    const used = new Set(players.map(p => p.seat));
    for (let seat = 1; seat < MAX_PLAYERS; seat++) {
      if (!used.has(seat)) return seat;
    }
    return -1;
  }

  function removeGuestSeat(seat, notifyToast = true) {
    const conn = conns.get(seat);
    if (conn) {
      conns.delete(seat);
      try { conn.close(); } catch { /* ignore */ }
    }
    lastSeqBySeat.delete(seat);
    lastPongBySeat.delete(seat);

    const idx = players.findIndex(p => p.seat === seat);
    if (idx !== -1) {
      const [removed] = players.splice(idx, 1);
      if (notifyToast && removed) {
        safeCall(callbacks.onToast, `${removed.name} disconnected`);
      }
      broadcastLobby();
    }
  }

  function startHostHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (healthTimer) clearInterval(healthTimer);

    heartbeatTimer = setInterval(() => {
      if (!isHost || destroyed) return;
      const now = Date.now();
      for (const conn of conns.values()) {
        safeSend(conn, { t: 'ping', ts: now });
      }
    }, HEARTBEAT_INTERVAL_MS);

    healthTimer = setInterval(() => {
      if (!isHost || destroyed) return;
      const now = Date.now();
      for (const [seat, lastSeen] of lastPongBySeat.entries()) {
        if (now - lastSeen > DISCONNECT_THRESHOLD_MS) {
          removeGuestSeat(seat, true);
        }
      }
    }, HEALTH_CHECK_INTERVAL_MS);
  }

  function startGuestHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (healthTimer) clearInterval(healthTimer);

    lastHostMessageAt = Date.now();

    heartbeatTimer = setInterval(() => {
      if (isHost || destroyed) return;
      if (hostConn && hostConn.open) {
        safeSend(hostConn, { t: 'ping', ts: Date.now() });
      }
    }, HEARTBEAT_INTERVAL_MS);

    healthTimer = setInterval(() => {
      if (isHost || destroyed || !hostConn) return;
      if (Date.now() - lastHostMessageAt > DISCONNECT_THRESHOLD_MS) {
        leaveRoom('Host connection timed out');
      }
    }, HEALTH_CHECK_INTERVAL_MS);
  }

  function teardownPeer() {
    clearTimers();

    for (const conn of conns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    conns.clear();
    lastSeqBySeat.clear();
    lastPongBySeat.clear();

    if (hostConn) {
      try { hostConn.close(); } catch { /* ignore */ }
      hostConn = null;
    }

    if (peer) {
      try { peer.removeAllListeners?.(); } catch { /* ignore */ }
      try { peer.destroy(); } catch { /* ignore */ }
      peer = null;
    }
  }

  function resetRoomState() {
    isHost = false;
    roomCode = null;
    mySeat = -1;
    raceActive = false;
    players = [];
    inputSeq = 0;
    lastHostMessageAt = 0;
  }

  function validateGuestInput(seat, data) {
    if (!Number.isInteger(data.seq) || data.seq < 0) return null;
    const prevSeq = lastSeqBySeat.get(seat) ?? -1;
    if (data.seq <= prevSeq) {
      // Duplicate or out-of-order stale input; drop silently.
      return null;
    }
    lastSeqBySeat.set(seat, data.seq);

    return {
      seq: data.seq,
      accel: typeof data.accel === 'number' ? clamp(data.accel, 0, 1) : Boolean(data.accel),
      brake: typeof data.brake === 'number' ? clamp(data.brake, 0, 1) : Boolean(data.brake),
      steer: Number.isFinite(data.steer) ? clamp(data.steer, -1, 1) : 0,
      nitro: Boolean(data.nitro),
      drift: Boolean(data.drift)
    };
  }

  function handleHostIncomingConnection(conn) {
    if (!isHost || destroyed) {
      try { conn.close(); } catch { /* ignore */ }
      return;
    }

    let assignedSeat = -1;

    conn.on('data', (data) => {
      if (!isHost || destroyed || !data || typeof data !== 'object') return;

      if (assignedSeat !== -1) {
        lastPongBySeat.set(assignedSeat, Date.now());
      }

      switch (data.t) {
        case 'hello': {
          if (assignedSeat !== -1) return;
          if (raceActive) {
            safeSend(conn, { t: 'reject', reason: 'Race already in progress' });
            setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 100);
            return;
          }
          const seat = findNextFreeSeat();
          if (seat === -1) {
            safeSend(conn, { t: 'reject', reason: 'Room is full' });
            setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 100);
            return;
          }

          assignedSeat = seat;
          conns.set(seat, conn);
          lastSeqBySeat.set(seat, -1);
          lastPongBySeat.set(seat, Date.now());

          const player = {
            seat,
            name: sanitizeName(data.name, `Racer ${seat + 1}`),
            avatar: sanitizeAvatar(data.avatar, '🏁'),
            ready: false,
            connected: true
          };
          players.push(player);

          safeSend(conn, {
            t: 'welcome',
            seat,
            roomCode,
            trackId,
            players: getLobbyPlayers()
          });

          broadcastLobby();
          safeCall(callbacks.onToast, `${player.name} joined the lobby`);
          break;
        }

        case 'in': {
          if (assignedSeat === -1) return;
          const validated = validateGuestInput(assignedSeat, data);
          if (validated) {
            safeCall(callbacks.onRemoteInput, assignedSeat, validated);
          }
          break;
        }

        case 'ready': {
          if (assignedSeat === -1) return;
          const p = players.find(item => item.seat === assignedSeat);
          if (p) {
            p.ready = Boolean(data.ready);
            broadcastLobby();
          }
          break;
        }

        case 'rematch_req': {
          if (assignedSeat === -1) return;
          const p = players.find(item => item.seat === assignedSeat);
          if (p) {
            safeCall(callbacks.onToast, `${p.name} wants a rematch!`);
          }
          break;
        }

        case 'bye': {
          if (assignedSeat !== -1) {
            removeGuestSeat(assignedSeat, true);
            assignedSeat = -1;
          }
          break;
        }

        case 'ping': {
          safeSend(conn, { t: 'pong', ts: data.ts });
          break;
        }

        case 'pong': {
          // Timestamp already updated above.
          break;
        }

        default:
          break;
      }
    });

    conn.on('close', () => {
      if (assignedSeat !== -1) {
        removeGuestSeat(assignedSeat, true);
        assignedSeat = -1;
      }
    });

    conn.on('error', () => {
      if (assignedSeat !== -1) {
        removeGuestSeat(assignedSeat, true);
        assignedSeat = -1;
      }
    });
  }

  function attachPeerDisconnectHandler(activePeer) {
    activePeer.on('disconnected', () => {
      if (destroyed || peer !== activePeer) return;
      setStatus('reconnecting');
      if (isPageVisible() && !activePeer.destroyed) {
        try {
          activePeer.reconnect();
        } catch {
          // Will retry on next ensureConnected() / visibilitychange.
        }
      }
    });
  }

  /**
   * Hosts a new Drift Dash multiplayer room.
   *
   * @param {Object} [playerInfo]
   * @param {string} [playerInfo.name]
   * @param {string} [playerInfo.avatar]
   * @param {Object} [options]
   * @param {string} [options.code] - Optional 4-char room code to claim/re-claim.
   * @param {string} [options.trackId] - Optional initial track ID.
   * @param {Object} [options.peerOptions] - Optional PeerJS Peer constructor options.
   * @returns {Promise<{roomCode: string, seat: number, players: Array}>}
   */
  function hostRoom(playerInfo = {}, options = {}) {
    if (destroyed) {
      return Promise.reject(new Error('Network manager has been destroyed'));
    }

    const PeerCtor = getPeerConstructor();
    if (!PeerCtor) {
      const err = new Error('PeerJS is not available');
      safeCall(callbacks.onError, err);
      return Promise.reject(err);
    }

    if (peer || connectionStatus !== 'idle') {
      teardownPeer();
      resetRoomState();
    }

    const requestedCode = sanitizeCode(options.code);
    const hasExplicitCode = requestedCode.length === 4;
    if (options.trackId) {
      trackId = String(options.trackId);
    }

    const hostPlayer = {
      seat: 0,
      name: sanitizeName(playerInfo.name, 'Host'),
      avatar: sanitizeAvatar(playerInfo.avatar, '🏎️'),
      ready: true,
      connected: true
    };

    let attempt = 0;

    return new Promise((resolve, reject) => {
      let settled = false;

      function tryHost() {
        if (destroyed) {
          if (!settled) {
            settled = true;
            reject(new Error('Network manager destroyed'));
          }
          return;
        }

        const candidateCode = (attempt === 0 && hasExplicitCode)
          ? requestedCode
          : generateRoomCode();

        isHost = true;
        roomCode = candidateCode;
        mySeat = 0;
        raceActive = false;
        players = [hostPlayer];
        setStatus('connecting');

        const peerOpts = {
          config: { iceServers: DEFAULT_ICE_SERVERS },
          ...(options.peerOptions || {})
        };

        let activePeer;
        try {
          activePeer = new PeerCtor(PEER_PREFIX + candidateCode, peerOpts);
        } catch (err) {
          settled = true;
          teardownPeer();
          resetRoomState();
          setStatus('error');
          safeCall(callbacks.onError, err);
          reject(err);
          return;
        }

        peer = activePeer;
        let hasOpened = false;

        if (hostOpenTimeoutTimer) clearTimeout(hostOpenTimeoutTimer);
        hostOpenTimeoutTimer = setTimeout(() => {
          if (!hasOpened && !settled && peer === activePeer) {
            settled = true;
            const err = new Error('Timed out creating room');
            teardownPeer();
            resetRoomState();
            setStatus('error');
            safeCall(callbacks.onError, err);
            reject(err);
          }
        }, HOST_OPEN_TIMEOUT_MS);

        activePeer.on('open', () => {
          if (destroyed || peer !== activePeer) return;
          const isReconnect = hasOpened;
          hasOpened = true;
          if (hostOpenTimeoutTimer) {
            clearTimeout(hostOpenTimeoutTimer);
            hostOpenTimeoutTimer = null;
          }

          setStatus('open');

          if (!isReconnect) {
            startHostHeartbeat();
            safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
            if (!settled) {
              settled = true;
              resolve({
                roomCode,
                seat: 0,
                players: getLobbyPlayers()
              });
            }
          }
        });

        activePeer.on('connection', handleHostIncomingConnection);
        attachPeerDisconnectHandler(activePeer);

        activePeer.on('error', (err) => {
          if (destroyed || peer !== activePeer) return;

          if (!hasOpened) {
            if (err?.type === 'unavailable-id' && !hasExplicitCode && attempt < MAX_HOST_RETRIES) {
              attempt += 1;
              teardownPeer();
              tryHost();
              return;
            }
            if (!settled) {
              settled = true;
              teardownPeer();
              resetRoomState();
              setStatus('error');
              safeCall(callbacks.onError, err);
              reject(err);
            }
            return;
          }

          // Preserve room on transient signaling/network errors after open
          // (e.g. mobile app switching to WhatsApp to share room code).
          if (TRANSIENT_PEER_ERRORS.has(err?.type)) {
            setStatus('reconnecting');
            if (isPageVisible() && !activePeer.destroyed && activePeer.disconnected) {
              try { activePeer.reconnect(); } catch { /* ignore */ }
            }
            return;
          }

          setStatus('error');
          safeCall(callbacks.onError, err);
        });
      }

      tryHost();
    });
  }

  /**
   * Joins an existing Drift Dash room as a guest.
   *
   * @param {string} code - 4-letter room code.
   * @param {Object} [playerInfo]
   * @param {string} [playerInfo.name]
   * @param {string} [playerInfo.avatar]
   * @returns {Promise<{roomCode: string, seat: number, trackId: string, players: Array}>}
   */
  function joinRoom(code, playerInfo = {}) {
    if (destroyed) {
      return Promise.reject(new Error('Network manager has been destroyed'));
    }

    const PeerCtor = getPeerConstructor();
    if (!PeerCtor) {
      const err = new Error('PeerJS is not available');
      safeCall(callbacks.onError, err);
      return Promise.reject(err);
    }

    const cleanCode = sanitizeCode(code);
    if (cleanCode.length !== 4) {
      const err = new Error('Invalid 4-letter room code');
      safeCall(callbacks.onError, err);
      return Promise.reject(err);
    }

    if (peer || connectionStatus !== 'idle') {
      teardownPeer();
      resetRoomState();
    }

    isHost = false;
    roomCode = cleanCode;
    mySeat = -1;
    raceActive = false;
    players = [];
    inputSeq = 0;
    setStatus('connecting');

    const guestName = sanitizeName(playerInfo.name, 'Player');
    const guestAvatar = sanitizeAvatar(playerInfo.avatar, '🏁');

    return new Promise((resolve, reject) => {
      let settled = false;
      let hasWelcomed = false;
      let hasOpenedPeer = false;

      const peerOpts = {
        config: { iceServers: DEFAULT_ICE_SERVERS }
      };

      let activePeer;
      try {
        activePeer = new PeerCtor(peerOpts);
      } catch (err) {
        teardownPeer();
        resetRoomState();
        setStatus('error');
        safeCall(callbacks.onError, err);
        reject(err);
        return;
      }

      peer = activePeer;

      connectTimeoutTimer = setTimeout(() => {
        if (!hasWelcomed && !settled && peer === activePeer) {
          settled = true;
          const err = new Error('Timed out connecting to room');
          teardownPeer();
          resetRoomState();
          setStatus('error');
          safeCall(callbacks.onError, err);
          reject(err);
        }
      }, CONNECT_TIMEOUT_MS);

      activePeer.on('open', () => {
        if (destroyed || peer !== activePeer) return;
        if (hasOpenedPeer) {
          if (hasWelcomed) setStatus('open');
          return;
        }
        hasOpenedPeer = true;

        const conn = activePeer.connect(PEER_PREFIX + cleanCode, { reliable: true });
        hostConn = conn;

        conn.on('open', () => {
          if (destroyed || hostConn !== conn) return;
          lastHostMessageAt = Date.now();
          safeSend(conn, {
            t: 'hello',
            name: guestName,
            avatar: guestAvatar
          });
        });

        conn.on('data', (data) => {
          if (destroyed || hostConn !== conn || !data || typeof data !== 'object') return;
          lastHostMessageAt = Date.now();

          switch (data.t) {
            case 'welcome': {
              hasWelcomed = true;
              if (connectTimeoutTimer) {
                clearTimeout(connectTimeoutTimer);
                connectTimeoutTimer = null;
              }
              mySeat = Number.isInteger(data.seat) ? data.seat : 1;
              roomCode = data.roomCode || cleanCode;
              if (data.trackId) trackId = data.trackId;
              players = Array.isArray(data.players) ? data.players.map(p => ({ ...p })) : [];

              setStatus('open');
              startGuestHeartbeat();
              safeCall(callbacks.onLobbyUpdate, getLobbyPayload());

              if (!settled) {
                settled = true;
                resolve({
                  roomCode,
                  seat: mySeat,
                  trackId,
                  players: getLobbyPlayers()
                });
              }
              break;
            }

            case 'reject': {
              const reason = data.reason || 'Unable to join room';
              const err = new Error(reason);
              if (!settled) {
                settled = true;
                teardownPeer();
                resetRoomState();
                setStatus('idle');
                safeCall(callbacks.onError, err);
                reject(err);
              } else {
                leaveRoom(reason);
              }
              break;
            }

            case 'lobby': {
              if (data.trackId) trackId = data.trackId;
              if (Array.isArray(data.players)) {
                players = data.players.map(p => ({ ...p }));
              }
              safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
              break;
            }

            case 'start': {
              raceActive = true;
              if (data.trackId) trackId = data.trackId;
              safeCall(callbacks.onRaceStart, {
                trackId: data.trackId || trackId,
                racers: Array.isArray(data.racers) ? data.racers : []
              });
              break;
            }

            case 'state': {
              if (data.snapshot) {
                safeCall(callbacks.onRaceState, data.snapshot);
              }
              break;
            }

            case 'rematch': {
              raceActive = false;
              if (data.trackId) trackId = data.trackId;
              if (Array.isArray(data.players)) {
                players = data.players.map(p => ({ ...p }));
              }
              safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
              break;
            }

            case 'toast': {
              if (data.msg) safeCall(callbacks.onToast, String(data.msg));
              break;
            }

            case 'ping': {
              safeSend(conn, { t: 'pong', ts: data.ts });
              break;
            }

            case 'pong': {
              // Timestamp already updated above.
              break;
            }

            default:
              break;
          }
        });

        conn.on('close', () => {
          if (destroyed || hostConn !== conn) return;
          if (!settled) {
            settled = true;
            const err = new Error('Connection to host closed');
            teardownPeer();
            resetRoomState();
            setStatus('error');
            safeCall(callbacks.onError, err);
            reject(err);
          } else {
            leaveRoom('Host disconnected');
          }
        });

        conn.on('error', (err) => {
          if (destroyed || hostConn !== conn) return;
          if (!settled) {
            settled = true;
            teardownPeer();
            resetRoomState();
            setStatus('error');
            safeCall(callbacks.onError, err);
            reject(err);
          } else {
            leaveRoom('Connection error');
          }
        });
      });

      attachPeerDisconnectHandler(activePeer);

      activePeer.on('error', (err) => {
        if (destroyed || peer !== activePeer) return;

        if (!hasWelcomed) {
          if (!settled) {
            settled = true;
            teardownPeer();
            resetRoomState();
            setStatus('error');
            safeCall(callbacks.onError, err);
            reject(err);
          }
          return;
        }

        if (TRANSIENT_PEER_ERRORS.has(err?.type)) {
          setStatus('reconnecting');
          if (isPageVisible() && !activePeer.destroyed && activePeer.disconnected) {
            try { activePeer.reconnect(); } catch { /* ignore */ }
          }
          return;
        }

        setStatus('error');
        safeCall(callbacks.onError, err);
      });
    });
  }

  /**
   * Updates ready state (guest sends to host; host updates locally and broadcasts).
   * @param {boolean} ready
   * @returns {boolean}
   */
  function setReady(ready) {
    const nextReady = Boolean(ready);
    if (isHost) {
      const me = players.find(p => p.seat === 0);
      if (!me) return false;
      me.ready = nextReady;
      broadcastLobby();
      return true;
    }
    return safeSend(hostConn, { t: 'ready', ready: nextReady });
  }

  /**
   * Sets the selected track (host only) and broadcasts updated lobby state.
   * @param {string} nextTrackId
   * @returns {boolean}
   */
  function setTrack(nextTrackId) {
    if (!isHost) return false;
    trackId = String(nextTrackId || 'neon-circuit');
    broadcastLobby();
    return true;
  }

  /**
   * Starts the race (host only), broadcasting `{ t: 'start', trackId, racers }`
   * to all guests and triggering `onRaceStart`.
   * @returns {boolean}
   */
  function startRace() {
    if (!isHost) return false;
    raceActive = true;
    const racers = getLobbyPlayers().map(p => ({
      seat: p.seat,
      name: p.name,
      avatar: p.avatar,
      isHost: p.seat === 0
    }));

    const payload = {
      t: 'start',
      trackId,
      racers
    };
    broadcastToGuests(payload);
    safeCall(callbacks.onRaceStart, { trackId, racers });
    return true;
  }

  /**
   * Broadcasts an authoritative race state snapshot from host to all open guest connections.
   * @param {Object} snapshot
   */
  function broadcastState(snapshot) {
    if (!isHost || !snapshot) return;
    broadcastToGuests({ t: 'state', snapshot });
  }

  /**
   * Sends local player input from guest to host with a monotonically incrementing `seq`.
   * @param {Object} input
   * @returns {boolean}
   */
  function sendInput(input = {}) {
    if (isHost || !hostConn || !hostConn.open) return false;
    inputSeq += 1;
    return safeSend(hostConn, {
      t: 'in',
      seq: inputSeq,
      accel: typeof input.accel === 'number' ? clamp(input.accel, 0, 1) : Boolean(input.accel),
      brake: typeof input.brake === 'number' ? clamp(input.brake, 0, 1) : Boolean(input.brake),
      steer: Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0,
      nitro: Boolean(input.nitro),
      drift: Boolean(input.drift)
    });
  }

  /**
   * Guest: notifies host of rematch request.
   * Host: resets race state back to lobby and notifies all guests.
   * @returns {boolean}
   */
  function requestRematch() {
    if (isHost) {
      raceActive = false;
      for (const p of players) {
        p.ready = p.seat === 0;
      }
      const lobbyPlayers = getLobbyPlayers();
      broadcastToGuests({
        t: 'rematch',
        trackId,
        players: lobbyPlayers
      });
      safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
      return true;
    }
    return safeSend(hostConn, { t: 'rematch_req' });
  }

  /**
   * Reconnects PeerJS signaling if dropped (e.g. on `visibilitychange`, `pageshow`, `online`).
   * @returns {boolean} True if connected or attempting reconnect, false if no active peer.
   */
  function ensureConnected() {
    if (destroyed || !peer || peer.destroyed) return false;
    if (peer.disconnected) {
      setStatus('reconnecting');
      try {
        peer.reconnect();
        return true;
      } catch {
        return false;
      }
    }
    return Boolean(peer.open);
  }

  /**
   * Leaves the current room and tears down all connections and timers.
   * @param {string} [reason='left']
   */
  function leaveRoom(reason = 'left') {
    const wasActive = peer !== null || connectionStatus !== 'idle';
    if (!wasActive) return;

    if (!isHost && hostConn && hostConn.open) {
      safeSend(hostConn, { t: 'bye' });
    } else if (isHost) {
      broadcastToGuests({ t: 'toast', msg: 'Host left the room' });
    }

    teardownPeer();
    resetRoomState();
    setStatus('idle');
    safeCall(callbacks.onLeft, reason);
  }

  /**
   * Permanently destroys the network manager, cleaning up all timers, connections, and Peer.
   */
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    teardownPeer();
    resetRoomState();
    setStatus('closed');
  }

  /**
   * Returns a snapshot of the current network/lobby state.
   * @returns {{isHost: boolean, roomCode: string|null, mySeat: number, trackId: string, connectionStatus: string, players: Array}}
   */
  function getState() {
    return {
      isHost,
      roomCode,
      mySeat,
      trackId,
      connectionStatus,
      players: getLobbyPlayers()
    };
  }

  return {
    hostRoom,
    joinRoom,
    setReady,
    setTrack,
    startRace,
    broadcastState,
    sendInput,
    requestRematch,
    ensureConnected,
    leaveRoom,
    destroy,
    getState
  };
}
