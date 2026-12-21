import { test, expect } from '@playwright/test';

/**
 * Phase 1 Control Shield E2E Tests (strict-mode-safe locators)
 */
test.describe('Control Shield (/daily-reconciliation)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/daily-reconciliation');
    await page.waitForURL(/.*\/(daily-reconciliation|welcome|login)/, { timeout: 15000 });
  });

  test('loads control shield tabs when authenticated', async ({ page }) => {
    const url = page.url();
    test.skip(url.includes('/welcome') || url.includes('/login'), 'Skipping: unauthenticated');

    await expect(page.getByRole('button', { name: /ورديات الكاشير/ })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /الحارس المحاسبي الآلي/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /الاعتمادات/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /أخطاء المزامنة/ })).toBeVisible();
  });

  test('switches between Watchdog, Shifts, Approvals, and Dead-Letter tabs', async ({ page }) => {
    const url = page.url();
    test.skip(url.includes('/welcome') || url.includes('/login'), 'Skipping: unauthenticated');

    await page.getByRole('button', { name: /الحارس المحاسبي الآلي/ }).click();
    await expect(page.getByRole('button', { name: /تشغيل الفحص الآن/ })).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /ورديات الكاشير/ }).click();
    await expect(page.getByRole('heading', { name: /ورديات الكاشير وتقرير الإقفال/ })).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /الاعتمادات/ }).click();
    await expect(page.getByRole('heading', { name: /نظام الاعتماد المزدوج/ })).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /أخطاء المزامنة/ }).click();
    await expect(page.getByRole('heading', { name: /مراقب أخطاء المزامنة بالخادم/ })).toBeVisible({ timeout: 10000 });
  });
});
