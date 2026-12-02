/// <reference lib="dom" />
import { readFile } from 'node:fs/promises';
import { type Locator, type Page, expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';
import {
  addOwnRule,
  addWageringRule,
  clearChatSpend,
  clearGenerationLimits,
  demandSignals,
  generateBatch,
  newestBatchWith,
  query,
  spendOnChatToday,
  storedPromotion,
} from './generate-seed.ts';

/**
 * S10c — the generate screens (design brief screens 15–17; docs/phases/S10c-generation-screens.md;
 * decisions 31–33): Generate promotions, one generated promotion with its chat, and the export
 * dialog, in their states: first-run (no competitor promotion read, no own promotion), empty (no
 * batch yet), default and loading. Plus the tests the phase owes: a chat edit updates the promotion
 * and the compliance panel; 40x against a 35x own rule turns that rule red; the disabled export
 * options render at 40% with a soon badge and record the click.
 *
 * Backlog design 2026-12-01 (items 1, 2 and 12): a draft obeys the operator's rules (a word
 * their rule forbids is taken out of the generator's prose, and the reason names the rule), their
 * generation limits set on /settings (numbers only, a warning when an own rule overrules a limit),
 * and the terms-link rule is not assessed on a draft, never passed.
 *
 * The states are the S10b seeds in the shared e2e database, so this file takes the same advisory
 * lock as the S10b and settings suites. The seed empties the generation tables, `own_rules` and
 * `demand_signals`; this suite clears the generation limits itself.
 *
 * S10g: the chat is answered by AI. The e2e server plays a scripted model that always sets the first
 * component's wagering requirement to 40x and answers "Done." (e2e/s10g/ai-chat.spec.ts covers its
 * steps and streaming). A test that needs another edit or a drafted text uses the rule-based chat,
 * which answers once the chat's day limit is reached (`spendOnChatToday`), as it does in the product.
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

async function openGenerate(page: Page, path = '/generate'): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: 'Generate promotions' })).toBeVisible();
  // The settings row is a client form: wait for it to hydrate before using it.
  await page.waitForLoadState('networkidle');
}

async function generate(page: Page): Promise<void> {
  const before = await query<{ n: number }>('SELECT count(*)::int AS n FROM generation_batches');
  const count = before[0]?.n ?? 0;
  await page.getByTestId('generate').click();
  await expect
    .poll(
      async () =>
        (await query<{ n: number }>('SELECT count(*)::int AS n FROM generation_batches'))[0]?.n,
      {
        timeout: 20_000,
      },
    )
    .toBe(count + 1);
  await expect(page).toHaveURL(/\/generate\?batch=\d+/);
}

const rows = (page: Page): Locator => page.getByTestId('batch-table').locator('tbody tr');

/** Opens a generated promotion from the table by its name. */
async function openPromotion(page: Page, name: string): Promise<string> {
  const link = page.getByTestId('batch-table').getByRole('link', { name, exact: true });
  const href = (await link.getAttribute('href')) ?? '';
  const id = /^\/generate\/(\d+)$/.exec(href)?.[1];
  if (id === undefined) throw new Error(`no link to ${name}: ${href}`);
  await page.goto(href);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.waitForLoadState('networkidle');
  return id;
}

/** The chat's day limit on the e2e server ($5): at it, the rule-based chat answers. */
const DAY_LIMIT_USD = 5;

/** Sends one chat message and waits until the reply is on screen. */
async function send(page: Page, text: string): Promise<void> {
  const replies = page.locator('[data-testid="messages"] li[data-role="assistant"]');
  const before = await replies.count();
  const input = page.getByTestId('chat-input');
  await until(
    () => input.fill(text, { timeout: 1_000 }),
    () => expect(page.getByTestId('send')).toBeEnabled({ timeout: 1_000 }),
  );
  await page.getByTestId('send').click();
  await expect(replies).toHaveCount(before + 1, { timeout: 20_000 });
}

const rule = (page: Page, id: string): Locator =>
  page.getByTestId('compliance-panel').locator(`[data-rule-id="${id}"]`).first();

const field = (page: Page, name: string): Locator =>
  page.getByTestId('promotion-card').locator(`[data-field="${name}"]`);

test.beforeAll(async () => {
  test.setTimeout(600_000);
  await acquireSeedLock();
  await clearGenerationLimits();
});

test.afterAll(async () => {
  await clearGenerationLimits();
  await releaseSeedLock();
});

test.describe('first-run: no competitor promotion read, no own promotion', () => {
  test.beforeAll(async () => {
    await seedState('empty');
  });

  test('generate offers only your products, explains the starter lineup, shows no batch', async ({
    page,
  }) => {
    await openGenerate(page);
    const settings = page.getByTestId('generate-settings');
    // The `empty` workspace runs casino only: no other product is offered.
    await expect(settings.getByLabel('Casino', { exact: true })).toBeChecked();
    await expect(settings.getByLabel('Live casino', { exact: true })).toHaveCount(0);
    await expect(settings.getByLabel('How many')).toBeVisible();
    await expect(settings.getByText('Conservative', { exact: true })).toBeVisible();
    await expect(settings.getByText('Aggressive', { exact: true })).toBeVisible();
    const note = page.getByTestId('first-run');
    await expect(note).toContainText('No competitor promotions have been read yet');
    await expect(note).toContainText('starter lineup');
    await expect(note).toContainText('with no values filled in');
    await expect(page.getByTestId('generate-empty')).toContainText('No promotions generated yet.');
    await expect(page.getByTestId('batch-table')).toHaveCount(0);
  });

  test('a starter lineup has no values, and with no rule nothing reads as checked', async ({
    page,
  }) => {
    await openGenerate(page);
    await generate(page);
    await expect(page.getByTestId('batch-table')).toBeVisible();
    expect(await rows(page).count()).toBeGreaterThan(0);
    for (const row of await rows(page).all()) {
      await expect(row.getByTestId('key-values')).toHaveText('No values set yet');
      await expect(row.locator('[data-compliance="unchecked"]')).toContainText('no rules yet');
      await expect(row).toContainText('starter');
    }

    const name = (await rows(page).first().getByRole('link').innerText()).trim();
    await openPromotion(page, name);
    await expect(page.getByTestId('no-values')).toBeVisible();
    const panel = page.getByTestId('compliance-panel');
    await expect(panel).toHaveAttribute('data-state', 'unchecked');
    await expect(panel.getByTestId('nothing-checked')).toContainText('Nothing is checked yet.');
    await expect(panel.getByRole('link', { name: 'Add your own rules' })).toHaveAttribute(
      'href',
      '/settings#own-rules',
    );
    // Licences with no active rule are shown as not assessed, never as passed.
    await expect(
      panel.locator('[data-jurisdiction="UKGC"] [data-honesty="not-assessed"]'),
    ).toContainText('rules pending review');
    await expect(
      panel.locator('[data-jurisdiction="Curacao"] [data-honesty="not-assessed"]'),
    ).toBeVisible();
    expect(await panel.locator('[data-status="success"]').count()).toBe(0);
    // No chat yet: examples to start from.
    const empty = page.getByTestId('chat-empty');
    await expect(empty).toBeVisible();
    await expect(empty.getByRole('button')).toHaveText([
      'Why this value?',
      'Show alternatives',
      'Draft the terms',
    ]);
  });

  test('a starter value is set in the chat and lands in the promotion', async ({ page }) => {
    await openGenerate(page);
    const name = (await rows(page).first().getByRole('link').innerText()).trim();
    await openPromotion(page, name);
    // The scripted AI answer sets the wagering requirement to 40x.
    await send(page, 'make the wagering 40x');
    await expect(field(page, 'wagering_requirement').locator('[data-value]')).toHaveText('40x');
    await expect(field(page, 'wagering_requirement')).toHaveAttribute('data-changed', 'true');
    await expect(field(page, 'wagering_requirement').locator('[data-reason]')).toHaveText(
      'You set this in the chat',
    );
    await expect(page.getByTestId('no-values')).toHaveCount(0);
    await expect(page.getByTestId('recheck-line')).toHaveText(
      'Checked again after your change. No result changed.',
    );
  });
});

test.describe('default: competitors with history, own promotions', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test('empty: no batch yet, both products offered, no first-run note', async ({ page }) => {
    await openGenerate(page);
    const settings = page.getByTestId('generate-settings');
    await expect(settings.getByLabel('Casino', { exact: true })).toBeChecked();
    await expect(settings.getByLabel('Live casino', { exact: true })).toBeChecked();
    await expect(settings.getByLabel('Poker', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('first-run')).toHaveCount(0);
    await expect(page.getByTestId('generate-empty')).toContainText('No promotions generated yet.');
    await expect(page.getByTestId('batches')).toHaveCount(0);
  });

  test('generating shows the batch as a table, and earlier batches stay listed', async ({
    page,
  }) => {
    await openGenerate(page);
    const settings = page.getByTestId('generate-settings');
    await settings.getByLabel('How many').selectOption('3');
    await settings.getByText('Aggressive', { exact: true }).click();
    await expect(settings).toContainText('10% better for the player than your best competitor');
    await generate(page);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByTestId('shown-batch')).toContainText('3 of 3 asked');
    await expect(page.getByTestId('shown-batch')).toContainText('aggressive');
    const headers = await page.getByTestId('batch-table').locator('thead th').allInnerTexts();
    expect(headers.slice(0, 5).map((h) => h.toLowerCase())).toEqual([
      'promotion',
      'product',
      'comparison line',
      'key values',
      'compliance',
    ]);
    for (const row of await rows(page).all()) await expect(row).toContainText('gap');

    await settings.getByLabel('How many').selectOption('5');
    await settings.getByText('Conservative', { exact: true }).click();
    await generate(page);
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByTestId('shown-batch')).toContainText('conservative');
    const batches = page.getByTestId('batches').locator('li');
    await expect(batches).toHaveCount(2);
    await batches.nth(1).getByRole('link').click();
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByTestId('shown-batch')).toContainText('aggressive');
    expect(await page.getByTestId('batch-table').innerText()).not.toMatch(FIELD_KEY);
  });

  test('every value says which competitor it came from, in plain words', async ({ page }) => {
    await openGenerate(page);
    const name = (await rows(page).first().getByRole('link').innerText()).trim();
    await openPromotion(page, name);
    const card = page.getByTestId('promotion-card');
    const values = card.locator('[data-field]:not([data-field^="logic."])');
    expect(await values.count()).toBeGreaterThan(0);
    for (const line of await values.all()) {
      await expect(line.locator('[data-reason]')).toContainText(
        /from .*(leovegas\.com|spinfield\.example|livetables\.example)/,
      );
    }
    expect(await card.innerText()).not.toMatch(FIELD_KEY);
    expect(await page.getByTestId('compliance-panel').innerText()).not.toMatch(FIELD_KEY);
    // No chat yet on this promotion.
    await expect(page.getByTestId('chat-empty')).toBeVisible();
  });

  test('a chat edit updates the promotion on screen and the compliance panel changes state', async ({
    page,
  }) => {
    const { id: ruleId } = await addWageringRule(35);
    await openGenerate(page);
    const promotionId = await openPromotion(page, 'Deposit offer · free spins (Casino)');
    // No wagering stated yet: the 35x rule cannot be assessed.
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'not_assessed');
    await expect(field(page, 'wagering_requirement')).toHaveCount(0);

    // 30x is not what the scripted AI answer sets: the rule-based chat answers this one.
    await spendOnChatToday(DAY_LIMIT_USD);
    await send(page, 'wagering 30x');
    await expect(page.getByTestId('chat').getByTestId('chat-notice')).toHaveAttribute(
      'data-kind',
      'limit_reached',
    );
    await expect(field(page, 'wagering_requirement').locator('[data-value]')).toHaveText('30x');
    await expect(field(page, 'wagering_requirement')).toHaveAttribute('data-changed', 'true');
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'no_breach');
    await expect(rule(page, ruleId)).toHaveAttribute('data-changed', 'true');
    await expect(page.getByTestId('recheck-line')).toContainText(ruleId);
    await expect(page.getByTestId('drafted-terms')).toContainText('30x');
    // The message and the reply are in the chat; the reply is not in the promotion.
    const messages = page.getByTestId('messages');
    await expect(messages.locator('li[data-role="user"] p')).toHaveText(['wagering 30x']);
    await expect(messages.locator('li[data-role="assistant"]')).toContainText('Done.');
    await expect(page.getByTestId('promotion-card')).not.toContainText('Done.');
    const stored = (await storedPromotion(promotionId)) as {
      components: { wagering_requirement?: number }[];
    };
    expect(stored.components[0]?.wagering_requirement).toBe(30);
    expect(JSON.stringify(stored)).not.toContain('Done.');
    await clearChatSpend();
  });

  test('requesting 40x wagering against a 35x internal rule turns that rule red', async ({
    page,
  }) => {
    // Within the chat's limits again: the scripted AI answer sets 40x.
    await clearChatSpend();
    const [own] = await query<{ id: string }>('SELECT id FROM own_rules ORDER BY id DESC LIMIT 1');
    const ruleId = own?.id ?? '';
    await openGenerate(page);
    // The table never reads as clean while a held licence was not assessed (§7a): the seed holds
    // UKGC, MGA and Curacao, whose rules are all pending or missing.
    const row = rows(page).filter({
      has: page.getByRole('link', { name: 'Deposit offer · free spins (Casino)', exact: true }),
    });
    await expect(row.locator('[data-compliance="clear"]')).toContainText(
      'No breach of 1 rule checked',
    );
    await expect(row.locator('[data-compliance="clear"]')).toContainText('3 licences not assessed');
    const promotionId = await openPromotion(page, 'Deposit offer · free spins (Casino)');
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'no_breach');
    await expect(page.getByTestId('compliance-panel')).toHaveAttribute('data-state', 'clear');

    await send(page, 'make the wagering 40x');
    await expect(field(page, 'wagering_requirement').locator('[data-value]')).toHaveText('40x');
    const panel = page.getByTestId('compliance-panel');
    await expect(panel).toHaveAttribute('data-state', 'breach');
    const flag = rule(page, ruleId);
    await expect(flag).toHaveAttribute('data-outcome', 'breach');
    await expect(flag).toHaveAttribute('data-changed', 'true');
    // Red: the flag card's severity badge is the danger colour, with the rule id and citation.
    const card = flag.locator('[data-flag-card]');
    await expect(card).toBeVisible();
    await expect(card).toContainText(ruleId);
    await expect(card.getByRole('link', { name: 'Acme promotional policy v3' })).toHaveAttribute(
      'href',
      'https://acme.example/policy',
    );
    await expect(card.getByText('Hard', { exact: true })).toHaveClass(/text-danger/);
    await expect(panel.locator('[data-compliance="breach"]')).toContainText('Breaks 1 rule');

    // Stored, not only shown: a reload shows the same.
    await page.reload();
    await expect(field(page, 'wagering_requirement').locator('[data-value]')).toHaveText('40x');
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'breach');
    await expect(page.getByTestId('messages').locator('li[data-role]')).toHaveCount(4);
    const [result] = await query<{ outcome: string }>(
      `SELECT r ->> 'outcome' AS outcome FROM generated_compliance_results c,
              jsonb_array_elements(c.report -> 'results') r
        WHERE c.promotion_id = $1 AND r ->> 'rule_id' = $2`,
      [promotionId, ruleId],
    );
    expect(result?.outcome).toBe('breach');
  });

  test('export: copy and download work; Jira and webhook are at 40% with a soon badge and count a click', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openGenerate(page);
    const promotionId = await openPromotion(page, 'Deposit offer · free spins (Casino)');
    const dialog = page.getByTestId('export-dialog');
    await until(
      () => page.getByTestId('open-export').click({ timeout: 1_000 }),
      () => expect(dialog).toBeVisible({ timeout: 1_000 }),
    );
    await expect(dialog.getByRole('heading', { name: 'Export' })).toBeVisible();
    const options = dialog.locator('[data-export-option]');
    await expect(options).toHaveCount(4);
    expect(
      await options.evaluateAll((els) => els.map((e) => e.getAttribute('data-export-option'))),
    ).toEqual(['copy', 'download', 'jira', 'webhook']);

    const stored = await storedPromotion(promotionId);
    await dialog
      .locator('[data-export-option="copy"]')
      .getByRole('button', { name: 'Copy' })
      .click();
    await expect(dialog.getByRole('status')).toHaveText('Copied.');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(JSON.parse(copied)).toEqual(stored);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog
        .locator('[data-export-option="download"]')
        .getByRole('button', { name: 'Download' })
        .click(),
    ]);
    expect(download.suggestedFilename()).toBe(`generated-promotion-${promotionId}.json`);
    expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(stored);

    expect(await demandSignals()).toEqual({});
    for (const [option, label] of [
      ['jira', 'Open Jira ticket'],
      ['webhook', 'Send webhook'],
    ] as const) {
      const row = dialog.locator(`[data-export-option="${option}"]`);
      const soon = row.locator('[data-honesty="soon"]');
      await expect(soon).toContainText(label);
      await expect(soon).toContainText('soon');
      expect(await soon.evaluate((e) => getComputedStyle(e).opacity)).toBe('0.4');
      // Reachable by keyboard, marked disabled, named as coming soon.
      await expect(row).toHaveAttribute('aria-disabled', 'true');
      await expect(row).toHaveAttribute('tabindex', '0');
      await expect(row).toHaveAccessibleName(`${label}, coming soon`);
      // aria-disabled: Playwright will not click it unforced, a pointer still can.
      await row.click({ force: true });
    }
    await expect.poll(demandSignals).toEqual({ jira: 1, webhook: 1 });
    // At most one signal per option each time the dialog is opened: Enter on Jira again is not
    // counted while the dialog stays open.
    await dialog.locator('[data-export-option="jira"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    expect(await demandSignals()).toEqual({ jira: 1, webhook: 1 });
    // Opened again, a key press counts once more.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByTestId('open-export').click();
    await expect(dialog).toBeVisible();
    await dialog.locator('[data-export-option="jira"]').focus();
    await page.keyboard.press('Space');
    await expect.poll(demandSignals).toEqual({ jira: 2, webhook: 1 });
    // The click did nothing else: the dialog is still open on the same page.
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/generate/${promotionId}$`));
  });

  test('an unknown promotion is not found', async ({ page }) => {
    // The page streams after its loading state, so the not-found page comes with status 200.
    await page.goto('/generate/999999999');
    await expect(page.getByText('This page could not be found.')).toBeVisible();
  });
});

test.describe('drafts obey your rules and generation limits', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test.afterAll(async () => {
    await clearGenerationLimits();
  });

  test('a word your rule forbids is taken out of the draft prose, and the reason names the rule', async ({
    page,
  }) => {
    // "qualifying" is generator prose ("make a qualifying deposit"), never a value: it can go.
    // A word inside a value or a label stays, and the check flags it (unit tests).
    const { id } = await addOwnRule({
      template: 'PROHIBITED_PHRASE',
      value: { patterns: ['\\bqualifying\\b'] },
      applies_to: 'the promotion text',
      text: 'We never use: qualifying.',
    });
    await openGenerate(page);
    await page.getByTestId('generate-settings').getByLabel('How many').selectOption('5');
    await generate(page);
    const names = await newestBatchWith({ kind: 'rule', rule_id: id, applied: true });
    expect(names.length).toBeGreaterThan(0);
    await openPromotion(page, names[0] ?? '');
    await expect(page.getByTestId('rule-notes')).toContainText(
      `Removed "qualifying" because of your rule ${id}.`,
    );
    await expect(page.getByTestId('drafted-terms')).not.toContainText(/\bqualifying\b/i);
    await expect(rule(page, id)).toHaveAttribute('data-outcome', 'no_breach');
    expect(await page.getByTestId('promotion-card').innerText()).not.toMatch(FIELD_KEY);
    // The drafted copy (headline, significant terms, full terms) leaves it out too. The scripted
    // AI answer drafts nothing: the rule-based chat's draft is checked.
    await spendOnChatToday(DAY_LIMIT_USD);
    await send(page, 'draft the terms');
    const reply = page.locator('[data-testid="messages"] li[data-role="assistant"]').last();
    await expect(reply).toContainText('Headline:');
    await expect(reply).not.toContainText(/\bqualifying\b/i);
    await clearChatSpend();
  });

  test('the terms-link rule is not assessed on a draft: it appears after publishing', async ({
    page,
  }) => {
    const { id } = await addOwnRule({
      template: 'TERMS_REACHABLE',
      value: {},
      applies_to: 'every promotion',
      text: 'Every promotion must have a terms link.',
    });
    await openGenerate(page);
    await generate(page);
    const name = (await rows(page).first().getByRole('link').innerText()).trim();
    await openPromotion(page, name);
    const row = rule(page, id);
    await expect(row).toHaveAttribute('data-outcome', 'not_assessed');
    await expect(row.locator('[data-honesty="not-assessed"]')).toContainText(
      'appears after publishing',
    );
    expect(await row.locator('[data-status="success"]').count()).toBe(0);
  });

  test('generation limits on /settings: numbers only, a warning when your rule wins, saved', async ({
    page,
  }) => {
    const { id } = await addWageringRule(30);
    await page.goto('/settings');
    const limits = page.getByTestId('generation-limits');
    await expect(page.getByRole('heading', { level: 2, name: 'Generation limits' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#generation-limits')).toContainText('never flag anything');

    // Numbers only, typed or pasted: a comma is a point, a trailing "x" is dropped, and a paste
    // that is not one number keeps the value that was there.
    const lowest = limits.getByTestId('limit-min_wagering');
    await until(
      () => lowest.fill('40,5', { timeout: 1_000 }),
      () => expect(lowest).toHaveValue('40.5', { timeout: 1_000 }),
    );
    await lowest.fill('40x–50x');
    await expect(lowest).toHaveValue('40.5');
    await lowest.fill('40x');
    await expect(lowest).toHaveValue('40');
    await expect(limits.getByTestId('limit-conflict')).toContainText(
      `Your rule ${id} allows at most 30x wagering.`,
    );
    await lowest.fill('');
    await expect(limits.getByTestId('limit-conflict')).toHaveCount(0);

    await limits.getByTestId('limit-max_match_percent').fill('50');
    await limits.getByTestId('limit-max_free_spins').fill('10');
    await limits.getByTestId('save-limits').click();
    await expect(limits.getByRole('status')).toContainText('Limits saved.');
    await page.reload();
    await expect(page.getByTestId('limit-max_match_percent')).toHaveValue('50');
    await expect(page.getByTestId('limit-max_free_spins')).toHaveValue('10');

    // That drafts follow the saved limits is not shown here: no competitor in the S10b seed states a
    // match percent, a spin count, a bonus amount or a wagering, so no draft has a value a limit
    // could change. It is covered by generation-store.integration.test.ts ("a batch is repaired
    // against the rules and the saved limits") and by the notes in values.unit.test.ts.
  });
});

test.describe('loading: page load shows skeletons, never a spinner', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test('generate', async ({ page }) => {
    await page.goto('/generate?delay=1500', { waitUntil: 'commit' });
    await expect(page.getByTestId('generate-loading')).toBeVisible();
    await expect(page.locator('[data-skeleton]').first()).toBeVisible();
    expect(await page.locator('[data-spinner]').count()).toBe(0);
    await expect(page.getByTestId('generate-loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('generate-settings')).toBeVisible();
  });

  test('one generated promotion', async ({ page }) => {
    const { promotionId } = await generateBatch();
    await page.goto(`/generate/${promotionId}?delay=1500`, { waitUntil: 'commit' });
    await expect(page.getByTestId('generated-loading')).toBeVisible();
    await expect(page.locator('[data-skeleton]').first()).toBeVisible();
    expect(await page.locator('[data-spinner]').count()).toBe(0);
    await expect(page.getByTestId('generated-loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('promotion-card')).toBeVisible();
    await expect(page.getByTestId('chat')).toBeVisible();
  });
});
