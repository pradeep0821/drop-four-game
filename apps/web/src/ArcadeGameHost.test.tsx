// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routeConfig } from './App';

const LEGACY_IDS = ['word-hunt', 'ultimate-tic-tac-toe', 'reflex-rush', 'memory-match'] as const;

describe('Stage 3 Legacy Game Compatibility Bridge', () => {
  afterEach(() => {
    cleanup();
  });

  for (const gameId of LEGACY_IDS) {
    it(`launches, unmounts without orphan <style> tags, and relaunches ${gameId}`, async () => {
      const baselineStyles = document.head.querySelectorAll('style').length;

      // 1. Launch
      const router1 = createMemoryRouter(routeConfig, { initialEntries: [`/games/${gameId}`] });
      const { unmount: unmount1 } = render(<RouterProvider router={router1} />);

      await waitFor(() => {
        const host = document.querySelector(`[data-arcade-host="${gameId}"]`);
        expect(host).toBeTruthy();
        expect(host!.children.length).toBeGreaterThan(0);
      });

      // 2. Unmount and verify zero orphan <style> tags
      unmount1();
      expect(document.head.querySelectorAll('style').length).toBe(baselineStyles);

      // 3. Relaunch cleanly
      const router2 = createMemoryRouter(routeConfig, { initialEntries: [`/games/${gameId}`] });
      const { unmount: unmount2 } = render(<RouterProvider router={router2} />);
      await waitFor(() => {
        const host = document.querySelector(`[data-arcade-host="${gameId}"]`);
        expect(host).toBeTruthy();
        expect(host!.children.length).toBeGreaterThan(0);
      });
      unmount2();
      expect(document.head.querySelectorAll('style').length).toBe(baselineStyles);
    });
  }

  it('shows feature-flagged fallback UI when ?legacyFallback=1 is active', async () => {
    const router = createMemoryRouter(routeConfig, {
      initialEntries: ['/games/word-hunt?legacyFallback=1'],
    });
    render(<RouterProvider router={router} />);
    await waitFor(() => {
      expect(screen.getByTestId('legacy-fallback-card')).toBeTruthy();
    });
  });
});
