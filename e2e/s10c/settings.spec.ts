/// <reference lib="dom" />
import { type Page, expect, test } from '@playwright/test';
import pg from 'pg';
import { e2eDatabaseUrl } from '../../db/e2e.ts';
import {
  SEED,
  acquireSeedLock,
  addUnreadCompetitor,
  releaseSeedLock,
  seedState,
} from '../s10b/seed.ts';

/**
 * S10c — /settings (design brief screen 18; docs/phases/S10c-generation-screens.md): the
 * operator's own compliance rules editor, removing a competitor (decision 25) and the product mix
 * banner, in the screen's states: empty (a workspace, nothing else), first-run (competitors with
 * one scan, no history yet), default and loading.
 *
 * The states are the S10b seeds (e2e/s10b/seed.ts) in the same e2e database, so this file takes
 * the same advisory lock as the S10b suite and never reseeds under it. The seed empties
 * `own_rules`, so every state starts with no rule of the operator's own.
 */
test.describe.configure({ mode: 'serial' });

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 15_000 });
}

async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/**
 * What removing leovegas.com destroys in `state`, as the seed is known to write it: its counts and
 * the day its first scan ran (a fixed number of hours before the seed's time). Never re-read with
 * the app's own query, so a wrong query in the app cannot agree with itself here.
 */
function expectedRemoval(state: 'first-run' | 'default', seededAt: Date) {
  const leo = SEED.competitors.leo;
  return {
    promotions: leo.promotions[state],
    changes: leo.changes[state],
    historyStart: new Date(seededAt.getTime() - leo.firstScanHoursAgo[state] * 3_600_000),
  };
}

const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Words that must never reach the operator (template names, field keys, patterns). */
const TECHNICAL =
  /MAX_WAGERING|REQUIRED_FIELD|PROHIBITED_PHRASE|CONDITIONAL_FIELD|TERMS_REACHABLE|_|\\b|regex|regular expression|template/i;

async function openSettings(page: Page): Promise<void> {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
}

async function openRemoveDialog(page: Page, domain: string) {
  const dialog = page.getByRole('dialog');
  await until(
    () => page.getByRole('button', { name: `Remove ${domain}` }).click({ timeout: 1_000 }),
    () => expect(dialog).toBeVisible({ timeout: 1_000 }),
  );
  return dialog;
}

/** The dialog names each count with its exact value (`DestructiveConfirm`'s list). */
async function expectCount(dialog: ReturnType<Page['getByRole']>, label: string, value: string) {
  const term = dialog.locator('dt', { hasText: label });
  await expect(term).toHaveCount(1);
  await expect(term.locator('xpath=following-sibling::dd[1]')).toHaveText(value);
}

/** Cancel has the focus, never the destructive button (design brief §7a, decision 25). */
async function expectSafeFocus(dialog: ReturnType<Page['getByRole']>, confirm: string) {
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: confirm })).not.toBeFocused();
}

test.beforeAll(async () => {
  // Waits while the S10b suite (or another copy of this file) holds the seeded database.
  test.setTimeout(600_000);
  await acquireSeedLock();
});

test.afterAll(async () => {
  await releaseSeedLock();
});

