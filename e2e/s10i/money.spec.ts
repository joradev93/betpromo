import { expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';

/**
 * S10i — the money layer (docs/phases/S10i-money-layer.md; spec
 * docs/superpowers/specs/2026-12-03-money-layer-design.md). Every promotion card has one money line;
 * the calculator beside "Compare all" prices every promotion on the line under the same assumptions
 * (owner request after user test 6, 2026-12-03). "Compare all" is about terms only.
 *
 * The state is the S10b `default` seed: the operator's own welcome offer (100% up to 200, minimum
 * deposit 20, 35x on deposit and bonus) sits on "Deposit offer · bonus". Same advisory lock as the
 * S10b, S10c and S10h suites.
 */
test.describe.configure({ mode: 'serial' });

const LINE = '/compare/casino/deposit_offer/bonus';
const LIMITS = 'Simple model: ignores busting, volatility and max-bet rules.';

test.beforeAll(async () => {
  test.setTimeout(600_000);
  await acquireSeedLock();
  await seedState('default');
});

test.afterAll(async () => {
  await releaseSeedLock();
});

test('the card has one money line that opens the calculator', async ({ page }) => {
  await page.goto(`${LINE}?tab=you`);
  const summary = page.getByTestId('money-summary').first();
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary).toContainText('Money (estimate)');
  await expect(async () => {
    await summary.getByTestId('open-calculator').click();
    await expect(page.getByTestId('calculator')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
});

test('the calculator prices the line under one set of assumptions', async ({ page }) => {
  await page.goto(`${LINE}?tab=you`);
  await expect(async () => {
    await page.getByTestId('calculator-open').click();
    await expect(page.getByTestId('calculator-table')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  const table = page.getByTestId('calculator-table');
  await expect(table.locator('[data-row="money.assumptions"]')).toContainText('At RTP');
  await expect(page.getByTestId('calculator').getByText(LIMITS)).toBeVisible();

  await page.getByTestId('calculator-players').fill('1000');
  await expect(table.locator('[data-row="money.players"]')).toContainText('For 1,000 players');
});

test('"Compare all" is about terms: no money rows', async ({ page }) => {
  await page.goto(`${LINE}?tab=you`);
  await expect(async () => {
    await page.getByTestId('compare-all').click();
    await expect(page.getByTestId('compare-table')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId('compare-table').locator('[data-row^="money."]')).toHaveCount(0);
});
