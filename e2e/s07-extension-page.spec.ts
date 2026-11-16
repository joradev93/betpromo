/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

/**
 * S07 /extension without the extension: the browser test runs bundled Chromium, which is not
 * Google Chrome (decision 7), so the page says so; posing as Chrome, it shows the install steps.
 */
test.describe('S07 extension page', () => {
  test('in a browser that is not Google Chrome it says Chrome only', async ({ page }) => {
    await page.goto('/extension');
    const state = page.getByTestId('extension-state');
    await expect(state).toHaveAttribute('data-state', 'not_chrome', { timeout: 10_000 });
    await expect(state).toContainText('Google Chrome only');
    await expect(page.locator('[data-spinner]')).toHaveCount(0);
  });

  test('in Google Chrome without the extension it shows the install steps and keeps looking', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgentData', {
        get: () => ({ brands: [{ brand: 'Google Chrome' }, { brand: 'Chromium' }] }),
      });
    });
    await page.goto('/extension');
    const state = page.getByTestId('extension-state');
    await expect(state).toHaveAttribute('data-state', 'missing', { timeout: 10_000 });
    await expect(state).toContainText('Load unpacked');
    await expect(page.getByRole('link', { name: 'Download extension' })).toHaveAttribute(
      'href',
      '/api/extension/download',
    );
    await expect(state).toContainText('Chrome Web Store');
  });
});
