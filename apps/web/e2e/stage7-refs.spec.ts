import { test, expect } from '@playwright/test';

test.describe('Stage 7 Reference Modules (Browser)', () => {
  test('ThreeReference mounts, initializes WebGPU or WebGL2, resizes, and unmounts cleanly', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/refs/three');
    await expect(page.getByTestId('three-reference')).toBeVisible({ timeout: 10_000 });
    const pill = page.getByTestId('three-backend-pill');
    await expect(pill).not.toHaveText('Backend: loading', { timeout: 10_000 });

    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto('/');
    await expect(page.getByTestId('three-reference')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('PhaserReference mounts Phaser 3.90, renders canvas, and destroys on route unmount', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/refs/phaser');
    await expect(page.getByTestId('phaser-reference')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('phaser-status-pill')).toHaveText('Status: ready', { timeout: 10_000 });
    await expect(page.locator('[data-testid="phaser-canvas-container"] canvas')).toHaveCount(1);

    await page.goto('/');
    await expect(page.getByTestId('phaser-reference')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
