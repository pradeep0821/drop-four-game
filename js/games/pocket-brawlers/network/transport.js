/**
 * @fileoverview PeerJS WebRTC transport for Pocket Brawlers (2-player Online PvP).
 *
 * **Online PvP Notice (Beta):**
 * Uses PeerJS public signaling (`0.peerjs.com`) and Google STUN servers by default.
 * Restrictive symmetric-NAT mobile carriers or corporate firewalls may block direct
 * peer-to-peer ICE candidates and require a TURN relay server passed via
 * `options.peerOptions.config.iceServers`.
 */

export const PB_PEER_PREFIX = 'df-pb-';
export const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const DISCONNECT_FORFEIT_MS = 10000;

const MAX_HOST_RETRIES = 5;
const HOST_OPEN_TIMEOUT_MS = 15000;
const CONNECT_TIMEOUT_MS = 20000;
const PING_INTERVAL_MS = 2000;
const FREEZE_TICK_MS = 250;

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const TRANSIENT_PEER_ERRORS = new Set([
  'network',
  'server-error',
  'socket-error',
  'socket-closed',
  'webrtc',
  'peer-unavailable',
]);

/**
 * Generates a 4-letter room code using unambiguous uppercase characters.
 * @returns {string}
 */
export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

/**
 * Sanitizes a user-provided 4-letter room code.
 * @param {string} code
 * @returns {string}
 */
