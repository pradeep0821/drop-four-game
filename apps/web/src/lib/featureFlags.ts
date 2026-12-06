import type { WsSupportedGameId } from '@arcade/networking';

export const WS_SUPPORTED_GAMES: readonly WsSupportedGameId[] = [
  'drop-four',
  'memory-match',
  'ultimate-tic-tac-toe',
] as const;

/**
 * Returns true only when VITE_USE_WS_MULTIPLAYER is explicitly set to 'true'.
 * Defaults to false so PeerJS remains the active transport unless opted in.
 */
export function isWsMultiplayerEnabled(
  env: Record<string, unknown> = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {},
): boolean {
  return env?.VITE_USE_WS_MULTIPLAYER === 'true';
}

export function isWsSupportedGame(gameId: string): gameId is WsSupportedGameId {
  return (WS_SUPPORTED_GAMES as readonly string[]).includes(gameId);
}

export function getWsBaseUrl(loc: { protocol: string; host: string } = window.location): string {
  const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}`;
}
