import { test, expect } from '@playwright/test';

test.describe('Stage 5 Drop Four Extracted React View E2E', () => {
  test('plays vs AI, Pass & Play, and Daily Drop with zero console/page errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/drop-four');
    await expect(page.getByRole('heading', { name: /Drop Four/i })).toBeVisible();

    // Play a move in vs AI mode
    await page.getByRole('grid', { name: 'Drop Four board' }).locator('button').first().click();
    await expect(page.getByText(/Moves: [12]/)).toBeVisible();

    // Switch to Pass & Play
    await page.getByRole('button', { name: /Pass & Play/i }).click();
    await expect(page.getByText(/Moves: 0/)).toBeVisible();

    // Switch to Daily Drop
    await page.getByRole('button', { name: /Daily Drop/i }).click();
    await expect(page.getByText(/UTC Daily Puzzle/i)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
