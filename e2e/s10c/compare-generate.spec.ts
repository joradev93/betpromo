/// <reference lib="dom" />
import { type Locator, type Page, expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';
import { addOwnRule, generateBatch, query } from './generate-seed.ts';

/**
 * Backlog items 8 and 9 (docs/superpowers/specs/2026-12-01-backlog-12-design.md, part D): a gap row
 * on /compare offers Generate, which makes one draft for that line and opens it in a drawer (its
 * values with their reasons, its compliance, a link to the generator), and a "Your draft" column
 * shows each line's newest draft from any source, or an em-dash.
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
 * Presses Generate on a row once and waits for the draft drawer with the new draft. A click is
 * sent again only when the first one never started anything (sent before React hydrated): the
 * button never became busy, no draft was stored and no drawer opened. A slow action is waited
 * for, never clicked twice.
 */
async function generateOn(page: Page, row: Locator, line: string): Promise<Locator> {
  const before = await draftCount();
  const button = row.getByRole('button', { name: `Generate a draft for ${line}`, exact: true });
  const drawer = page.getByTestId('draft-drawer');
  // Generate is gone once the line has a draft, so its state is read without waiting for it.
  const busy = async (): Promise<boolean> =>
    (await button.getAttribute('aria-busy', { timeout: 500 }).catch(() => null)) === 'true';
  const started = async (): Promise<boolean> =>
    (await drawer.isVisible()) || (await draftCount()) > before || (await busy());
  await expect(async () => {
    if (await started()) return;
    await button.click();
    await expect.poll(started, { timeout: 3_000 }).toBe(true);
  }).toPass({ timeout: 20_000 });
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  expect(await draftCount()).toBe(before + 1);
  return drawer;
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

test('"Your draft" is the last column; with no draft every line shows an em-dash', async ({
  page,
}) => {
  await openCompare(page);
  const headers = (await casinoTable(page).locator('thead th').allInnerTexts()).map((h) =>
    h.trim(),
  );
  expect(headers.slice(0, 3)).toEqual(['Line', 'Vertical', 'You']);
  expect(headers.at(-1)).toBe('Your draft');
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

test('Generate makes a draft for the line and opens it: values, reasons, compliance, generator link', async ({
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
  const drawer = await generateOn(page, row, line);

  const draft = await newestDraft();
  // Linked to its line by the stored origin: the casino table's line.
  expect(draft.origin['vertical']).toBe('casino');
  await expect(drawer.getByRole('heading', { level: 2 })).toHaveText(draft.name);
  await expect(drawer).toContainText(`Your draft for ${line}`);

  const values = drawer.locator(
    '[data-testid="draft-values"] [data-field]:not([data-field^="logic."])',
  );
  expect(await values.count()).toBeGreaterThan(0);
  for (const value of await values.all()) {
    await expect(value.locator('[data-reason]')).not.toBeEmpty();
  }

  const compliance = drawer.getByTestId('draft-compliance');
  await expect(compliance).toBeVisible();
  const terms = compliance.locator(`[data-rule-id="${termsRule}"]`);
  await expect(terms).toHaveAttribute('data-outcome', 'not_assessed');
  await expect(terms.locator('[data-honesty="not-assessed"]')).toContainText(
    'appears after publishing',
  );
  expect(await terms.locator('[data-status="success"]').count()).toBe(0);
  expect(await drawer.innerText()).not.toMatch(FIELD_KEY);

  const link = drawer.getByRole('link', { name: 'Open in generator' });
  await expect(link).toHaveAttribute('href', `/generate/${draft.id}`);

  // Closed, the line shows its draft and no longer offers Generate (nothing is drafted twice), and
  // focus goes to the new draft's button.
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  const draftButton = draftCell(row).getByRole('button', {
    name: `${draft.name} — your draft for ${line}`,
  });
  await expect(draftButton).toBeVisible();
  await expect(draftButton).toBeFocused();
  await expect(row.getByRole('button', { name: /^Generate a draft for / })).toHaveCount(0);

  // The draft opens from its cell as well; from there, the generator.
  await until(
    async () => {
      await draftCell(row).locator(`[data-draft="${draft.id}"]`).click();
      await page
        .getByTestId('draft-drawer')
        .getByRole('link', { name: 'Open in generator' })
        .click();
    },
    () => expect(page).toHaveURL(new RegExp(`/generate/${draft.id}$`)),
  );
  await expect(page.getByRole('heading', { level: 1, name: draft.name })).toBeVisible();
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

test('a draft from /generate shows on its line too: the newest from any source', async ({
  page,
}) => {
  const { promotionId } = await generateBatch();
  await openCompare(page);
  const cell = casinoTable(page).locator(`[data-draft="${promotionId}"]`);
  await expect(cell).toHaveCount(1);
  const drawer = page.getByTestId('draft-drawer');
  await until(
    () => cell.click(),
    () => expect(drawer).toBeVisible(),
  );
  await expect(drawer.getByRole('link', { name: 'Open in generator' })).toHaveAttribute(
    'href',
    `/generate/${promotionId}`,
  );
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
  const drawer = page.getByTestId('draft-drawer');
  await until(
    () => casinoTable(page).locator(`[data-draft="${draft.id}"]`).click(),
    () => expect(drawer).toBeVisible(),
  );
  const compliance = drawer.getByTestId('draft-compliance');
  // Checked against the new rule, never shown as "not checked yet" or as the old result.
  await expect(compliance).not.toHaveAttribute('data-state', 'not_checked');
  await expect(compliance.locator(`[data-rule-id="${id}"]`).first()).toBeVisible();
});