test.describe('empty: a workspace, no competitors, no own rules', () => {
  test.beforeAll(async () => {
    await seedState('empty');
  });

  test('settings shows each section with its empty state', async ({ page }) => {
    await openSettings(page);
    await expect(page.getByText('No competitors yet.')).toBeVisible();
    const rules = page.locator('#own-rules');
    await expect(rules.getByRole('heading', { name: 'Your compliance rules' })).toBeVisible();
    await expect(rules.getByTestId('rules-empty')).toContainText(
      'You have no rules of your own yet.',
    );
    await expect(rules.getByTestId('rules-empty')).toContainText('your own promotions');
    await expect(rules.getByTestId('add-rule')).toBeEnabled();
    await expect(rules.getByTestId('own-rules')).toHaveCount(0);
  });

  test('compliance links to the rules editor while no rule is checked', async ({ page }) => {
    await page.goto('/compliance');
    const note = page.getByTestId('no-active-rule');
    await expect(note).toBeVisible();
    await expect(note.getByRole('link', { name: 'Add your own rules' })).toHaveAttribute(
      'href',
      '/settings#own-rules',
    );
  });

  // Last in this state: it adds a competitor and removes it.
  test('a competitor never scanned: the dialog shows no history as a dash, then removes it', async ({
    page,
  }) => {
    const { domain } = await addUnreadCompetitor();
    await openSettings(page);
    const dialog = await openRemoveDialog(page, domain);
    await expect(dialog.getByRole('heading', { name: `Remove ${domain}?` })).toBeVisible();
    await expectCount(dialog, 'Promotions tracked', '0');
    await expectCount(dialog, 'Changes recorded', '0');
    // No history: the em-dash with its reason (HistoricValue), never a date or a zero.
    const history = dialog
      .locator('dt', { hasText: 'History since' })
      .locator('xpath=following-sibling::dd[1]');
    await expect(history.locator('[data-honesty="historic-value"]')).toHaveText('—not scanned yet');
    await expect(dialog).toContainText('It has not been scanned yet, so it has no history.');
    await expect(dialog).toContainText("It can't be undone.");
    await expectSafeFocus(dialog, 'Remove competitor');
    await dialog.getByRole('button', { name: 'Remove competitor' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('No competitors yet.')).toBeVisible();
    expect(await query('SELECT 1 FROM scan_targets WHERE domain = $1', [domain])).toHaveLength(0);
  });
});

test.describe('first-run: competitors with one scan, no history yet', () => {
  let seededAt = new Date();
  test.beforeAll(async () => {
    seededAt = await seedState('first-run');
  });

  test('removing names the exact counts and the history start date', async ({ page }) => {
    const { domain } = SEED.competitors.leo;
    const expected = expectedRemoval('first-run', seededAt);
    await openSettings(page);
    const dialog = await openRemoveDialog(page, domain);
    await expectCount(dialog, 'Promotions tracked', String(expected.promotions));
    await expectCount(dialog, 'Changes recorded', String(expected.changes));
    await expectCount(dialog, 'History since', DAY.format(expected.historyStart));
    await expectSafeFocus(dialog, 'Remove competitor');
    // Enter straight after opening presses Cancel: nothing is destroyed.
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    expect(await query('SELECT 1 FROM scan_targets WHERE domain = $1', [domain])).toHaveLength(1);
  });
});

test.describe('default: competitors with history, own promotions', () => {
  let seededAt = new Date();
  test.beforeAll(async () => {
    seededAt = await seedState('default');
  });

  test('adding a maximum wagering rule shows it in the table, in plain words', async ({ page }) => {
    await openSettings(page);
    const section = page.locator('#own-rules');
    const form = page.getByTestId('rule-form');
    await until(
      () => section.getByTestId('add-rule').click({ timeout: 1_000 }),
      () => expect(form).toBeVisible({ timeout: 1_000 }),
    );
    await expect(form.getByLabel('Kind of rule')).toHaveValue('max_wagering');
    // Every kind is offered by its plain name; nothing technical shows.
    const kinds = await form.getByLabel('Kind of rule').locator('option').allInnerTexts();
    expect(kinds).toEqual([
      'Maximum wagering',
      'Terms must state',
      'Words we never use',
      'If one thing is stated, another must be too',
      'Terms link must be present',
    ]);
    expect(await form.innerText()).not.toMatch(TECHNICAL);

    await form.getByLabel('The rule in your words').fill('We never exceed 35x wagering.');
    await form.getByLabel('Highest wagering allowed').fill('35');
    await form.getByLabel('Policy document (optional)').fill('Acme promotional policy v3');
    await form.getByLabel('Link (optional)').fill('https://acme.example/policy');
    await form.getByTestId('save-rule').click();
    await expect(form).toHaveCount(0);

    const row = section.getByTestId('own-rules').locator('tbody tr');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('We never exceed 35x wagering.');
    await expect(row).toContainText('Maximum wagering');
    await expect(row).toContainText('All products');
    await expect(row).toContainText('Must not break');
    await expect(row.getByRole('link', { name: 'Acme promotional policy v3' })).toHaveAttribute(
      'href',
      'https://acme.example/policy',
    );
    await expect(row).toContainText(/OWN-\d{3,}/);

    // The rule is active now: compliance no longer says that no rule is checked.
    await page.goto('/compliance');
    await expect(page.getByRole('heading', { level: 1, name: 'Compliance review' })).toBeVisible();
    await expect(page.getByTestId('no-active-rule')).toHaveCount(0);
  });

  test('a form with missing inputs is refused with plain words, and nothing is saved', async ({
    page,
  }) => {
    await openSettings(page);
    const form = page.getByTestId('rule-form');
    await until(
      () => page.getByTestId('add-rule').click({ timeout: 1_000 }),
      () => expect(form).toBeVisible({ timeout: 1_000 }),
    );
    await form.getByLabel('Kind of rule').selectOption({ label: 'Words we never use' });
    await form.getByTestId('save-rule').click();
    await expect(form.getByText('Write the rule in one sentence.')).toBeVisible();
    await expect(form.getByText('Add at least one word or phrase.')).toBeVisible();
    expect(await form.innerText()).not.toMatch(TECHNICAL);
    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('#own-rules tbody tr')).toHaveCount(1);
  });

  test('words we never use: typed as words, edited as words, deleted with a confirmation', async ({
    page,
  }) => {
    await openSettings(page);
    const section = page.locator('#own-rules');
    const form = page.getByTestId('rule-form');
    await until(
      () => section.getByTestId('add-rule').click({ timeout: 1_000 }),
      () => expect(form).toBeVisible({ timeout: 1_000 }),
    );
    await form.getByLabel('Kind of rule').selectOption({ label: 'Words we never use' });
    await form.getByLabel('The rule in your words').fill('We never call an offer risk-free.');
    await form.getByLabel('Words and phrases').fill('risk-free\n100% safe');
    await form.getByText('Warning', { exact: true }).click();
    await form.getByLabel('Policy document (optional)').fill('Acme marketing code');
    await form.getByLabel('Link (optional)').fill('https://acme.example/code');
    await form.getByTestId('save-rule').click();
    await expect(form).toHaveCount(0);

    const row = section.locator('tbody tr', { hasText: 'risk-free' });
    await expect(row).toContainText('Words we never use');
    await expect(row).toContainText('Warning');
    const id = (await row.getAttribute('data-rule-id')) ?? '';
    expect(id).toMatch(/^OWN-\d{3,}$/);

    // The edit form gives back the words as typed, never a pattern.
    await row.getByRole('button', { name: `Edit ${id}` }).click();
    await expect(form.getByLabel('Words and phrases')).toHaveValue('risk-free\n100% safe');
    expect(await form.innerText()).not.toMatch(TECHNICAL);
    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toHaveCount(0);

    await row.getByRole('button', { name: `Delete ${id}` }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: `Delete rule ${id}?` })).toBeVisible();
    await expectCount(dialog, 'Rule', id);
    await expectCount(dialog, 'Kind', 'Words we never use');
    await expectSafeFocus(dialog, 'Delete rule');
    await dialog.getByRole('button', { name: 'Delete rule' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(section.locator(`tr[data-rule-id="${id}"]`)).toHaveCount(0);
    expect(await query('SELECT 1 FROM own_rules WHERE id = $1', [id])).toHaveLength(0);
  });

  test('a rule with no policy document: words prefilled from the values, numbers-only limit', async ({
    page,
  }) => {
    await openSettings(page);
    const section = page.locator('#own-rules');
    const form = page.getByTestId('rule-form');
    await until(
      () => section.getByTestId('add-rule').click({ timeout: 1_000 }),
      () => expect(form).toBeVisible({ timeout: 1_000 }),
    );
    // Under the picker: what the rule checks, an example, and when it shows as not checked.
    await expect(form.getByTestId('rule-kind-help')).toContainText(
      'Checks every part of a promotion that has a wagering requirement.',
    );
    await expect(form.getByTestId('rule-kind-help')).toContainText('not checked, not as passed');

    // Only digits and one decimal point are kept; the "x" is shown outside the input.
    const max = form.getByLabel('Highest wagering allowed');
    await max.pressSequentially('3a5x');
    await expect(max).toHaveValue('35');

    // The words follow the values until the operator types in the text box.
    const text = form.getByLabel('The rule in your words');
    await expect(text).toHaveValue('Wagering must not exceed 35x.');
    await form.getByLabel('Wagering counted on').selectOption({ label: 'The bonus' });
    await expect(text).toHaveValue('Wagering must not exceed 35x the bonus.');
    expect(await form.innerText()).not.toMatch(TECHNICAL);

    await form.getByTestId('save-rule').click();
    await expect(form).toHaveCount(0);
    const row = section.locator('tbody tr', {
      hasText: 'Wagering must not exceed 35x the bonus.',
    });
    await expect(row).toContainText('No policy document');
    await expect(row.getByRole('link')).toHaveCount(0);
    const id = (await row.getAttribute('data-rule-id')) ?? '';
    expect(id).toMatch(/^OWN-\d{3,}$/);

    // Editing never rewrites the stored words.
    await row.getByRole('button', { name: `Edit ${id}` }).click();
    await form.getByLabel('Highest wagering allowed').fill('40');
    await expect(text).toHaveValue('Wagering must not exceed 35x the bonus.');
    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toHaveCount(0);
  });

  test('changing the product mix raises the banner, and it stays across pages', async ({
    page,
  }) => {
    await openSettings(page);
    const live = page.getByLabel('Live casino', { exact: true });
    const save = page.getByTestId('save-products');
    // Remove live casino (no banner), then add it back: the added product raises the banner.
    await until(
      () => live.uncheck({ timeout: 1_000 }),
      () => expect(save).toBeEnabled({ timeout: 1_000 }),
    );
    await save.click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
    await live.check();
    await save.click();
    const banner = page.getByText(/You added Live casino\./);
    await expect(banner).toBeVisible();
    await page.goto('/dashboard');
    await expect(page.getByText(/You added Live casino\./)).toBeVisible();
    await page.goto('/compare');
    await expect(page.getByText(/You added Live casino\./)).toBeVisible();
  });

  // Last in this state: it removes a competitor with history.
  test('removing a competitor with history names exact counts, then deletes it', async ({
    page,
  }) => {
    const { domain } = SEED.competitors.leo;
    const expected = expectedRemoval('default', seededAt);
    await openSettings(page);
    const dialog = await openRemoveDialog(page, domain);
    await expect(dialog).toContainText("It can't be undone.");
    await expectCount(dialog, 'Promotions tracked', String(expected.promotions));
    await expectCount(dialog, 'Changes recorded', String(expected.changes));
    await expectCount(dialog, 'History since', DAY.format(expected.historyStart));
    await expectSafeFocus(dialog, 'Remove competitor');
    await dialog.getByRole('button', { name: 'Remove competitor' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: `Remove ${domain}` })).toHaveCount(0);
    const left = await query<{ n: number }>(
      `SELECT (SELECT count(*) FROM scan_targets WHERE domain = $1)
            + (SELECT count(*) FROM competitor_promotions WHERE competitor_id = $2)
            + (SELECT count(*) FROM promotion_changes WHERE competitor_id = $2)
            + (SELECT count(*) FROM scan_runs WHERE competitor_id = $2) AS n`,
      [domain, SEED.competitors.leo.id],
    );
    expect(Number(left[0]?.n)).toBe(0);
  });
});

test.describe('loading: page load shows skeletons, never a spinner', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test('settings', async ({ page }) => {
    await page.goto('/settings?delay=1500', { waitUntil: 'commit' });
    await expect(page.getByTestId('settings-loading')).toBeVisible();
    await expect(page.locator('[data-skeleton]').first()).toBeVisible();
    expect(await page.locator('[data-spinner]').count()).toBe(0);
    await expect(page.getByTestId('settings-loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(page.locator('#own-rules')).toBeVisible();
  });
});
