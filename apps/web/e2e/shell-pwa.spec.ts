import { test, expect } from '@playwright/test';

test.describe('Stage 2 Shell, Theme, Reduced Motion & PWA Offline', () => {
  test('renders all shell routes, toggles theme & reduced motion, and works offline', async ({ page, context }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('Buildrivo')).toBeVisible();

    for (const path of ['/daily', '/leaderboard', '/profile', '/settings']) {
      await page.goto(path);
      await expect(page.locator('main.app-main')).toBeVisible();
    }

    // Verify Theme & Reduced Motion controls on /settings
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Reduced' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');

    // Verify legal pages are reachable directly
    const privacyRes = await page.request.get('/privacy.html');
    expect(privacyRes.ok()).toBe(true);
    const termsRes = await page.request.get('/terms.html');
    expect(termsRes.ok()).toBe(true);

    // Wait for Service Worker registration & test offline navigation
    await page.goto('/');
    await page.waitForFunction(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Buildrivo')).toBeVisible();
    await expect(page.getByText(/You are offline/i)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