function sanitizeCode(code) {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

/**
 * Sanitizes a player display name.
 * @param {string} name
 * @param {string} [fallback='Player']
 * @returns {string}
 */
function sanitizeName(name, fallback = 'Player') {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim().slice(0, 24);
  return trimmed || fallback;
}

/**
 * Invokes a callback if it is a function.
 * @param {Function|undefined} fn
 * @param {...*} args
 */
function safeCall(fn, ...args) {
  if (typeof fn === 'function') {
    fn(...args);
  }
}

/**
 * Creates a 2-player PeerJS transport manager for Pocket Brawlers.
 *
 * Uses a reliable control channel for lobby/fighter-select/ready/start/rematch/forfeit
 * and a secondary unreliable/fast data channel (`reliable: false`) for 60Hz input frames.
 *
 * @param {Object} [callbacks]
 * @param {Function} [callbacks.getPeerClass] - Optional factory returning the PeerJS Peer constructor.
 * @param {Function} [callbacks.onLobbyUpdate] - Called with `{ roomCode, arenaId, players, isHost, mySeat }`.
 * @param {Function} [callbacks.onMatchStart] - Called with `{ seed, arenaId, p1FighterId, p2FighterId, players }`.
 * @param {Function} [callbacks.onInputFrame] - Called with `{ t: 'in', f, m, r, h? }` from remote peer.
 * @param {Function} [callbacks.onPingUpdate] - Called with `{ pingMs, jitterMs, rtt }`.
 * @param {Function} [callbacks.onFreezeState] - Called with `{ frozen, remainingMs, reason }`.
 * @param {Function} [callbacks.onForfeit] - Called with `{ winnerSeat, reason }`.
 * @param {Function} [callbacks.onRematch] - Called when both players agree to a rematch.
 * @param {Function} [callbacks.onConnectionState] - Called with connection status string.
 * @param {Function} [callbacks.onToast] - Called with human-readable status message.
 * @param {Function} [callbacks.onError] - Called with Error instance.
 * @param {Function} [callbacks.onLeft] - Called with reason string when leaving a room.
 * @returns {Object} Pocket Brawlers transport API.
 */
export function createPBTransport(callbacks = {}) {
  let peer = null;
  let controlConn = null;
  let inputConn = null;

  let status = 'idle';
  let isHost = false;
  let roomCode = null;
  let mySeat = 0;
  let arenaId = 'neon-dojo';
  let matchActive = false;
  let destroyed = false;

  /** @type {Array<{ seat: 1|2, name: string, fighterId: string, ready: boolean, connected: boolean, rematch: boolean }>} */
  let players = [];

  let pingMs = 0;
  let jitterMs = 0;
  let lastRtt = null;
  let pingSeq = 0;
  let pingTimer = null;

  let freezeActive = false;
  let freezeDeadline = 0;
  let freezeTimer = null;
  let hostOpenTimeoutTimer = null;
  let connectTimeoutTimer = null;

  /**
   * Resolves the PeerJS constructor.
   * @returns {Function|null}
   */
  function getPeerConstructor() {
    if (typeof callbacks.getPeerClass === 'function') {
      return callbacks.getPeerClass() || null;
    }
    return globalThis.Peer || null;
  }

  /**
   * Updates connection status and notifies listener.
   * @param {string} nextStatus
   */
  function setStatus(nextStatus) {
    if (status === nextStatus) return;
    status = nextStatus;
    safeCall(callbacks.onConnectionState, nextStatus);
  }

  /**
   * Builds a cloned lobby payload for callbacks and state sync.
   * @returns {Object}
   */
  function getLobbyPayload() {
    return {
      roomCode,
      arenaId,
      isHost,
      mySeat,
      players: players.map((p) => ({ ...p })),
    };
  }

  /**
   * Finds a player record by seat (1 or 2).
   * @param {1|2} seat
   * @returns {Object|undefined}
   */
  function getPlayer(seat) {
    return players.find((p) => p.seat === seat);
  }

  /**
   * Sends a JSON payload on the reliable control channel.
   * @param {Object} msg
   * @returns {boolean}
   */
  function sendControl(msg) {
    if (!controlConn || !controlConn.open) return false;
    try {
      controlConn.send(msg);
      return true;
    } catch (err) {
      safeCall(callbacks.onError, err);
      return false;
    }
  }

  /**
   * Clears all active timers.
   */
  function clearTimers() {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (freezeTimer) {
      clearInterval(freezeTimer);
      freezeTimer = null;
    }
    if (hostOpenTimeoutTimer) {
      clearTimeout(hostOpenTimeoutTimer);
      hostOpenTimeoutTimer = null;
    }
    if (connectTimeoutTimer) {
      clearTimeout(connectTimeoutTimer);
      connectTimeoutTimer = null;
    }
  }

  /**
   * Cancels any active disconnect freeze grace window.
   * @param {string} [reason='resumed']
   */
  function clearFreeze(reason = 'resumed') {
    if (!freezeActive) return;
    freezeActive = false;
    freezeDeadline = 0;
    if (freezeTimer) {
      clearInterval(freezeTimer);
      freezeTimer = null;
    }
    safeCall(callbacks.onFreezeState, {
      frozen: false,
      remainingMs: 0,
      reason,
    });
  }

  /**
   * Starts the 10-second reconnect freeze grace window before awarding forfeit.
   * @param {string} [reason='opponent_disconnected']
   */
  function startFreezeWindow(reason = 'opponent_disconnected') {
    if (!matchActive || freezeActive || destroyed) return;
    freezeActive = true;
    freezeDeadline = Date.now() + DISCONNECT_FORFEIT_MS;

    safeCall(callbacks.onFreezeState, {
      frozen: true,
      remainingMs: DISCONNECT_FORFEIT_MS,
      reason,
    });
    safeCall(callbacks.onToast, 'Opponent disconnected. Waiting 10s to reconnect...');

    if (freezeTimer) clearInterval(freezeTimer);
    freezeTimer = setInterval(() => {
      if (!freezeActive || !matchActive || destroyed) {
        clearInterval(freezeTimer);
        freezeTimer = null;
        return;
      }
      const remainingMs = Math.max(0, freezeDeadline - Date.now());
      safeCall(callbacks.onFreezeState, {
        frozen: remainingMs > 0,
        remainingMs,
        reason,
      });

      if (remainingMs <= 0) {
        clearInterval(freezeTimer);
        freezeTimer = null;
        freezeActive = false;
        matchActive = false;
        safeCall(callbacks.onForfeit, {
          winnerSeat: mySeat,
          reason: 'disconnect_timeout',
        });
      }
    }, FREEZE_TICK_MS);
  }

  /**
   * Starts periodic RTT/jitter ping measurement.
   */
  function startPingLoop() {
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (destroyed) return;
      if (controlConn && controlConn.open) {
        sendPing();
      }
    }, PING_INTERVAL_MS);
  }

  /**
   * Closes peer and data connections cleanly.
   */
  function teardownPeer() {
    clearTimers();
    freezeActive = false;
    freezeDeadline = 0;

    if (inputConn) {
      try {
        inputConn.close();
      } catch (_) {}
      inputConn = null;
    }
    if (controlConn) {
      try {
        controlConn.close();
      } catch (_) {}
      controlConn = null;
    }
    if (peer) {
      try {
        peer.destroy();
      } catch (_) {}
      peer = null;
    }
  }

  /**
   * Resets room state back to idle.
   */
  function resetRoomState() {
    isHost = false;
    roomCode = null;
    mySeat = 0;
    arenaId = 'neon-dojo';
    matchActive = false;
    players = [];
    pingMs = 0;
    jitterMs = 0;
    lastRtt = null;
    setStatus('idle');
  }

  /**
   * Records an RTT sample and updates smoothed ping and jitter.
   * @param {number} rtt
   */
  function recordRttSample(rtt) {
    const clamped = Math.max(0, Math.round(rtt));
    if (lastRtt !== null) {
      const delta = Math.abs(clamped - lastRtt);
      jitterMs = Math.round(jitterMs + (delta - jitterMs) / 4);
    }
    lastRtt = clamped;
    pingMs = pingMs === 0 ? clamped : Math.round(pingMs * 0.7 + clamped * 0.3);
    safeCall(callbacks.onPingUpdate, {
      pingMs,
      jitterMs,
      rtt: clamped,
    });
  }

  /**
   * Broadcasts authoritative lobby state from host to guest.
   */
  function syncLobbyToGuest() {
    if (!isHost) return;
    sendControl({
      t: 'lobby',
      arenaId,
      players: players.map((p) => ({ ...p })),
    });
  }

  /**
   * Handles incoming messages from either control or input data channels.
   * @param {Object} data
   * @param {Object} conn
   */
  function handleMessage(data, conn) {
    if (!data || typeof data !== 'object' || destroyed) return;

    if (data.t === 'in') {
      safeCall(callbacks.onInputFrame, data);
      return;
    }

    switch (data.t) {
      case 'ping': {
        if (conn && conn.open) {
          try {
            conn.send({ t: 'pong', id: data.id, ts: data.ts });
          } catch (_) {}
        }
        break;
      }

      case 'pong': {
        if (typeof data.ts === 'number') {
          recordRttSample(Date.now() - data.ts);
        }
        break;
      }

      case 'hello': {
        if (!isHost) break;
        const guestName = sanitizeName(data.name, 'Challenger');
        const guestFighter = typeof data.fighterId === 'string' ? data.fighterId : 'bront';
        let guest = getPlayer(2);
        if (!guest) {
          guest = {
            seat: 2,
            name: guestName,
            fighterId: guestFighter,
            ready: false,
            connected: true,
            rematch: false,
          };
          players.push(guest);
        } else {
          guest.name = guestName;
          guest.connected = true;
        }
        clearFreeze('reconnected');
        syncLobbyToGuest();
        safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        break;
      }

      case 'lobby': {
        if (isHost) break;
        if (typeof data.arenaId === 'string') {
          arenaId = data.arenaId;
        }
        if (Array.isArray(data.players)) {
          players = data.players.map((p) => ({ ...p }));
        }
        clearFreeze('reconnected');
        safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        break;
      }

      case 'fighter': {
        const seat = data.seat === 1 || data.seat === 2 ? data.seat : (isHost ? 2 : 1);
        const p = getPlayer(seat);
        if (p && typeof data.fighterId === 'string') {
          p.fighterId = data.fighterId;
          p.ready = false;
          if (isHost) syncLobbyToGuest();
          safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        }
        break;
      }

      case 'arena': {
        if (typeof data.arenaId === 'string') {
          arenaId = data.arenaId;
          if (isHost) syncLobbyToGuest();
          safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        }
        break;
      }

      case 'ready': {
        const seat = data.seat === 1 || data.seat === 2 ? data.seat : (isHost ? 2 : 1);
        const p = getPlayer(seat);
        if (p) {
          p.ready = Boolean(data.ready);
          if (isHost) syncLobbyToGuest();
          safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        }
        break;
      }

      case 'start': {
        matchActive = true;
        clearFreeze('match_start');
        for (const p of players) {
          p.rematch = false;
        }
        if (typeof data.arenaId === 'string') arenaId = data.arenaId;
        safeCall(callbacks.onMatchStart, {
          seed: typeof data.seed === 'number' ? data.seed >>> 0 : 1337,
          arenaId,
          p1FighterId: data.p1FighterId || getPlayer(1)?.fighterId || 'volt',
          p2FighterId: data.p2FighterId || getPlayer(2)?.fighterId || 'bront',
          players: players.map((p) => ({ ...p })),
        });
        break;
      }

      case 'rematch': {
        const seat = data.seat === 1 || data.seat === 2 ? data.seat : (isHost ? 2 : 1);
        const p = getPlayer(seat);
        if (p) p.rematch = true;
        const p1 = getPlayer(1);
        const p2 = getPlayer(2);
        if (p1?.rematch && p2?.rematch) {
          p1.rematch = false;
          p2.rematch = false;
          safeCall(callbacks.onRematch);
        }
        break;
      }

      case 'forfeit': {
        matchActive = false;
        clearFreeze('forfeit');
        safeCall(callbacks.onForfeit, {
          winnerSeat: mySeat,
          reason: data.reason || 'opponent_forfeit',
        });
        break;
      }

      case 'leave': {
        const remoteSeat = isHost ? 2 : 1;
        const remote = getPlayer(remoteSeat);
        if (remote) {
          remote.connected = false;
        }
        if (matchActive) {
          matchActive = false;
          clearFreeze('opponent_left');
          safeCall(callbacks.onForfeit, {
            winnerSeat: mySeat,
            reason: data.reason || 'opponent_left',
          });
        } else {
          if (isHost) {
            players = players.filter((p) => p.seat !== 2);
          }
          safeCall(callbacks.onToast, 'Opponent left the room');
          safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        }
        break;
      }

      case 'room-full': {
        const err = new Error('Room is full');
        safeCall(callbacks.onError, err);
        leaveRoom('room_full');
        break;
      }

      default:
        break;
    }
  }

  /**
   * Binds listeners to a PeerJS DataConnection.
   * @param {Object} conn
   * @param {'control'|'input'} channelType
   */
  function attachConnection(conn, channelType) {
    if (channelType === 'input') {
      inputConn = conn;
    } else {
      controlConn = conn;
    }

    conn.on('data', (data) => {
      handleMessage(data, conn);
    });

    conn.on('close', () => {
      if (destroyed) return;
      if (channelType === 'input') {
        if (inputConn === conn) inputConn = null;
        return;
      }
      if (controlConn === conn) {
        controlConn = null;
        const remoteSeat = isHost ? 2 : 1;
        const remote = getPlayer(remoteSeat);
        if (remote) remote.connected = false;

        if (matchActive) {
          startFreezeWindow('opponent_disconnected');
        } else {
          safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
        }
      }
    });

    conn.on('error', (err) => {
      if (destroyed) return;
      safeCall(callbacks.onError, err instanceof Error ? err : new Error(String(err)));
    });
  }

  /**
   * Attaches peer-level reconnect and error resilience handlers.
   * @param {Object} activePeer
   */
  function attachPeerResilience(activePeer) {
    activePeer.on('disconnected', () => {
      if (destroyed || peer !== activePeer) return;
      setStatus('reconnecting');
      safeCall(callbacks.onToast, 'Signaling disconnected. Reconnecting...');
      try {
        if (!activePeer.destroyed) {
          activePeer.reconnect();
        }
      } catch (_) {}
    });

    activePeer.on('error', (err) => {
      if (destroyed || peer !== activePeer) return;
      const errType = err && err.type ? err.type : '';
      if (TRANSIENT_PEER_ERRORS.has(errType)) {
        safeCall(callbacks.onToast, `Network hiccup (${errType}). Retrying...`);
        return;
      }
      safeCall(callbacks.onError, err instanceof Error ? err : new Error(String(err)));
    });
  }

  /**
   * Creates and hosts a 2-player private room with a 4-letter code.
   * @param {Object} [playerInfo]
   * @param {string} [playerInfo.name]
   * @param {string} [playerInfo.fighterId='volt']
   * @param {Object} [options]
   * @param {string} [options.code] - Optional explicit 4-letter room code.
   * @param {string} [options.arenaId='neon-dojo']
   * @param {Object} [options.peerOptions]
   * @returns {Promise<{ roomCode: string, seat: 1, players: Array, arenaId: string }>}
   */
  function hostRoom(playerInfo = {}, options = {}) {
    if (destroyed) {
      return Promise.reject(new Error('Transport has been destroyed'));
    }

    const PeerCtor = getPeerConstructor();
    if (!PeerCtor) {
      const err = new Error('PeerJS is not available');
      safeCall(callbacks.onError, err);
      return Promise.reject(err);
    }

    if (peer || status !== 'idle') {
      teardownPeer();
      resetRoomState();
    }

    const requestedCode = sanitizeCode(options.code);
    const hasExplicitCode = requestedCode.length === 4;
    if (options.arenaId) {
      arenaId = String(options.arenaId);
    }

    const hostPlayer = {
      seat: 1,
      name: sanitizeName(playerInfo.name, 'Host'),
      fighterId: typeof playerInfo.fighterId === 'string' ? playerInfo.fighterId : 'volt',
      ready: false,
      connected: true,
      rematch: false,
    };

    let attempt = 0;

    return new Promise((resolve, reject) => {
      let settled = false;

      function tryHost() {
        if (destroyed) {
          if (!settled) {
            settled = true;
            reject(new Error('Transport destroyed'));
          }
          return;
        }

        const candidateCode = attempt === 0 && hasExplicitCode
          ? requestedCode
          : generateRoomCode();

        isHost = true;
        roomCode = candidateCode;
        mySeat = 1;
        matchActive = false;
        players = [{ ...hostPlayer }];
        setStatus('connecting');

        const peerOpts = {
          config: { iceServers: DEFAULT_ICE_SERVERS },
          ...(options.peerOptions || {}),
        };

        let activePeer;
        try {
          activePeer = new PeerCtor(PB_PEER_PREFIX + candidateCode, peerOpts);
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
            startPingLoop();
            safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
            if (!settled) {
              settled = true;
              resolve({
                roomCode,
                seat: 1,
                arenaId,
                players: players.map((p) => ({ ...p })),
              });
            }
          }
        });

        activePeer.on('connection', (conn) => {
          if (destroyed || peer !== activePeer) return;
          const channel = conn.metadata?.channel === 'input' ? 'input' : 'control';

          if (channel === 'control' && controlConn && controlConn.open && controlConn.peer !== conn.peer) {
            conn.on('open', () => {
              try {
                conn.send({ t: 'room-full' });
              } catch (_) {}
              setTimeout(() => {
                try {
                  conn.close();
                } catch (_) {}
              }, 100);
            });
            return;
          }

          attachConnection(conn, channel);
          conn.on('open', () => {
            if (destroyed || peer !== activePeer) return;
            if (channel === 'control') {
              clearFreeze('reconnected');
              syncLobbyToGuest();
            }
          });
        });

        activePeer.on('error', (err) => {
          if (destroyed || peer !== activePeer) return;
          const errType = err && err.type ? err.type : '';
          if (!hasOpened && errType === 'unavailable-id' && attempt < MAX_HOST_RETRIES - 1 && !hasExplicitCode) {
            attempt++;
            try {
              activePeer.destroy();
            } catch (_) {}
            tryHost();
            return;
          }
          if (!hasOpened && !settled) {
            settled = true;
            teardownPeer();
            resetRoomState();
            setStatus('error');
            safeCall(callbacks.onError, err);
            reject(err);
          }
        });

        attachPeerResilience(activePeer);
      }

      tryHost();
    });
  }

  /**
   * Joins an existing 2-player private room by 4-letter code.
   * @param {string} code
   * @param {Object} [playerInfo]
   * @param {string} [playerInfo.name]
   * @param {string} [playerInfo.fighterId='bront']
   * @param {Object} [options]
   * @param {Object} [options.peerOptions]
   * @returns {Promise<{ roomCode: string, seat: 2, players: Array, arenaId: string }>}
   */
  function joinRoom(code, playerInfo = {}, options = {}) {
    if (destroyed) {
      return Promise.reject(new Error('Transport has been destroyed'));
    }

    const cleanCode = sanitizeCode(code);
    if (cleanCode.length !== 4) {
      return Promise.reject(new Error('Room code must be 4 letters'));
    }

    const PeerCtor = getPeerConstructor();
    if (!PeerCtor) {
      const err = new Error('PeerJS is not available');
      safeCall(callbacks.onError, err);
      return Promise.reject(err);
    }

    if (peer || status !== 'idle') {
      teardownPeer();
      resetRoomState();
    }

    isHost = false;
    roomCode = cleanCode;
    mySeat = 2;
    matchActive = false;
    setStatus('connecting');

    const guestName = sanitizeName(playerInfo.name, 'Challenger');
    const guestFighter = typeof playerInfo.fighterId === 'string' ? playerInfo.fighterId : 'bront';

    const peerOpts = {
      config: { iceServers: DEFAULT_ICE_SERVERS },
      ...(options.peerOptions || {}),
    };

    return new Promise((resolve, reject) => {
      let settled = false;
      let activePeer;

      try {
        activePeer = new PeerCtor(peerOpts);
      } catch (err) {
        resetRoomState();
        setStatus('error');
        safeCall(callbacks.onError, err);
        reject(err);
        return;
      }

      peer = activePeer;

      if (connectTimeoutTimer) clearTimeout(connectTimeoutTimer);
      connectTimeoutTimer = setTimeout(() => {
        if (!settled && peer === activePeer) {
          settled = true;
          const err = new Error('Timed out joining room');
          teardownPeer();
          resetRoomState();
          setStatus('error');
          safeCall(callbacks.onError, err);
          reject(err);
        }
      }, CONNECT_TIMEOUT_MS);

      activePeer.on('open', () => {
        if (destroyed || peer !== activePeer) return;
        const hostId = PB_PEER_PREFIX + cleanCode;

        const ctrl = activePeer.connect(hostId, {
          reliable: true,
          serialization: 'json',
          metadata: { channel: 'control', roomCode: cleanCode },
        });
        attachConnection(ctrl, 'control');

        ctrl.on('open', () => {
          if (destroyed || peer !== activePeer) return;
          if (connectTimeoutTimer) {
            clearTimeout(connectTimeoutTimer);
            connectTimeoutTimer = null;
          }
          setStatus('open');
          startPingLoop();

          // Open secondary unreliable/fast channel for 60Hz input frames
          const fast = activePeer.connect(hostId, {
            reliable: false,
            serialization: 'json',
            metadata: { channel: 'input', roomCode: cleanCode },
          });
          attachConnection(fast, 'input');

          sendControl({
            t: 'hello',
            name: guestName,
            fighterId: guestFighter,
          });

          if (!settled) {
            settled = true;
            resolve({
              roomCode: cleanCode,
              seat: 2,
              arenaId,
              players: players.map((p) => ({ ...p })),
            });
          }
        });
      });

      activePeer.on('error', (err) => {
        if (destroyed || peer !== activePeer) return;
        if (!settled) {
          settled = true;
          if (connectTimeoutTimer) {
            clearTimeout(connectTimeoutTimer);
            connectTimeoutTimer = null;
          }
          teardownPeer();
          resetRoomState();
          setStatus('error');
          safeCall(callbacks.onError, err);
          reject(err);
        }
      });

      attachPeerResilience(activePeer);
    });
  }

  /**
   * Selects a fighter for the local player and syncs to the room.
   * @param {string} fighterId
   */
  function selectFighter(fighterId) {
    if (!fighterId || mySeat === 0) return;
    const p = getPlayer(mySeat);
    if (p) {
      p.fighterId = String(fighterId);
      p.ready = false;
    }
    sendControl({ t: 'fighter', seat: mySeat, fighterId: String(fighterId) });
    if (isHost) syncLobbyToGuest();
    safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
  }

  /**
   * Selects the stage arena and syncs to the room.
   * @param {string} nextArenaId
   */
  function selectArena(nextArenaId) {
    if (!nextArenaId) return;
    arenaId = String(nextArenaId);
    sendControl({ t: 'arena', arenaId });
    if (isHost) syncLobbyToGuest();
    safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
  }

  /**
   * Updates the local player's ready state.
   * @param {boolean} ready
   */
  function setReady(ready) {
    if (mySeat === 0) return;
    const p = getPlayer(mySeat);
    if (p) p.ready = Boolean(ready);
    sendControl({ t: 'ready', seat: mySeat, ready: Boolean(ready) });
    if (isHost) syncLobbyToGuest();
    safeCall(callbacks.onLobbyUpdate, getLobbyPayload());
  }

  /**
   * Starts the match (host authoritative) with a deterministic PRNG seed.
   * @param {number} [seed]
   */
  function startMatch(seed) {
    const matchSeed = (typeof seed === 'number' ? seed : Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const p1FighterId = getPlayer(1)?.fighterId || 'volt';
    const p2FighterId = getPlayer(2)?.fighterId || 'bront';

    matchActive = true;
    clearFreeze('match_start');
    for (const p of players) {
      p.rematch = false;
    }

    sendControl({
      t: 'start',
      seed: matchSeed,
      arenaId,
      p1FighterId,
      p2FighterId,
    });

    safeCall(callbacks.onMatchStart, {
      seed: matchSeed,
      arenaId,
      p1FighterId,
      p2FighterId,
      players: players.map((p) => ({ ...p })),
    });
  }

  /**
   * Sends a 60Hz input frame over the unreliable/fast channel (falling back to control channel).
   * @param {Object} payload
   * @param {number} payload.f - Frame index.
   * @param {number} payload.m - 10-bit input mask.
   * @param {number[]} [payload.r] - Redundant previous masks `[prevMask1, prevMask2]`.
   * @param {number} [payload.h] - Optional deterministic state hash.
   * @returns {boolean}
   */
  function sendInputFrame(payload) {
    if (!payload) return false;
    const packet = {
      t: 'in',
      f: payload.f | 0,
      m: payload.m & 0x3ff,
      r: Array.isArray(payload.r) ? payload.r.slice(0, 2).map((x) => x & 0x3ff) : [],
    };
    if (typeof payload.h === 'number') {
      packet.h = payload.h >>> 0;
    }

    const target = inputConn && inputConn.open ? inputConn : controlConn;
    if (!target || !target.open) return false;
    try {
      target.send(packet);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Sends a ping packet to measure RTT and jitter.
   * @returns {boolean}
   */
  function sendPing() {
    pingSeq++;
    return sendControl({ t: 'ping', id: pingSeq, ts: Date.now() });
  }

  /**
   * Requests a rematch after a match concludes.
   */
  function requestRematch() {
    if (mySeat === 0) return;
    const p = getPlayer(mySeat);
    if (p) p.rematch = true;
    sendControl({ t: 'rematch', seat: mySeat });

    const p1 = getPlayer(1);
    const p2 = getPlayer(2);
    if (p1?.rematch && p2?.rematch) {
      p1.rematch = false;
      p2.rematch = false;
      safeCall(callbacks.onRematch);
    }
  }

  /**
   * Checks signaling and data-channel health, attempting reconnect if signaling dropped.
   * @returns {{ ok: boolean, status: string, peerDisconnected: boolean, controlOpen: boolean, inputOpen: boolean }}
   */
  function ensureConnected() {
    const peerDisconnected = Boolean(peer && peer.disconnected && !peer.destroyed);
    if (peerDisconnected) {
      try {
        peer.reconnect();
      } catch (_) {}
    }
    const controlOpen = Boolean(controlConn && controlConn.open);
    const inputOpen = Boolean(inputConn && inputConn.open);
    return {
      ok: Boolean(peer && !peer.destroyed && !peerDisconnected && controlOpen),
      status,
      peerDisconnected,
      controlOpen,
      inputOpen,
    };
  }

  /**
   * Leaves the current room gracefully, notifying the peer.
   * @param {string} [reason='left']
   */
  function leaveRoom(reason = 'left') {
    if (controlConn && controlConn.open) {
      try {
        controlConn.send({ t: 'leave', reason });
      } catch (_) {}
    }
    teardownPeer();
    resetRoomState();
    safeCall(callbacks.onLeft, reason);
  }

  /**
   * Permanently destroys the transport and frees all resources.
   */
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    teardownPeer();
    resetRoomState();
  }

  /**
   * Returns a snapshot of the current transport state.
   * @returns {Object}
   */
  function getState() {
    return {
      status,
      roomCode,
      isHost,
      mySeat,
      matchActive,
      arenaId,
      players: players.map((p) => ({ ...p })),
      pingMs,
      jitterMs,
      freezeActive,
      freezeRemainingMs: freezeActive ? Math.max(0, freezeDeadline - Date.now()) : 0,
      controlOpen: Boolean(controlConn && controlConn.open),
      inputOpen: Boolean(inputConn && inputConn.open),
    };
  }

  return {
    hostRoom,
    joinRoom,
    selectFighter,
    selectArena,
    setReady,
    startMatch,
    sendInputFrame,
    sendPing,
    requestRematch,
    ensureConnected,
    leaveRoom,
    destroy,
    getState,
  };
}
