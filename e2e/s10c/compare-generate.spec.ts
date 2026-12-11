/// <reference lib="dom" />
import { type Locator, type Page, expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';
import { addOwnRule, generateBatch, query } from './generate-seed.ts';

/**
 * Backlog items 8 and 9 (docs/superpowers/specs/2026-12-01-backlog-12-design.md, part D): a gap row
 * on /compare offers Generate, which makes one draft for that line and opens it on its line page
 * (S10h: values with their reasons, its compliance), and a "Your draft" column shows each line's
 * newest draft from any source, as a link to the line's draft tab, or an em-dash.
 *
 * The state is the S10b `default` seed in the shared e2e database, so this file takes the same
 * advisory lock as the S10b, settings, generate and compare suites. The seed empties the
 * generation tables and `own_rules`; its casino table has at least one real gap.
 */
test.describe.configure({ mode: 'serial' });

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 20_000 });
}

/** Field keys and other stored names must never reach the operator. */
const FIELD_KEY = /\b[a-z]+_[a-z_]+\b/;

const casinoTable = (page: Page): Locator =>
  page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Casino lines', exact: true }) });

const bodyRows = (page: Page): Locator => casinoTable(page).locator('tbody tr');
const gapRows = (page: Page): Locator =>
  bodyRows(page).filter({ has: page.getByText('gap', { exact: true }) });

/** The comparison line a row names: its row header without the "gap" mark. */
async function lineOf(row: Locator): Promise<string> {
  const header = (await row.getByRole('rowheader').innerText()).trim();
  return header.replace(/\s*gap$/, '').trim();
}

const draftCell = (row: Locator): Locator => row.locator('td[data-column="draft"]');

/**
 * The gap line the Generate tests use: its competitors state values (minimum stake, prize pool,
 * places paid). Some gap lines in the seed state none, and a draft never invents one.
 */
const VALUED_LINE = 'Ranked competition · cash';
const valuedRow = (page: Page): Locator => gapRows(page).filter({ hasText: VALUED_LINE }).first();

/** Opens /compare and waits for the casino table: counts and text reads do not wait. */
async function openCompare(page: Page): Promise<void> {
  await page.goto('/compare');
  await expect(bodyRows(page).first()).toBeVisible({ timeout: 30_000 });
}

async function draftCount(): Promise<number> {
  const [row] = await query<{ n: number }>('SELECT count(*)::int AS n FROM generated_promotions');
  return row?.n ?? 0;
}

/**
 * Presses Generate on a row once and waits for the new draft on its line page (S10h: it opens there,
 * on the draft tab). A click is sent again only when the first one never started anything (sent
 * before React hydrated): the button never became busy and no draft was stored. A slow action is
 * waited for, never clicked twice.
 */
