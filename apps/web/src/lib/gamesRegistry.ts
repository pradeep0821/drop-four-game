export interface LegacyGameHandle {
  destroy?: () => void;
}

export interface LegacyGameModule {
  mount: (container: HTMLElement, ctx?: Record<string, unknown>) => LegacyGameHandle | void;
}

export interface ArcadeGameMeta {
  id: string;
  title: string;
  icon: string;
  accent: string;
  category: 'strategy' | 'puzzle' | 'action';
  modes: string[];
  description: string;
  hasDaily: boolean;
  native?: boolean;
  route: string;
  load?: () => Promise<LegacyGameModule>;
  loadLegacy?: () => Promise<LegacyGameModule>;
}

export const ARCADE_GAMES: readonly ArcadeGameMeta[] = [
  {
    id: 'drop-four',
    title: 'Drop Four',
    icon: '🔴',
    accent: '#ff4d6d',
    category: 'strategy',
    modes: ['Pass & Play', 'vs AI', 'Daily Drop'],
    description: 'Classic Connect Four for 2–4 players with smart AI & daily challenges.',
    hasDaily: true,
    native: true,
    route: '/drop-four',
  },
  {
    id: 'word-hunt',
    title: 'Word Hunt',
    icon: '🔤',
    accent: '#7c5cff',
    category: 'puzzle',
    modes: ['Daily', 'Relaxed', 'Timed'],
    description: 'Swipe or tap to uncover hidden words across 8 themed grids.',
    hasDaily: true,
    route: '/games/word-hunt',
    load: () => import('@arcade/word-hunt') as Promise<LegacyGameModule>,
    loadLegacy: () => import('../../../../js/games/word-hunt/index.js') as Promise<LegacyGameModule>,
  },
  {
    id: 'ultimate-tic-tac-toe',
    title: 'Ultimate Tic Tac Toe',
    icon: '✖️',
    accent: '#3a86ff',
    category: 'strategy',
    modes: ['2P Local', 'vs AI', 'Online'],
    description: 'Nine nested boards where every move dictates your opponent’s next battleground.',
    hasDaily: false,
    route: '/games/ultimate-tic-tac-toe',
    load: () => import('@arcade/ultimate-tic-tac-toe') as Promise<LegacyGameModule>,
    loadLegacy: () =>
      import('../../../../js/games/ultimate-tic-tac-toe/index.js') as Promise<LegacyGameModule>,
  },
  {
    id: 'reflex-rush',
    title: 'Reflex Rush',
    icon: '⚡',
    accent: '#12b886',
    category: 'action',
    modes: ['Practice', 'Daily', '2P Duel'],
    description: 'Test your millisecond reaction speed across 5 rounds with false-start detection.',
    hasDaily: true,
    route: '/games/reflex-rush',
    load: () => import('@arcade/reflex-rush') as Promise<LegacyGameModule>,
    loadLegacy: () => import('../../../../js/games/reflex-rush/index.js') as Promise<LegacyGameModule>,
  },
  {
    id: 'memory-match',
    title: 'Memory Match Duel',
    icon: '🃏',
    accent: '#f59f00',
    category: 'puzzle',
    modes: ['Solo', 'Daily', '2P Local', 'Online'],
    description: 'Flip cards, build streaks, and duel friends locally or online.',
    hasDaily: true,
    route: '/games/memory-match',
    load: () => import('@arcade/memory-match') as Promise<LegacyGameModule>,
    loadLegacy: () => import('../../../../js/games/memory-match/index.js') as Promise<LegacyGameModule>,
  },
];

export function getGameById(gameId: string | undefined): ArcadeGameMeta | undefined {
  if (!gameId) return undefined;
  return ARCADE_GAMES.find((g) => g.id === gameId);
}

export function getUtcDateString(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
