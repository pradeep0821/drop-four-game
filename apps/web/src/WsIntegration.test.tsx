// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ArcadeGameHost } from './components/ArcadeGameHost';
import { DropFourView } from './features/DropFourView';
import * as featureFlags from './lib/featureFlags';

const mockClose = vi.fn();
const mockConnect = vi.fn(async () => {});
const mockCreateRoom = vi.fn();
const mockReconnect = vi.fn();
const mockSendMove = vi.fn(() => 1);
const mockSendChat = vi.fn();
let lastWsOpts: Record<string, (...args: unknown[]) => void> = {};

vi.mock('@arcade/networking', async () => {
  const actual = await vi.importActual<typeof import('@arcade/networking')>('@arcade/networking');
  return {
    ...actual,
    createWsRoomClient: vi.fn((opts: Record<string, (...args: unknown[]) => void>) => {
      lastWsOpts = opts;
      return {
        connect: mockConnect,
        createRoom: mockCreateRoom,
        joinRoom: vi.fn(),
        reconnect: mockReconnect,
        sendMove: mockSendMove,
        sendChat: mockSendChat,
        ping: vi.fn(),
        getSession: () => ({ roomCode: 'ABCD23', seat: 0, epoch: 1, reconnectToken: 'tok-1' }),
        close: mockClose,
      };
    }),
  };
});

describe('Step 6.3 Game UI WebSocket Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hides Online (WS) in DropFourView when VITE_USE_WS_MULTIPLAYER is false', () => {
    vi.spyOn(featureFlags, 'isWsMultiplayerEnabled').mockReturnValue(false);
    render(
      <MemoryRouter>
        <DropFourView />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Online (WS)' })).toBeNull();
  });

  it('enables Online (WS) in DropFourView when VITE_USE_WS_MULTIPLAYER is true and cleans up on unmount', async () => {
    vi.spyOn(featureFlags, 'isWsMultiplayerEnabled').mockReturnValue(true);
    const { unmount } = render(
      <MemoryRouter>
        <DropFourView />
      </MemoryRouter>,
    );

    const onlineBtn = screen.getByRole('button', { name: 'Online (WS)' });
    fireEvent.click(onlineBtn);

    const createBtn = screen.getByRole('button', { name: 'Create Room' });
    fireEvent.click(createBtn);
    await Promise.resolve();
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockCreateRoom).toHaveBeenCalledWith(2);

    unmount();
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('gates memory-match and ultimate-tic-tac-toe WS UI behind VITE_USE_WS_MULTIPLAYER and cleans up on unmount', async () => {
    vi.spyOn(featureFlags, 'isWsMultiplayerEnabled').mockReturnValue(false);
    const { unmount: unmountOff } = render(
      <MemoryRouter>
        <ArcadeGameHost gameId="memory-match" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Create WS Room' })).toBeNull();
    unmountOff();

    vi.spyOn(featureFlags, 'isWsMultiplayerEnabled').mockReturnValue(true);

    // Memory Match Duel gameplay wiring
    {
      vi.clearAllMocks();
      const { unmount } = render(
        <MemoryRouter>
          <ArcadeGameHost gameId="memory-match" />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Create WS Room' }));
      await Promise.resolve();
      expect(mockConnect).toHaveBeenCalledTimes(1);
      expect(mockCreateRoom).toHaveBeenCalledTimes(1);

      lastWsOpts.onWelcome?.({
        seat: 0,
        roomCode: 'MM1234',
        epoch: 1,
        reconnectToken: 'tok-mm',
        players: [],
        state: { cards: [{ symbol: null }, { symbol: '★' }], turn: 0, over: false },
      });
      await Promise.resolve();

      const hiddenCard = await screen.findByTestId('mm-card-0');
      expect(hiddenCard.textContent).toBe('?');
      fireEvent.click(hiddenCard);
      expect(mockSendMove).toHaveBeenCalledWith({ cardIdx: 0 });

      // Authoritative state update
      lastWsOpts.onState?.({
        state: { cards: [{ symbol: '★', flipped: true }, { symbol: '★' }], turn: 0, over: false },
      });
      await Promise.resolve();
      expect((await screen.findByTestId('mm-card-0')).textContent).toBe('★');

      // Disconnect & reconnect
      lastWsOpts.onClose?.(1006, 'drop');
      const reconnBtn = await screen.findByRole('button', { name: 'Reconnect WS' });
      fireEvent.click(reconnBtn);
      await Promise.resolve();
      expect(mockReconnect).toHaveBeenCalledWith('MM1234', 'tok-1');
      lastWsOpts.onReconnected?.({
        seat: 0,
        roomCode: 'MM1234',
        epoch: 2,
        reconnectToken: 'tok-mm-2',
        players: [],
        state: { cards: [{ symbol: '★', flipped: true }, { symbol: '★' }], turn: 0, over: false },
      });
      await Promise.resolve();

      fireEvent.change(screen.getByLabelText('WS Chat Message'), { target: { value: 'glhf' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send Chat' }));
      expect(mockSendChat).toHaveBeenCalledWith(expect.objectContaining({ text: 'glhf' }));

      lastWsOpts.onMatchSettled?.({ matchId: 'm-mm', winnerSeat: 0, xpAwarded: { u1: 30 } });
      expect((await screen.findByRole('status')).textContent).toContain('Seat 1');

      unmount();
      expect(mockClose).toHaveBeenCalledTimes(1);
    }

    // Ultimate Tic Tac Toe gameplay wiring
    {
      vi.clearAllMocks();
      const { unmount } = render(
        <MemoryRouter>
          <ArcadeGameHost gameId="ultimate-tic-tac-toe" />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Create WS Room' }));
      await Promise.resolve();

      const emptyBoards = Array.from({ length: 9 }, () => Array(9).fill(null));
      lastWsOpts.onWelcome?.({
        seat: 0,
        roomCode: 'UT1234',
        epoch: 1,
        reconnectToken: 'tok-ut',
        players: [],
        state: { boards: emptyBoards, turn: 0, winner: null },
      });
      await Promise.resolve();

      const cell = await screen.findByTestId('uttt-cell-2-4');
      expect(cell.textContent).toBe('·');
      fireEvent.click(cell);
      expect(mockSendMove).toHaveBeenCalledWith({ boardIdx: 2, cellIdx: 4 });

      // Authoritative state update
      const updatedBoards = emptyBoards.map((b, bi) => (bi === 2 ? b.map((c, ci) => (ci === 4 ? 'X' : c)) : b));
      lastWsOpts.onState?.({
        state: { boards: updatedBoards, turn: 1, winner: null },
      });
      await Promise.resolve();
      expect((await screen.findByTestId('uttt-cell-2-4')).textContent).toBe('X');

      // Disconnect & reconnect
      lastWsOpts.onClose?.(1006, 'drop');
      const reconnBtn = await screen.findByRole('button', { name: 'Reconnect WS' });
      fireEvent.click(reconnBtn);
      await Promise.resolve();
      expect(mockReconnect).toHaveBeenCalledWith('UT1234', 'tok-1');

      // Settlement
      lastWsOpts.onMatchSettled?.({ matchId: 'm-ut', winnerSeat: 0, xpAwarded: { u1: 30 } });
      expect((await screen.findByRole('status')).textContent).toContain('Seat 1');

      unmount();
      expect(mockClose).toHaveBeenCalledTimes(1);
    }
  });
});
