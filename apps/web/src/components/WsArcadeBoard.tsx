import { useState } from 'react';
import type { WsRoomClient } from '@arcade/networking';

interface MemoryMatchPublicState {
  cards: Array<{ symbol: string | null; flipped?: boolean; matched?: boolean }>;
  turn: number;
  scores?: number[];
  over?: boolean;
  winner?: number | null;
}

interface UtttPublicState {
  boards: Array<Array<number | null>>;
  macro?: Array<number | 'D' | null>;
  activeBoard?: number | null;
  turn: number;
  winner?: number | 'D' | null;
}

interface WsArcadeBoardProps {
  gameId: 'memory-match' | 'ultimate-tic-tac-toe';
  state: unknown;
  seat: number | null;
  client: WsRoomClient;
  settled: { matchId: string; winnerSeat: number | null; xpAwarded: Record<string, number> } | null;
  chatMessages: Array<{ sender: string; text: string }>;
}

export function WsArcadeBoard({
  gameId,
  state,
  seat,
  client,
  settled,
  chatMessages,
}: WsArcadeBoardProps) {
  const [chatInput, setChatInput] = useState('');

  const sendChat = () => {
    const text = chatInput.trim();
    if (!text) return;
    client.sendChat({
      id: `chat-${Date.now()}`,
      sender: seat !== null ? `Seat ${seat + 1}` : 'Player',
      text,
      timestamp: Date.now(),
    });
    setChatInput('');
  };

  return (
    <div className="card stack" data-testid={`ws-board-${gameId}`}>
      {settled && (
        <div className="pill" role="status">
          Match Settled — Winner: {settled.winnerSeat === null ? 'Draw' : `Seat ${settled.winnerSeat + 1}`}
        </div>
      )}

      {gameId === 'memory-match' && state && typeof state === 'object' && 'cards' in state ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '0.5rem',
          }}
        >
          {(state as MemoryMatchPublicState).cards.map((card, idx) => (
            <button
              key={idx}
              type="button"
              className="btn btn-sm"
              data-testid={`mm-card-${idx}`}
              disabled={Boolean(card.matched) || (state as MemoryMatchPublicState).over}
              onClick={() => client.sendMove({ cardIdx: idx })}
            >
              {card.symbol ?? '?'}
            </button>
          ))}
        </div>
      ) : null}

      {gameId === 'ultimate-tic-tac-toe' && state && typeof state === 'object' && 'boards' in state ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '0.75rem',
          }}
        >
          {(state as UtttPublicState).boards.map((board, boardIdx) => (
            <div
              key={boardIdx}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '0.25rem',
              }}
            >
              {board.map((cell, cellIdx) => (
                <button
                  key={cellIdx}
                  type="button"
                  className="btn btn-sm"
                  data-testid={`uttt-cell-${boardIdx}-${cellIdx}`}
                  disabled={cell !== null || (state as UtttPublicState).winner !== null}
                  onClick={() => client.sendMove({ boardIdx, cellIdx })}
                >
                  {cell ?? '·'}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <div className="row" style={{ gap: '0.5rem' }}>
        <input
          aria-label="WS Chat Message"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="Say something..."
          maxLength={160}
        />
        <button type="button" className="btn btn-sm" onClick={sendChat}>
          Send Chat
        </button>
      </div>
      {chatMessages.length > 0 && (
        <div className="stack" style={{ gap: '0.25rem' }}>
          {chatMessages.map((m, idx) => (
            <div key={idx} className="muted" style={{ fontSize: '0.85rem' }}>
              <strong>{m.sender}:</strong> {m.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
