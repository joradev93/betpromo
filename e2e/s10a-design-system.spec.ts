/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// page.evaluate callbacks run in the browser.
import { type Page, expect, test } from '@playwright/test';

/**
 * S10a — design system and honesty primitives (docs/phases/S10a-design-system.md), on the review
 * route /primitives. Expectations come from docs/design-brief.md §6, §7, §7a, §8 and §9.
 */
const DESKTOP_ONLY = 'BetPromoAI is built for desktop. Open on a larger screen to continue.';

/** Clicks or keys sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 15_000 });
}

const region = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return 'none';
    if (el.closest('main') !== null) return 'main';
    if (el.closest('[role="region"][aria-label="Notice"]') !== null) return 'banner';
    if (el.closest('nav') !== null) return 'nav';
    if (el.closest('header') !== null) return 'top';
    return 'other';
  });

test.describe('S10a design system', () => {
  test('the primitives route renders every honesty primitive in its states', async ({ page }) => {
    await page.goto('/primitives');

    const none = page.getByTestId('historic-none');
    await expect(none).toContainText('—');
    await expect(none).toContainText('first scan');
    await expect(none).not.toContainText('0');
    await expect(page.getByTestId('historic-zero')).toHaveText('0');

    const notAssessed = page.locator('[data-honesty="not-assessed"]');
    await expect(notAssessed).toContainText('Not assessed');
    await expect(notAssessed.locator('[data-status="neutral"]')).toHaveCount(1);
    await expect(notAssessed.locator('svg')).toHaveCount(0);

    await expect(page.getByTestId('absent-vertical')).toContainText('no casino');

    const live = page.getByTestId('provisional-live');
    await expect(live).toContainText('Same, changed');
    await expect(live).toContainText('Provisional');
    await until(
      () => live.getByRole('button', { name: 'Confirm' }).click({ timeout: 1_000 }),
      () => expect(live).toContainText('Confirmed', { timeout: 1_000 }),
    );
    await expect(live).not.toContainText('Provisional');

    const soon = page.getByTestId('soon-jira').locator('[data-honesty="soon"]');
    await expect(soon).toHaveCSS('opacity', '0.4');
    await expect(soon).toHaveAttribute('aria-disabled', 'true');
    await expect(soon).toContainText('soon');
    // The wrapped option is really disabled: it cannot take focus (inert), so it cannot be used.
    const jira = soon.locator('button');
    await jira.focus();
    await expect(jira).not.toBeFocused();
  });

  test('below 1280px the desktop message replaces the app; from 1280px the app shows', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1279, height: 800 });
    await page.goto('/primitives');
    await expect(page.getByText(DESKTOP_ONLY)).toBeVisible();
    // Not just hidden: below 1280 the app is not mounted, so nothing in it runs (no ⌘K, no effects).
    await expect(page.locator('nav[aria-label="Main"]')).toHaveCount(0);
    await page.keyboard.press('Meta+k');
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByText(DESKTOP_ONLY)).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test('page load shows skeletons, never a spinner', async ({ page }) => {
    await page.goto('/primitives?delay=2500', { waitUntil: 'commit' });
    await expect(page.getByTestId('primitives-loading')).toBeVisible();
    await expect(page.locator('[data-skeleton]').first()).toBeVisible();
    expect(await page.locator('[data-spinner]').count()).toBe(0);

    await expect(page.getByTestId('historic-value')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('primitives-loading')).toHaveCount(0);
    // After load, the only spinner is the one inside the submitting button.
    await expect(page.locator('[data-spinner]')).toHaveCount(1);
    await expect(page.locator('button[aria-busy="true"] [data-spinner]')).toHaveCount(1);
  });

  for (const keys of ['Meta+k', 'Control+k']) {
    test(`${keys} opens the command palette and Escape closes it`, async ({ page }) => {
      await page.goto('/primitives');
      const palette = page.getByRole('dialog', { name: 'Command palette' });
      await until(
        () => page.keyboard.press(keys),
        () => expect(palette).toBeVisible({ timeout: 1_000 }),
      );
      await expect(palette.getByRole('option', { name: 'Compliance' })).toBeVisible();
      await expect(palette).toHaveAccessibleDescription('Go to a section');
      await page.keyboard.press('Escape');
      await expect(palette).toBeHidden();
    });
  }

  test('the remove dialog names what is destroyed; Cancel has the focus, so Enter and Escape cancel', async ({
    page,
  }) => {
    await page.goto('/primitives');
    const open = page.getByRole('button', { name: 'Remove casumo.com' });
    const dialog = page.getByRole('dialog', { name: 'Remove casumo.com?' });
    const result = page.getByTestId('remove-result');

    await until(
      () => open.click({ timeout: 1_000 }),
      () => expect(dialog).toBeVisible({ timeout: 1_000 }),
    );
    for (const s of [
      'Promotions tracked',
      '11',
      'Changes recorded',
      '23',
      'History since',
      '14 Jun',
    ]) {
      await expect(dialog).toContainText(s);
    }
    await expect(dialog).toContainText("It can't be undone.");
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(result).toHaveText('');

    await open.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(result).toHaveText('');
  });

  test('the banner sits under the top bar; a dismissal lasts the session with no flash on reload', async ({
    page,
  }) => {
    const notice = page.getByRole('region', { name: 'Notice' });
    await page.goto('/primitives');
    await expect(notice).toContainText('You added Casino.');
    const header = await page.locator('header').first().boundingBox();
    const box = await notice.boundingBox();
    // Light theme (2026-11-30): the banner is a card with an 8px top margin, directly beneath the
    // top bar and above the page content.
    expect(box?.y).toBe((header?.y ?? 0) + (header?.height ?? 0) + 8);
    const main = await page.locator('main').boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(main?.y ?? 0);

    await until(
      () =>
        notice.getByRole('button', { name: 'Dismiss for this session' }).click({ timeout: 1_000 }),
      () => expect(notice).toHaveCount(0, { timeout: 1_000 }),
    );
    // The server already knows: the reloaded HTML does not contain the banner at all.
    const reloaded = await page.reload();
    expect(await reloaded?.text()).not.toContain('You added Casino.');
    await expect(notice).toHaveCount(0);
  });

  test('top bar is 64px; the sidebar is 260px and collapses to 80px', async ({ page }) => {
    await page.goto('/primitives');
    expect((await page.locator('header').first().boundingBox())?.height).toBe(64);

    const nav = page.getByRole('navigation', { name: 'Main' });
    const width = async (): Promise<number | undefined> => (await nav.boundingBox())?.width;
    expect(await width()).toBe(260);

    await until(
      () => page.getByRole('button', { name: 'Collapse sidebar' }).click({ timeout: 1_000 }),
      () =>
        expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible({
          timeout: 1_000,
        }),
    );
    await expect.poll(width).toBe(80);
    await expect(nav.getByRole('link', { name: 'Compare' })).toBeVisible();
    // Compliance is a normal link (S10b), named even when the sidebar is collapsed.
    await expect(nav.getByRole('link', { name: 'Compliance' })).toHaveAttribute(
      'href',
      '/compliance',
    );

    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect.poll(width).toBe(260);
  });

  test('tab order runs top bar, then banner, then sidebar, then content', async ({ page }) => {
    await page.goto('/primitives');
    const seen: string[] = [];
    for (let i = 0; i < 20 && seen.at(-1) !== 'main'; i += 1) {
      await page.keyboard.press('Tab');
      seen.push(await region(page));
    }
    const order = ['top', 'banner', 'nav', 'main'];
    const ranks = seen.map((r) => order.indexOf(r));
    expect(ranks).not.toContain(-1);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(seen).toContain('top');
    expect(seen).toContain('banner');
    expect(seen).toContain('nav');
    expect(seen.at(-1)).toBe('main');
  });

  test('Inter covers latin-ext, cyrillic and greek text with the matching files', async ({
    page,
  }) => {
    await page.goto('/primitives');
    await expect(page.getByTestId('typography')).toContainText('Łódź');
    // The browser asks for a unicode-range face only once layout meets one of its letters. Until
    // then the face is `unloaded` and `document.fonts.ready` resolves at once, so a single read
    // races the first layout. Poll until the three faces have loaded.
    await expect
      .poll(async () => {
        const ranges = await page.evaluate(async () => {
          await document.fonts.ready;
          return [...document.fonts]
            .filter((f) => f.status === 'loaded')
            .map((f) => f.unicodeRange.toUpperCase());
        });
        return ['U+100-2BA', 'U+400-45F', 'U+370-377'].filter(
          (start) => !ranges.some((r) => r.includes(start)),
        );
      })
      .toEqual([]);
  });
});

test.describe('S10a design system off macOS', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  });

  test('the search pill shows Ctrl K', async ({ page }) => {
    await page.goto('/primitives');
    await expect(page.locator('header').first().locator('kbd')).toHaveText('Ctrl K');
  });
});
