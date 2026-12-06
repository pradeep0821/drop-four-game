import { test, expect } from '@playwright/test';

const WS_MODE = process.env.VITE_USE_WS_MULTIPLAYER === 'true';

test.describe('Stage 6.4 Two-Browser Multiplayer E2E', () => {
  test('Drop Four: two-browser WS mode or PeerJS/local fallback', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await pageA.goto('/games/drop-four');
      await pageB.goto('/games/drop-four');

      const onlineBtnA = pageA.getByRole('button', { name: 'Online (WS)' });
      if (WS_MODE) {
        await expect(onlineBtnA).toBeVisible();
        await onlineBtnA.click();
        await expect(pageA.getByRole('button', { name: 'Create Room' })).toBeVisible();
      } else {
        await expect(onlineBtnA).toHaveCount(0);
        await expect(pageA.getByRole('button', { name: 'Pass & Play' })).toBeVisible();
        await expect(pageB.getByRole('button', { name: 'Pass & Play' })).toBeVisible();
      }
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('Memory Match Duel & Ultimate Tic Tac Toe: two-browser WS mode or PeerJS fallback', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      for (const gameId of ['memory-match', 'ultimate-tic-tac-toe']) {
        await pageA.goto(`/games/${gameId}`);
        await pageB.goto(`/games/${gameId}`);
        const createWsA = pageA.getByRole('button', { name: 'Create WS Room' });
        const createWsB = pageB.getByRole('button', { name: 'Create WS Room' });
        if (WS_MODE) {
          await expect(createWsA).toBeVisible();
          await expect(createWsB).toBeVisible();
        } else {
          await expect(createWsA).toHaveCount(0);
          await expect(createWsB).toHaveCount(0);
        }
      }
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
