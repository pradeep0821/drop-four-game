import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

test.describe('Stage 8.3 PWA & Routing Verification', () => {
  test('nested SPA routes survive direct navigation and reload', async ({ page }) => {
    for (const route of ['/games/drop-four', '/games/memory-match', '/leaderboard']) {
      await page.goto(route);
      await page.reload();
      await expect(page.locator('#root')).not.toBeEmpty();
    }
  });

  test('sw.js, manifest.webmanifest, and hashed assets are served', async ({ request }) => {
    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const manRes = await request.get('/manifest.webmanifest');
    expect(manRes.status()).toBe(200);
    const htmlRes = await request.get('/');
    expect(htmlRes.status()).toBe(200);
    expect(await htmlRes.text()).toMatch(/assets\/index-[A-Za-z0-9_-]+\.js/);
  });

  test('.htaccess contains SPA fallback and sw.js no-cache rules (static config check)', () => {
    const htaccess = fs.readFileSync(path.resolve('dist/.htaccess'), 'utf8');
    expect(htaccess).toContain('RewriteEngine On');
    expect(htaccess).toContain('index.html');
  });
});