async function generateOn(page: Page, row: Locator, line: string): Promise<void> {
  const before = await draftCount();
  const button = row.getByRole('button', { name: `Generate a draft for ${line}`, exact: true });
  const busy = async (): Promise<boolean> =>
    (await button.getAttribute('aria-busy', { timeout: 500 }).catch(() => null)) === 'true';
  const started = async (): Promise<boolean> =>
    (await draftCount()) > before || (await busy()) || /\?tab=draft$/.test(page.url());
  await expect(async () => {
    if (await started()) return;
    await button.click();
    await expect.poll(started, { timeout: 3_000 }).toBe(true);
  }).toPass({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/compare\/casino\/[a-z_]+\/[a-z_]+\?tab=draft$/, {
    timeout: 30_000,
  });
  await expect(page.getByTestId('promotion-card')).toBeVisible({ timeout: 30_000 });
  expect(await draftCount()).toBe(before + 1);
}

/** The newest stored draft, with the line its origin names. */
async function newestDraft(): Promise<{
  id: string;
  name: string;
  origin: Record<string, unknown>;
}> {
  const [row] = await query<{ id: string; name: string; origin: Record<string, unknown> }>(
    `SELECT id::text AS id, promotion ->> 'name' AS name, origin FROM generated_promotions
      ORDER BY created_at DESC, id DESC LIMIT 1`,
  );
  if (row === undefined) throw new Error('no draft stored');
  return row;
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

test('"Your draft" follows every competitor; with no draft every line shows an em-dash', async ({
  page,
}) => {
  await openCompare(page);
  const headers = (await casinoTable(page).locator('thead th').allInnerTexts()).map((h) =>
    h.trim(),
  );
  expect(headers.slice(0, 3)).toEqual(['Line', 'Vertical', 'You']);
  // After every competitor; only the status column (screen-reader header) follows it.
  expect(headers.slice(-2)).toEqual(['Your draft', 'Status']);
  const rows = await bodyRows(page).count();
  expect(rows).toBeGreaterThan(0);
  await expect(casinoTable(page).locator('[data-draft="none"]')).toHaveCount(rows);
  for (const cell of await casinoTable(page).locator('[data-draft="none"]').all()) {
    await expect(cell).toContainText('—');
    await expect(cell).not.toContainText('0');
  }
});

test('Generate is offered on gap rows only', async ({ page }) => {
  await openCompare(page);
  const gaps = await gapRows(page).count();
  expect(gaps).toBeGreaterThan(0);
  await expect(
    casinoTable(page).getByRole('button', { name: /^Generate a draft for / }),
  ).toHaveCount(gaps);
  for (const row of await gapRows(page).all()) {
    const line = await lineOf(row);
    await expect(
      draftCell(row).getByRole('button', { name: `Generate a draft for ${line}`, exact: true }),
    ).toBeVisible();
  }
});

test('Generate makes a draft for the line and opens it on its line page: values, reasons, compliance', async ({
  page,
}) => {
  // The terms-link rule: a draft has no page yet, so it is not assessed, never passed.
  const { id: termsRule } = await addOwnRule({
    template: 'TERMS_REACHABLE',
    value: {},
    applies_to: 'every promotion',
    text: 'Every promotion must have a terms link.',
  });
  await openCompare(page);
  const row = valuedRow(page);
  const line = await lineOf(row);
  expect(line).toBe(VALUED_LINE);
  await generateOn(page, row, line);

  const draft = await newestDraft();
  // Linked to its line by the stored origin: the casino table's line, and its page.
  expect(draft.origin['vertical']).toBe('casino');
  await expect(page).toHaveURL(
    new RegExp(
      `/compare/casino/${String(draft.origin['row'])}/${String(draft.origin['form'])}\\?tab=draft$`,
    ),
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(line);

  const card = page.getByTestId('promotion-card');
  // Stated values each say where they came from; a key term the draft does not set says "Not set"
  // and has no source (third user test, 2026-12-02).
  const values = card.locator('[data-field]:not([data-field^="logic."]):not([data-missing])');
  expect(await values.count()).toBeGreaterThan(0);
  for (const value of await values.all()) {
    await expect(value.locator('[data-reason]')).not.toBeEmpty();
  }
  for (const missing of await card.locator('[data-missing]').all()) {
    await expect(missing.locator('[data-value]')).toHaveText('Not set');
    await expect(missing.locator('[data-reason]')).toHaveCount(0);
  }

  const compliance = page.getByTestId('compliance-panel');
  await expect(compliance).toBeVisible();
  const terms = compliance.locator(`[data-rule-id="${termsRule}"]`).first();
  await expect(terms).toHaveAttribute('data-outcome', 'not_assessed');
  await expect(terms.locator('[data-honesty="not-assessed"]')).toContainText(
    'appears after publishing',
  );
  expect(await terms.locator('[data-status="success"]').count()).toBe(0);
  expect(await card.innerText()).not.toMatch(FIELD_KEY);

  // Back on /compare the line shows its draft, a link to the draft tab, and no longer offers
  // Generate: nothing is drafted twice.
  await openCompare(page);
  const again = valuedRow(page);
  const draftLink = draftCell(again).getByRole('link', {
    name: `${draft.name} — your draft for ${line}`,
  });
  await expect(draftLink).toHaveAttribute(
    'href',
    `/compare/casino/${String(draft.origin['row'])}/${String(draft.origin['form'])}?tab=draft`,
  );
  await expect(again.getByRole('button', { name: /^Generate a draft for / })).toHaveCount(0);
});

test('the draft stays after a reload, and its line offers no Generate: nothing is drafted twice', async ({
  page,
}) => {
  await openCompare(page);
  const row = valuedRow(page);
  const draft = await newestDraft();
  await expect(draftCell(row).locator(`[data-draft="${draft.id}"]`)).toBeVisible();
  await expect(row.getByRole('button', { name: /^Generate a draft for / })).toHaveCount(0);
  // Other gap lines without a draft still offer it.
  await expect(
    casinoTable(page)
      .getByRole('button', { name: /^Generate a draft for / })
      .first(),
  ).toBeVisible();
  const before = await draftCount();

  await page.reload();
  await expect(draftCell(valuedRow(page)).locator(`[data-draft="${draft.id}"]`)).toBeVisible();
  await expect(valuedRow(page).getByRole('button', { name: /^Generate a draft for / })).toHaveCount(
    0,
  );
  expect(await draftCount()).toBe(before);
});

test('a draft stored by a batch shows on its line too: the newest from any source', async ({
  page,
}) => {
  const { promotionId } = await generateBatch();
  await openCompare(page);
  const cell = casinoTable(page).locator(`[data-draft="${promotionId}"]`);
  await expect(cell).toHaveCount(1);
  await expect(cell).toHaveAttribute('href', /\/compare\/casino\/[a-z_]+\/[a-z_]+\?tab=draft$/);
});

test("a rule change shows in the draft's compliance: stale results are checked again on load", async ({
  page,
}) => {
  const draft = await newestDraft();
  // Saved without the re-check a save on /settings runs: the stored results are now stale.
  const { id } = await addOwnRule(
    {
      template: 'MAX_WAGERING',
      value: { max: 1 },
      applies_to: 'any component with a wagering requirement',
      text: 'We never exceed 1x wagering.',
    },
    { recheck: false },
  );
  await openCompare(page);
  await until(
    () => casinoTable(page).locator(`[data-draft="${draft.id}"]`).click(),
    () => expect(page.getByTestId('promotion-card')).toBeVisible(),
  );
  const compliance = page.getByTestId('compliance-panel');
  // Checked against the new rule, never shown as "not checked yet" or as the old result.
  await expect(compliance).not.toHaveAttribute('data-state', 'not_checked');
  await expect(compliance.locator(`[data-rule-id="${id}"]`).first()).toBeVisible();
});
