import { test, expect } from '@playwright/test';

test.describe('Stage 6.4 Live PeerJS Fallback E2E (VITE_USE_WS_MULTIPLAYER=false)', () => {
  test('PeerJS signaling via 0.peerjs.com: Memory Match Duel two-browser room creation and join', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const errors: string[] = [];
    const peerWsUrls: string[] = [];
    pageA.on('pageerror', (e) => errors.push(`A:${e.message}`));
    pageB.on('pageerror', (e) => errors.push(`B:${e.message}`));
    pageA.on('websocket', (ws) => peerWsUrls.push(`A:${ws.url()}`));
    pageB.on('websocket', (ws) => peerWsUrls.push(`B:${ws.url()}`));

    try {
      await pageA.goto('/games/memory-match');
      await pageB.goto('/games/memory-match');

      await expect(pageA.getByRole('button', { name: 'Create WS Room' })).toHaveCount(0);
      await expect(pageB.getByRole('button', { name: 'Create WS Room' })).toHaveCount(0);

      await pageA.getByRole('button', { name: /Online/i }).first().click();
      await pageA.getByRole('button', { name: /Create Room/i }).first().click();

      await pageA.waitForTimeout(3000);
      const urlA = peerWsUrls.find((u) => u.startsWith('A:wss://0.peerjs.com'));
      expect(urlA).toBeDefined();
      const match = /id=df-mem-([A-Z0-9]+)/i.exec(urlA ?? '');
      expect(match?.[1]).toBeTruthy();
      const roomCode = match![1];

      await pageB.getByRole('button', { name: /Online/i }).first().click();
      await pageB.locator('input').first().fill(roomCode);
      await pageB.getByRole('button', { name: /Join/i }).first().click();

      await pageB.waitForTimeout(3000);
      console.log('PEERJS_WS_URLS:', peerWsUrls);
      expect(peerWsUrls.some((u) => u.startsWith('B:wss://0.peerjs.com'))).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
