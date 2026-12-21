import { test, expect } from '@playwright/test';

/**
 * Inter-Branch Transfers & Command Palette (Ctrl+K) E2E Tests
 */
test.describe('Transfers & Unified Command Search', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/inventory');
    await page.waitForURL(/.*\/(inventory|welcome|login)/, { timeout: 15000 });
  });

  test('opens Ctrl+K command palette with live search placeholder', async ({ page }) => {
    const url = page.url();
    test.skip(url.includes('/welcome') || url.includes('/login'), 'Skipping: unauthenticated');

    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/ابحث عن صفحة، قطعة غيار/)).toBeVisible({ timeout: 8000 });
    await page.keyboard.press('Escape');
  });

  test('loads inventory view without crashing', async ({ page }) => {
    const url = page.url();
    test.skip(url.includes('/welcome') || url.includes('/login'), 'Skipping: unauthenticated');

    await expect(page.locator('body')).not.toBeEmpty();
    await expect(page.getByText(/مخزون|منتجات|مناقلة|inventory/i).first()).toBeVisible({
      timeout: 10000,
    });
  });
});
