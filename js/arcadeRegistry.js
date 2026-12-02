/**
 * Central Arcade Game Registry.
 * To add a new game in the future:
 * 1. Create `js/games/<game-id>/index.js` exporting `mount(container, ctx) -> { destroy() }`.
 * 2. Add an entry to `ARCADE_GAMES` below.
 * 3. Add its files to `CORE_ASSETS` in `sw.js` for offline support.
 */

export const ARCADE_GAMES = Object.freeze([
  {
    id: 'drop-four',
    title: 'Drop Four',
    icon: '🔴',
    accent: '#ff4d6d',
    category: 'strategy',
    tags: ['strategy', 'multiplayer'],
    modes: ['Pass & Play', 'vs AI', 'Online', 'Daily Drop'],
    description: 'Classic Connect Four for 2–4 players with smart AI, online rooms & daily puzzles.',
    hasDaily: true,
    offlineReady: true,
    native: true,
  },
  {
    id: 'word-hunt',
    title: 'Word Hunt',
    icon: '🔤',
    accent: '#7c5cff',
    category: 'puzzle',
    tags: ['puzzle'],
    modes: ['Daily', 'Relaxed', 'Timed'],
    description: 'Swipe or tap to uncover hidden words across 8 themed grids.',
    hasDaily: true,
    offlineReady: true,
    load: () => import('./games/word-hunt/index.js'),
  },
  {
    id: 'ultimate-tic-tac-toe',
    title: 'Ultimate Tic Tac Toe',
    icon: '✖️',
    accent: '#3a86ff',
    category: 'strategy',
    tags: ['strategy', 'multiplayer'],
    modes: ['2P Local', 'vs AI', 'Online'],
    description: 'Nine nested boards where every move dictates your opponent’s next battleground.',
    hasDaily: false,
    offlineReady: true,
    load: () => import('./games/ultimate-tic-tac-toe/index.js'),
  },
  {
    id: 'reflex-rush',
    title: 'Reflex Rush',
    icon: '⚡',
    accent: '#12b886',
    category: 'action',
    tags: ['action', 'multiplayer'],
    modes: ['Practice', 'Daily', '2P Duel'],
    description: 'Test your millisecond reaction speed across 5 rounds with false-start detection.',
    hasDaily: true,
    offlineReady: true,
    load: () => import('./games/reflex-rush/index.js'),
  },
  {
    id: 'memory-match',
    title: 'Memory Match Duel',
    icon: '🃏',
    accent: '#f59f00',
    category: 'puzzle',
    tags: ['puzzle', 'multiplayer'],
    modes: ['Solo', 'Daily', '2P Local', 'Online'],
    description: 'Flip cards, build streaks, and duel friends locally or online.',
    hasDaily: true,
    offlineReady: true,
    load: () => import('./games/memory-match/index.js'),
  },
]);
