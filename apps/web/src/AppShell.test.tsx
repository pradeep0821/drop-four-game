// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routeConfig } from './App';
import { GameErrorBoundary } from './components/GameErrorBoundary';
import { isActiveMatchRoute } from './components/AppShell';
import { useAppStore } from './stores/appStore';

describe('Stage 2 AppShell, ErrorBoundary, Theme, ReducedMotion & PWA', () => {
  afterEach(() => {
    cleanup();
  });
  beforeEach(() => {
    useAppStore.getState().resetProgress();
    useAppStore.getState().setThemeMode('dark');
    useAppStore.getState().setReducedMotion('off');
    useAppStore.getState().setPwaUpdate(false, null);
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-reduced-motion');
  });

  it('renders AppShell navigation, sets dark theme and reduced motion attributes', () => {
    const router = createMemoryRouter(routeConfig, { initialEntries: ['/settings'] });
    render(<RouterProvider router={router} />);

    expect(screen.getByText('Buildrivo')).toBeTruthy();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-reduced-motion')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: 'Reduced' }));
    expect(document.documentElement.getAttribute('data-reduced-motion')).toBe('true');
  });

  it('shows PWA update banner on non-match routes and defers it on active match routes', () => {
    useAppStore.getState().setPwaUpdate(true, async () => {});

    const hubRouter = createMemoryRouter(routeConfig, { initialEntries: ['/'] });
    const { unmount } = render(<RouterProvider router={hubRouter} />);
    expect(screen.getByTestId('pwa-update-banner')).toBeTruthy();
    unmount();

    expect(isActiveMatchRoute('/drop-four')).toBe(true);
    expect(isActiveMatchRoute('/games/word-hunt')).toBe(true);
    expect(isActiveMatchRoute('/')).toBe(false);

    const matchRouter = createMemoryRouter(routeConfig, { initialEntries: ['/drop-four'] });
    render(<RouterProvider router={matchRouter} />);
    expect(screen.queryByTestId('pwa-update-banner')).toBeNull();
  });

  it('GameErrorBoundary catches thrown child render errors and shows fallback UI', () => {
    function Boom(): never {
      throw new Error('Simulated render crash');
    }
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <GameErrorBoundary gameId="test-game">
              <Boom />
            </GameErrorBoundary>
          ),
        },
      ],
      { initialEntries: ['/'] },
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByText(/Something went wrong/i)).toBeTruthy();
    expect(screen.getByText(/Simulated render crash/)).toBeTruthy();
  });
});
