import { Suspense, lazy, useEffect } from 'react';
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import { AppShell } from './components/AppShell';
import { ArcadeGameHost } from './components/ArcadeGameHost';
import { GameErrorBoundary } from './components/GameErrorBoundary';
import { DailyView } from './features/DailyView';
import { DropFourView } from './features/DropFourView';
import { HomeView } from './features/HomeView';
import { LeaderboardView } from './features/LeaderboardView';
import { ProfileView } from './features/ProfileView';
import { SettingsView } from './features/SettingsView';

const LazyThreeReference = lazy(() =>
  import('./refs/ThreeReference').then((m) => ({ default: m.ThreeReference })),
);
const LazyPhaserReference = lazy(() =>
  import('./refs/PhaserReference').then((m) => ({ default: m.PhaserReference })),
);

const LEGACY_HASH_MAP: Record<string, string> = {
  '#/': '/',
  '#/menu': '/',
  '#/home': '/',
  '#/drop-four': '/drop-four',
  '#/daily': '/daily',
  '#/leaderboard': '/leaderboard',
  '#/profile': '/profile',
  '#/settings': '/settings',
  '#/word-hunt': '/games/word-hunt',
  '#/ultimate-tic-tac-toe': '/games/ultimate-tic-tac-toe',
  '#/reflex-rush': '/games/reflex-rush',
  '#/memory-match': '/games/memory-match',
};

/**
 * Resolves legacy hash routes (`#/...`) and query invite links (`?uttt=`, `?mem=`)
 * into modern BrowserRouter paths.
 */
export function resolveLegacyRedirect(search: string, hash: string): string | null {
  const params = new URLSearchParams(search);
  const utttCode = params.get('uttt');
  if (utttCode) {
    return `/games/ultimate-tic-tac-toe?uttt=${encodeURIComponent(utttCode)}`;
  }

  const memCode = params.get('mem');
  if (memCode) {
    return `/games/memory-match?mem=${encodeURIComponent(memCode)}`;
  }

  if (hash) {
    const cleanHash = hash.split('?')[0];
    if (cleanHash in LEGACY_HASH_MAP) {
      return LEGACY_HASH_MAP[cleanHash];
    }
    if (cleanHash.startsWith('#/games/')) {
      return cleanHash.slice(1);
    }
  }

  return null;
}

function LegacyRedirectListener() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const target = resolveLegacyRedirect(location.search, location.hash);
    if (target && target !== `${location.pathname}${location.search}`) {
      navigate(target, { replace: true });
    }
  }, [location.hash, location.pathname, location.search, navigate]);

  return null;
}

function AppShellWithRedirects() {
  return (
    <>
      <LegacyRedirectListener />
      <AppShell />
    </>
  );
}

function GameRoutePage() {
  const { gameId = '' } = useParams<{ gameId: string }>();
  if (gameId === 'drop-four') {
    return <Navigate to="/drop-four" replace />;
  }
  return (
    <GameErrorBoundary gameId={gameId}>
      <ArcadeGameHost gameId={gameId} />
    </GameErrorBoundary>
  );
}

export const routeConfig = [
  {
    path: '/',
    element: <AppShellWithRedirects />,
    children: [
      { index: true, element: <HomeView /> },
      {
        path: 'drop-four',
        element: (
          <GameErrorBoundary gameId="drop-four">
            <DropFourView />
          </GameErrorBoundary>
        ),
      },
      { path: 'games/:gameId', element: <GameRoutePage /> },
      { path: 'daily', element: <DailyView /> },
      { path: 'leaderboard', element: <LeaderboardView /> },
      { path: 'profile', element: <ProfileView /> },
      { path: 'settings', element: <SettingsView /> },
      {
        path: 'refs/three',
        element: (
          <Suspense fallback={<div className="card">Loading Three.js reference…</div>}>
            <LazyThreeReference />
          </Suspense>
        ),
      },
      {
        path: 'refs/phaser',
        element: (
          <Suspense fallback={<div className="card">Loading Phaser reference…</div>}>
            <LazyPhaserReference />
          </Suspense>
        ),
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];

let cachedRouter: ReturnType<typeof createBrowserRouter> | null = null;

function getRouter() {
  if (!cachedRouter) {
    cachedRouter = createBrowserRouter(routeConfig);
  }
  return cachedRouter;
}

export function App() {
  return <RouterProvider router={getRouter()} />;
}

export default App;
