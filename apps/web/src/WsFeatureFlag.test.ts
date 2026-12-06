import { describe, it, expect } from 'vitest';
import { getWsBaseUrl, isWsMultiplayerEnabled, isWsSupportedGame } from './lib/featureFlags';

describe('Step 6.3 Client WebSocket Feature Flags', () => {
  it('defaults VITE_USE_WS_MULTIPLAYER to false', () => {
    expect(isWsMultiplayerEnabled({})).toBe(false);
    expect(isWsMultiplayerEnabled({ VITE_USE_WS_MULTIPLAYER: undefined })).toBe(false);
    expect(isWsMultiplayerEnabled({ VITE_USE_WS_MULTIPLAYER: 'false' })).toBe(false);
    expect(isWsMultiplayerEnabled({ VITE_USE_WS_MULTIPLAYER: '' })).toBe(false);
    expect(isWsMultiplayerEnabled({ VITE_USE_WS_MULTIPLAYER: 'true' })).toBe(true);
  });

  it('allows only drop-four, memory-match, and ultimate-tic-tac-toe', () => {
    expect(isWsSupportedGame('drop-four')).toBe(true);
    expect(isWsSupportedGame('memory-match')).toBe(true);
    expect(isWsSupportedGame('ultimate-tic-tac-toe')).toBe(true);
    expect(isWsSupportedGame('word-hunt')).toBe(false);
    expect(isWsSupportedGame('reflex-rush')).toBe(false);
  });

  it('derives ws/wss base URL from location protocol and host', () => {
    expect(getWsBaseUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe('ws://localhost:5173');
    expect(getWsBaseUrl({ protocol: 'https:', host: 'arcade.example.com' })).toBe('wss://arcade.example.com');
  });
});
