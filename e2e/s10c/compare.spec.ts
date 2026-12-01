/// <reference lib="dom" />
import { type Locator, type Page, expect, test } from '@playwright/test';
import { SEED, acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';

/**
 * Backlog items 10 and 11 (docs/superpowers/specs/2026-12-01-backlog-12-design.md, part C): a
 * check mark on /compare opens the promotions behind it in the shared side drawer, and every
 * promotion drawer links the page the scan read it from ("Open on <site>"), never a guessed URL.
 *
 * The state is the S10b `default` seed in the shared e2e database, so this file takes the same
 * advisory lock as the S10b, settings and generate suites. In it, spinfield.example states one
 * promotion on the "Deposit offer · bonus" line and two on "Ranked competition · cash"; the
 * operator's own welcome offer is on "Deposit offer · bonus" and has no stored web address.
 */
test.describe.configure({ mode: 'serial' });

/** The seed's spinfield.example (e2e/s10b/seed.ts, `SPIN`): every promotion read from its own page. */
const SPIN = { id: 'c-spin', domain: 'spinfield.example' } as const;

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 15_000 });
}

const casinoTable = (page: Page): Locator =>
  page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Casino lines', exact: true }) });

/** The row of one line; a gap line's header also reads "gap", so match its start. */
function line(page: Page, label: string): Locator {
  return casinoTable(page)
    .locator('tbody tr')
    .filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${label}`) }) });
}

/** A check's button: its name says who offers which line, and what it opens. */
const check = (page: Page, name: string): Locator =>
  casinoTable(page).getByRole('button', { name, exact: true });

/** Opens a check and waits for the drawer. */
async function openCheck(page: Page, button: Locator): Promise<Locator> {
  const drawer = page.getByRole('dialog');
  await until(
    () => button.click(),
    () => expect(drawer).toBeVisible(),
  );
  return drawer;
}

async function expectSourceLink(drawer: Locator, site: string, href: string): Promise<void> {
  const link = drawer.getByRole('link', { name: `Open on ${site}` });
  await expect(link).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
}

test.beforeAll(async () => {
  // Waits while another suite holds the seeded database.
  test.setTimeout(600_000);
  await acquireSeedLock();
  await seedState('default');
});

test.afterAll(async () => {
  await releaseSeedLock();
});

test('a check with one promotion opens its detail and its own page', async ({ page }) => {
  await page.goto('/compare');
  const button = check(page, `${SPIN.domain} offers Deposit offer · bonus — show promotion`);
  // The check sits in that competitor's cell of that line.
  await expect(
    line(page, 'Deposit offer · bonus')
      .locator(`td[data-party="${SPIN.id}"]`)
      .locator('button[data-cell="covered"]'),
  ).toHaveAccessibleName(`${SPIN.domain} offers Deposit offer · bonus — show promotion`);
  const drawer = await openCheck(page, button);
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText(
    'Welcome Bonus up to 600% and 500 FS',
  );
  await expect(drawer.getByText('Source text')).toBeVisible();
  await expectSourceLink(drawer, SPIN.domain, 'https://spinfield.example/promo/welcome');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  // Focus goes back to the check that opened the drawer.
  await expect(button).toBeFocused();
});

test('a check with several promotions lists them by name; a name opens its detail', async ({
  page,
}) => {
  await page.goto('/compare');
  const drawer = await openCheck(
    page,
    check(page, `${SPIN.domain} offers Ranked competition · cash — show 2 promotions`),
  );
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('2 promotions');
  await expect(drawer).toContainText('Ranked competition · cash · spinfield.example');
  const choices = drawer.locator('[data-promotion-choice]');
  await expect(choices).toHaveCount(2);
  // The list holds names only: no detail and no link before a name is chosen.
  await expect(drawer.getByText('Source text')).toHaveCount(0);

  await drawer.getByRole('button', { name: /BIG LEAGUE/ }).click();
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('BIG LEAGUE');
  await expectSourceLink(drawer, SPIN.domain, 'https://spinfield.example/promo/big-league');

  await drawer.getByRole('button', { name: 'All 2 promotions' }).click();
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('2 promotions');
  await expect(choices).toHaveCount(2);
});

test('the names under a check open that one promotion straight away', async ({ page }) => {
  await page.goto('/compare');
  const cell = line(page, 'Ranked competition · cash').locator(`td[data-party="${SPIN.id}"]`);
  const names = cell.locator('[data-promotion-name]');
  await expect(names).toHaveCount(2);
  await expect(cell.getByRole('button', { name: 'BIG LEAGUE', exact: true })).toBeVisible();
  const drawer = await openCheck(
    page,
    cell.getByRole('button', { name: 'BIG LEAGUE', exact: true }),
  );
  // No list first: the detail of that promotion, with no way back to a list.
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('BIG LEAGUE');
  await expect(drawer.locator('[data-promotion-back]')).toHaveCount(0);
  await expectSourceLink(drawer, SPIN.domain, 'https://spinfield.example/promo/big-league');
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(cell.getByRole('button', { name: 'BIG LEAGUE', exact: true })).toBeFocused();
});

test('your check opens your own promotion, with no link when no web address is stored', async ({
  page,
}) => {
  await page.goto('/compare');
  const drawer = await openCheck(
    page,
    check(page, 'You offer Deposit offer · bonus — show promotion'),
  );
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText(
    'GRAB A BONUS AND START SPINNING',
  );
  await expect(drawer.getByText('Source text')).toBeVisible();
  // Never a guessed URL (anti-goal "An invented link").
  await expect(drawer.getByRole('link', { name: /^Open on/ })).toHaveCount(0);
  // Your own promotions carry no scan status.
  await expect(drawer.getByText('Active', { exact: true })).toHaveCount(0);
});

test('only checks open: crosses, "no casino" and other text stay plain', async ({ page }) => {
  await page.goto('/compare');
  const table = casinoTable(page);
  await expect(table.locator('tbody tr').first()).toBeVisible();
  const covered = await table.locator('[data-cell="covered"]').count();
  expect(covered).toBeGreaterThan(0);
  // Every check is a button; the only other buttons in a party's cell are the names of the
  // promotions under a check, and "+N more" (the draft column has its own).
  await expect(table.locator('tbody td[data-party] button[data-cell="covered"]')).toHaveCount(
    covered,
  );
  await expect(
    table.locator(
      'tbody td[data-party] button:not([data-cell="covered"]):not([data-promotion-name]):not([data-promotion-more])',
    ),
  ).toHaveCount(0);
  // Each check has at least one name under it.
  for (const cell of await table.locator('tbody td[data-party]:has([data-cell="covered"])').all()) {
    await expect(cell.locator('[data-promotion-name]').first()).toBeVisible();
  }
  await expect(table.locator('[data-cell="not_covered"]').first()).toBeVisible();
  await expect(
    table.locator(`td[data-party="${SEED.competitors.noCasino.id}"] button`),
  ).toHaveCount(0);
});

test('the competitor page drawer links the page the promotion was read from', async ({ page }) => {
  await page.goto(`/competitors/${SEED.competitors.leo.domain}`);
  const drawer = page.getByRole('dialog');
  const row = page.locator('[data-record]').filter({ hasText: 'DROPS & WINS' });
  await until(
    () => row.getByRole('button', { name: 'DROPS & WINS' }).click(),
    () => expect(drawer).toBeVisible(),
  );
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText('DROPS & WINS');
  await expect(drawer.getByText('Active', { exact: true })).toBeVisible();
  await expectSourceLink(
    drawer,
    SEED.competitors.leo.domain,
    'https://leovegas.com/promotions/drops-and-wins',
  );
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'DROPS & WINS' })).toBeFocused();
});

test('a promotion that was renamed and moved links its current page, not its old one', async ({
  page,
}) => {
  // The seed's leovegas.com rush offer moved to a new page under a new name in the second scan.
  await page.goto(`/competitors/${SEED.competitors.leo.domain}`);
  const drawer = page.getByRole('dialog');
  const row = page.locator('[data-record]').filter({ hasText: 'WEEKLY SLOT CHALLENGE' });
  await until(
    () => row.getByRole('button', { name: 'WEEKLY SLOT CHALLENGE' }).click(),
    () => expect(drawer).toBeVisible(),
  );
  await expectSourceLink(
    drawer,
    SEED.competitors.leo.domain,
    'https://leovegas.com/promotions/weekly-slot-challenge',
  );
});
