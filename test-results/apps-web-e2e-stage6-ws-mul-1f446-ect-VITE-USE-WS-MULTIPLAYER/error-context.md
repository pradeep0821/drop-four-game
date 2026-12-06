# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: apps/web/e2e/stage6-ws-multiplayer.spec.ts >> Stage 6.4 Two-Browser WebSocket Multiplayer >> Memory Match & Ultimate Tic Tac Toe: WS room controls respect VITE_USE_WS_MULTIPLAYER
- Location: apps/web/e2e/stage6-ws-multiplayer.spec.ts:36:3

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/games/memory-match", waiting until "load"

```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('Stage 6.4 Two-Browser WebSocket Multiplayer', () => {
  4  |   test('Drop Four: two-browser room creation, join, and authoritative move sync', async ({ browser }) => {
  5  |     const ctxA = await browser.newContext();
  6  |     const ctxB = await browser.newContext();
  7  |     const pageA = await ctxA.newPage();
  8  |     const pageB = await ctxB.newPage();
  9  | 
  10 |     try {
  11 |       await pageA.goto('/games/drop-four');
  12 |       await pageB.goto('/games/drop-four');
  13 | 
  14 |       const onlineBtnA = pageA.getByRole('button', { name: 'Online (WS)' });
  15 |       if ((await onlineBtnA.count()) === 0) {
  16 |         test.skip(true, 'VITE_USE_WS_MULTIPLAYER is false in this build');
  17 |         return;
  18 |       }
  19 | 
  20 |       await onlineBtnA.click();
  21 |       await pageA.getByRole('button', { name: 'Create Room' }).click();
  22 |       const roomPill = pageA.locator('.pill', { hasText: 'Room:' });
  23 |       await expect(roomPill).toBeVisible({ timeout: 5000 });
  24 |       const roomCode = (await roomPill.innerText()).replace('Room:', '').trim();
  25 | 
  26 |       await pageB.getByRole('button', { name: 'Online (WS)' }).click();
  27 |       await pageB.getByLabel('Room Code').fill(roomCode);
  28 |       await pageB.getByRole('button', { name: 'Join' }).click();
  29 |       await expect(pageB.locator('.pill', { hasText: `Room: ${roomCode}` })).toBeVisible({ timeout: 5000 });
  30 |     } finally {
  31 |       await ctxA.close();
  32 |       await ctxB.close();
  33 |     }
  34 |   });
  35 | 
  36 |   test('Memory Match & Ultimate Tic Tac Toe: WS room controls respect VITE_USE_WS_MULTIPLAYER', async ({ page }) => {
> 37 |     await page.goto('/games/memory-match');
     |                ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  38 |     const createWs = page.getByRole('button', { name: 'Create WS Room' });
  39 |     if ((await createWs.count()) === 0) {
  40 |       // Flag is false by default — PeerJS path remains active
  41 |       await expect(createWs).toHaveCount(0);
  42 |     } else {
  43 |       await expect(createWs).toBeVisible();
  44 |     }
  45 |   });
  46 | });
  47 | 
```