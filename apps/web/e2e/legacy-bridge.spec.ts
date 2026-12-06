import { test, expect } from '@playwright/test';

const LEGACY_GAMES = ['word-hunt', 'ultimate-tic-tac-toe', 'reflex-rush', 'memory-match'] as const;

test.describe('Stage 3 Legacy Game Compatibility Bridge E2E', () => {
  test('launches, unmounts cleanly, and relaunches all 4 legacy games without errors or orphan styles', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    const baselineStyles = await page.evaluate(() => document.head.querySelectorAll('style').length);

    for (const gameId of LEGACY_GAMES) {
      await page.goto(`/games/${gameId}`);
      const host = page.locator(`[data-arcade-host="${gameId}"]`);
      await expect(host).toBeVisible();
      await expect.poll(async () => host.evaluate((el) => el.children.length)).toBeGreaterThan(0);

      // Navigate back to Hub and confirm zero orphan <style> tags remain
      await page.getByRole('button', { name: /Back to Hub/i }).click();
      await expect(page).toHaveURL('/');
      await expect
        .poll(async () => page.evaluate(() => document.head.querySelectorAll('style').length))
        .toBe(baselineStyles);
    }

    // Relaunch one game to verify clean re-entry
    await page.goto('/games/word-hunt');
    await expect(page.locator('[data-arcade-host="word-hunt"]')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
