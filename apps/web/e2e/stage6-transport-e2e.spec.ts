import { test, expect, type Page } from '@playwright/test';

const WS_MODE = process.env.VITE_USE_WS_MULTIPLAYER === 'true';

async function initGuestSession(page: Page, username: string) {
  await page.goto('/');
  const status = await page.evaluate(async (name) => {
    const res = await fetch('/api/v1/guest/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name }),
    });
    return res.status;
  }, username);
  expect([200, 201]).toContain(status);
}

test.describe('Stage 6.4 Real WebSocket Transport E2E', () => {
  test.skip(!WS_MODE, 'WS transport tests run only when VITE_USE_WS_MULTIPLAYER=true');

  test('Drop Four: two-browser room creation, join, and two-way move sync', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await initGuestSession(pageA, `DfA_${Date.now()}`);
      await initGuestSession(pageB, `DfB_${Date.now()}`);

      await pageA.goto('/games/drop-four');
      await pageB.goto('/games/drop-four');

      await pageA.getByRole('button', { name: 'Online (WS)' }).click();
      await pageA.getByRole('button', { name: 'Create Room' }).click();
      const dfPill = pageA.locator('.pill', { hasText: 'Room:' });
      await expect(dfPill).toBeVisible({ timeout: 5000 });
      const dfCode = (await dfPill.innerText()).replace('Room:', '').trim();

      await pageB.getByRole('button', { name: 'Online (WS)' }).click();
      await pageB.getByLabel('Room Code').fill(dfCode);
      await pageB.getByRole('button', { name: 'Join' }).click();
      await expect(pageB.locator('.pill', { hasText: `Room: ${dfCode}` })).toBeVisible({ timeout: 5000 });

      // Legal move from Browser A (col 0) and legal response from Browser B (col 1)
      await pageA.locator('.df-cell').first().click();
      await expect(pageB.locator('.df-cell.last')).toHaveCount(1, { timeout: 5000 });
      await pageB.locator('.df-cell').nth(1).click();
      await expect(pageA.locator('.df-cell.last')).toHaveCount(1, { timeout: 5000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('Memory Match Duel: two-browser room creation, join, card flip sync, and chat', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await initGuestSession(pageA, `MmA_${Date.now()}`);
      await initGuestSession(pageB, `MmB_${Date.now()}`);

      await pageA.goto('/games/memory-match');
      await pageB.goto('/games/memory-match');

      await pageA.getByRole('button', { name: 'Create WS Room' }).click();
      const mmPill = pageA.locator('.pill', { hasText: 'WS Room:' });
      await expect(mmPill).toBeVisible({ timeout: 5000 });
      const mmCode = (await mmPill.innerText()).replace('WS Room:', '').trim();

      await pageB.getByLabel('WS Room Code').fill(mmCode);
      await pageB.getByRole('button', { name: 'Join WS Room' }).click();
      await expect(pageB.locator('.pill', { hasText: `WS Room: ${mmCode}` })).toBeVisible({ timeout: 5000 });

      await pageA.getByTestId('mm-card-0').click();
      await expect(pageA.getByTestId('mm-card-0')).not.toHaveText('?', { timeout: 5000 });
      await expect(pageB.getByTestId('mm-card-0')).not.toHaveText('?', { timeout: 5000 });

      await pageA.getByTestId('mm-card-1').click();
      await expect(pageA.getByTestId('mm-card-1')).not.toHaveText('?', { timeout: 5000 });
      await expect(pageB.getByTestId('mm-card-1')).not.toHaveText('?', { timeout: 5000 });

      // Browser B flips card 2 when turn passes (or Browser A if 0 & 1 matched)
      const s0 = await pageA.getByTestId('mm-card-0').innerText();
      const s1 = await pageA.getByTestId('mm-card-1').innerText();
      if (s0 !== s1) {
        await pageB.getByTestId('mm-card-2').click();
      } else {
        await pageA.getByTestId('mm-card-2').click();
      }
      await expect(pageA.getByTestId('mm-card-2')).not.toHaveText('?', { timeout: 5000 });
      await expect(pageB.getByTestId('mm-card-2')).not.toHaveText('?', { timeout: 5000 });

      await pageA.getByLabel('WS Chat Message').fill('hello-mm-e2e');
      await pageA.getByRole('button', { name: 'Send Chat' }).click();
      await expect(pageB.getByText('hello-mm-e2e')).toBeVisible({ timeout: 5000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('Ultimate Tic Tac Toe: two-browser room creation, join, two-way moves, and chat', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    pageA.on('websocket', (ws) => {
      ws.on('framesent', (f) => console.log('UTTT_A SENT:', f.payload));
      ws.on('framereceived', (f) => console.log('UTTT_A RECV:', f.payload));
    });

    try {
      await initGuestSession(pageA, `UtA_${Date.now()}`);
      await initGuestSession(pageB, `UtB_${Date.now()}`);

      await pageA.goto('/games/ultimate-tic-tac-toe');
      await pageB.goto('/games/ultimate-tic-tac-toe');

      await pageA.getByRole('button', { name: 'Create WS Room' }).click();
      const utPill = pageA.locator('.pill', { hasText: 'WS Room:' });
      await expect(utPill).toBeVisible({ timeout: 5000 });
      const utCode = (await utPill.innerText()).replace('WS Room:', '').trim();

      await pageB.getByLabel('WS Room Code').fill(utCode);
      await pageB.getByRole('button', { name: 'Join WS Room' }).click();
      await expect(pageB.locator('.pill', { hasText: `WS Room: ${utCode}` })).toBeVisible({ timeout: 5000 });

      await pageA.getByTestId('uttt-cell-0-0').click();
      await expect(pageB.getByTestId('uttt-cell-0-0')).toHaveText('X', { timeout: 5000 });

      await pageB.getByTestId('uttt-cell-0-1').click();
      await expect(pageA.getByTestId('uttt-cell-0-1')).toHaveText('O', { timeout: 5000 });

      await pageA.getByLabel('WS Chat Message').fill('hello-uttt-e2e');
      await pageA.getByRole('button', { name: 'Send Chat' }).click();
      await expect(pageB.getByText('hello-uttt-e2e')).toBeVisible({ timeout: 5000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
