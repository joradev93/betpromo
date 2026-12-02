/// <reference lib="dom" />
import { type Locator, type Page, expect, test } from '@playwright/test';
import { SEED, acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';

/**
 * Backlog items 10 and 11 (docs/superpowers/specs/2026-12-01-backlog-12-design.md, part C), with
 * S10h: a check mark on /compare opens its line page on that party's tab (the drawer is gone
 * there), and every promotion links the page the scan read it from ("Open on <site>"), never a
 * guessed URL. The competitor page keeps its drawer.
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

/** A check's link: its name says who offers which line, and what it opens. */
const check = (page: Page, name: string): Locator =>
  casinoTable(page).getByRole('link', { name, exact: true });

/** Follows a link on /compare (retrying until hydrated) and waits for the line page. */
async function follow(page: Page, link: Locator): Promise<void> {
  await until(
    () => link.click(),
    () => expect(page.getByRole('tablist', { name: 'Promotions on this line' })).toBeVisible(),
  );
}

/** The open tab panel of the line page. */
const panel = (page: Page): Locator => page.locator('[role="tabpanel"]:not([hidden])');

async function expectSourceLink(scope: Locator, site: string, href: string): Promise<void> {
  const link = scope.getByRole('link', { name: `Open on ${site}` });
  await expect(link).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
}

/** Opens a check on the competitor page and waits for the drawer (that page keeps its drawer). */
async function openRow(page: Page, button: Locator): Promise<Locator> {
  const drawer = page.getByRole('dialog');
  await until(
    () => button.click(),
    () => expect(drawer).toBeVisible(),
  );
  return drawer;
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

test("a check opens its line page on that competitor's tab, with the detail and its own page", async ({
  page,
}) => {
  await page.goto('/compare');
  const link = check(page, `${SPIN.domain} offers Deposit offer · bonus — show promotion`);
  await expect(
    line(page, 'Deposit offer · bonus')
      .locator(`td[data-party="${SPIN.id}"]`)
      .locator('a[data-cell="covered"]'),
  ).toHaveAccessibleName(`${SPIN.domain} offers Deposit offer · bonus — show promotion`);
  await follow(page, link);
  await expect(page).toHaveURL(/\/compare\/casino\/deposit_offer\/bonus\?tab=c-spin$/);
  await expect(page.getByRole('tab', { name: /spinfield\.example/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const card = panel(page).locator('[data-line-promotion]');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(
    'Welcome Bonus up to 600% and 500 FS',
  );
  await expect(card.getByText('Why it is on this line')).toBeVisible();
  await expect(card.getByText('Source text')).toBeVisible();
  await expectSourceLink(card, SPIN.domain, 'https://spinfield.example/promo/welcome');
});

test('a check with several promotions shows them all on the tab, each in full', async ({
  page,
}) => {
  await page.goto('/compare');
  await follow(
    page,
    check(page, `${SPIN.domain} offers Ranked competition · cash — show 2 promotions`),
  );
  const cards = panel(page).locator('[data-line-promotion]');
  await expect(cards).toHaveCount(2);
  const big = cards.filter({ has: page.getByRole('heading', { name: 'BIG LEAGUE' }) });
  await expectSourceLink(big, SPIN.domain, 'https://spinfield.example/promo/big-league');
});

test('the names under a check open the same tab', async ({ page }) => {
  await page.goto('/compare');
  const cell = line(page, 'Ranked competition · cash').locator(`td[data-party="${SPIN.id}"]`);
  await expect(cell.locator('[data-promotion-name]')).toHaveCount(2);
  await follow(page, cell.getByRole('link', { name: 'BIG LEAGUE', exact: true }));
  await expect(page).toHaveURL(/\?tab=c-spin$/);
  await expect(panel(page).getByRole('heading', { name: 'BIG LEAGUE' })).toBeVisible();
});

test('your check opens your tab, with no link when no web address is stored', async ({ page }) => {
  await page.goto('/compare');
  await follow(page, check(page, 'You offer Deposit offer · bonus — show promotion'));
  await expect(page).toHaveURL(/\?tab=you$/);
  const card = panel(page).locator('[data-line-promotion]');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(
    'GRAB A BONUS AND START SPINNING',
  );
  await expect(card.getByText('Source text')).toBeVisible();
  // Never a guessed URL (anti-goal "An invented link").
  await expect(card.getByRole('link', { name: /^Open on/ })).toHaveCount(0);
  // The chat stays beside every tab.
  await page.getByRole('tab', { name: /spinfield\.example/ }).click();
  await expect(page.getByTestId('chat')).toBeVisible();
});

test('only checks lead to the line page: crosses, "no casino" and other text stay plain', async ({
  page,
}) => {
  await page.goto('/compare');
  const table = casinoTable(page);
  await expect(table.locator('tbody tr').first()).toBeVisible();
  const covered = await table.locator('[data-cell="covered"]').count();
  expect(covered).toBeGreaterThan(0);
  // Every check is a link; the only other links in a party's cell are the names of the
  // promotions under a check, and "+N more" (the draft column has its own).
  await expect(table.locator('tbody td[data-party] a[data-cell="covered"]')).toHaveCount(covered);
  await expect(
    table.locator(
      'tbody td[data-party] a:not([data-cell="covered"]):not([data-promotion-name]):not([data-promotion-more])',
    ),
  ).toHaveCount(0);
  // Each check has at least one name under it.
  for (const cell of await table.locator('tbody td[data-party]:has([data-cell="covered"])').all()) {
    await expect(cell.locator('[data-promotion-name]').first()).toBeVisible();
  }
  await expect(table.locator('[data-cell="not_covered"]').first()).toBeVisible();
  await expect(table.locator(`td[data-party="${SEED.competitors.noCasino.id}"] a`)).toHaveCount(0);
});

test('the competitor page drawer links the page the promotion was read from', async ({ page }) => {
  await page.goto(`/competitors/${SEED.competitors.leo.domain}`);
  const row = page.locator('[data-record]').filter({ hasText: 'DROPS & WINS' });
  const drawer = await openRow(page, row.getByRole('button', { name: 'DROPS & WINS' }));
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
  const row = page.locator('[data-record]').filter({ hasText: 'WEEKLY SLOT CHALLENGE' });
  const drawer = await openRow(page, row.getByRole('button', { name: 'WEEKLY SLOT CHALLENGE' }));
  await expectSourceLink(
    drawer,
    SEED.competitors.leo.domain,
    'https://leovegas.com/promotions/weekly-slot-challenge',
  );
});
