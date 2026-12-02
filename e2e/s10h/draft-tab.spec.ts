import { readFile } from 'node:fs/promises';
import { type Locator, type Page, expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';
import {
  addOwnRule,
  addWageringRule,
  clearChatSpend,
  clearGenerationLimits,
  demandSignals,
  draftPage,
  generateBatch,
  newestBatchWith,
  query,
  spendOnChatToday,
  storedPromotion,
} from '../s10c/generate-seed.ts';

/**
 * S10h — the line's draft on the line page (docs/phases/S10h-line-page.md, spec §7.1, §7.5). The
 * draft tab took over what `/generate/[id]` showed: values with where each came from, live
 * compliance with the chat beside it, Export, and the operator's rules and limits on the draft.
 * These tests moved here from the S10c generate suite; its list screen is gone, so a batch is made
 * the way the generator stores one (`generateBatch`) and its draft is opened on its line page.
 *
 * The chat is the line chat (e2e/s10h/line-chat.spec.ts covers its stream): the e2e server's
 * scripted model sets the first component's wagering to 40x and answers "Done."; a test that needs
 * another edit or a drafted text uses the rule-based chat, which answers at the chat's day limit.
 *
 * The states are the S10b seeds in the shared e2e database, so this file takes the same advisory
 * lock as the S10b and S10c suites.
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

/** The chat's day limit on the e2e server ($5): at it, the rule-based chat answers. */
const DAY_LIMIT_USD = 5;

/** Opens the draft named `name` on its line page; returns its id. */
async function openDraft(page: Page, name: string): Promise<string> {
  const { path, id } = await draftPage(name);
  await page.goto(path);
  await expect(page.getByTestId('promotion-card')).toBeVisible();
  await expect(page.getByTestId('chat')).toBeVisible();
  await page.waitForLoadState('networkidle');
  return id;
}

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

const DEPOSIT_SPINS = 'Deposit offer · free spins (Casino)';

test.beforeAll(async () => {
  test.setTimeout(600_000);
  await acquireSeedLock();
  await clearGenerationLimits();
});

test.afterAll(async () => {
  await clearGenerationLimits();
  await clearChatSpend();
  await releaseSeedLock();
});

test.describe('the draft tab', () => {
  test.beforeAll(async () => {
    await seedState('default');
    await generateBatch(5);
  });

  test('every value says which competitor it came from, in plain words', async ({ page }) => {
    // A draft of the batch whose competitors state values (some lines' competitors state none).
    const [valued] = await query<{ name: string }>(
      `SELECT promotion ->> 'name' AS name FROM generated_promotions p
        WHERE (SELECT count(*) FROM jsonb_object_keys(p.promotion -> 'components' -> 0)) > 2
        ORDER BY id LIMIT 1`,
    );
    await openDraft(page, valued?.name ?? DEPOSIT_SPINS);
    const card = page.getByTestId('promotion-card');
    // A key term the draft does not set says "Not set" and names no source (third user test).
    const values = card.locator('[data-field]:not([data-field^="logic."]):not([data-missing])');
    expect(await values.count()).toBeGreaterThan(0);
    for (const line of await values.all()) {
      // "Same as <competitor> <value>" when one value was considered, else "... from <competitor>".
      await expect(line.locator('[data-reason]')).toContainText(
        /(from|Same as) .*(leovegas\.com|spinfield\.example|livetables\.example)/,
      );
    }
    expect(await card.innerText()).not.toMatch(FIELD_KEY);
    expect(await page.getByTestId('compliance-panel').innerText()).not.toMatch(FIELD_KEY);
    // No chat yet on this line.
    await expect(page.getByTestId('chat-empty')).toBeVisible();
  });

  test('a chat edit updates the draft on screen and the compliance panel changes state', async ({
    page,
  }) => {
    const { id: ruleId } = await addWageringRule(35);
    const promotionId = await openDraft(page, DEPOSIT_SPINS);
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
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'no_breach');
    await expect(page.getByTestId('drafted-terms')).toContainText('30x');
    const messages = page.getByTestId('messages');
    await expect(messages.locator('li[data-role="user"] p')).toHaveText(['wagering 30x']);
    await expect(page.getByTestId('promotion-card')).not.toContainText('Done.');
    const stored = (await storedPromotion(promotionId)) as {
      components: { wagering_requirement?: number }[];
    };
    expect(stored.components[0]?.wagering_requirement).toBe(30);
    await clearChatSpend();
  });

  test('requesting 40x wagering against a 35x internal rule turns that rule red', async ({
    page,
  }) => {
    await clearChatSpend();
    const [own] = await query<{ id: string }>('SELECT id FROM own_rules ORDER BY id DESC LIMIT 1');
    const ruleId = own?.id ?? '';
    const promotionId = await openDraft(page, DEPOSIT_SPINS);
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'no_breach');

    await send(page, 'make the wagering 40x');
    await expect(field(page, 'wagering_requirement').locator('[data-value]')).toHaveText('40x');
    const panel = page.getByTestId('compliance-panel');
    await expect(panel).toHaveAttribute('data-state', 'breach');
    const flag = rule(page, ruleId);
    await expect(flag).toHaveAttribute('data-outcome', 'breach');
    const card = flag.locator('[data-flag-card]');
    await expect(card).toContainText(ruleId);
    await expect(card.getByText('Hard', { exact: true })).toHaveClass(/text-danger/);

    // Stored, not only shown: a reload shows the same.
    await page.reload();
    await expect(field(page, 'wagering_requirement').locator('[data-value]')).toHaveText('40x');
    await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'breach');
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
    const promotionId = await openDraft(page, DEPOSIT_SPINS);
    const dialog = page.getByTestId('export-dialog');
    await until(
      () => page.getByTestId('open-export').click({ timeout: 1_000 }),
      () => expect(dialog).toBeVisible({ timeout: 1_000 }),
    );
    const stored = await storedPromotion(promotionId);
    await dialog
      .locator('[data-export-option="copy"]')
      .getByRole('button', { name: 'Copy' })
      .click();
    await expect(dialog.getByRole('status')).toHaveText('Copied.');
    expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toEqual(stored);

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
      expect(await soon.evaluate((e) => getComputedStyle(e).opacity)).toBe('0.4');
      await expect(row).toHaveAttribute('aria-disabled', 'true');
      await row.click({ force: true });
    }
    await expect.poll(demandSignals).toEqual({ jira: 1, webhook: 1 });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/compare\/casino\/[a-z_]+\/[a-z_]+\?tab=draft$/);
  });

  test('a line that is not one of yours is not found, and /generate is gone', async ({ page }) => {
    await page.goto('/compare/casino/not_a_row/cash');
    await expect(page.getByText('This page could not be found.')).toBeVisible();
    await page.goto('/generate');
    await expect(page.getByText('This page could not be found.')).toBeVisible();
  });
});

test.describe('drafts obey your rules', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test('a word your rule forbids is taken out of the draft prose, and the reason names the rule', async ({
    page,
  }) => {
    const { id } = await addOwnRule({
      template: 'PROHIBITED_PHRASE',
      value: { patterns: ['\\bqualifying\\b'] },
      applies_to: 'the promotion text',
      text: 'We never use: qualifying.',
    });
    await generateBatch(5);
    const names = await newestBatchWith({ kind: 'rule', rule_id: id, applied: true });
    expect(names.length).toBeGreaterThan(0);
    await openDraft(page, names[0] ?? '');
    await expect(page.getByTestId('rule-notes')).toContainText(
      `Removed "qualifying" because of your rule ${id}.`,
    );
    await expect(page.getByTestId('drafted-terms')).not.toContainText(/\bqualifying\b/i);
    await expect(rule(page, id)).toHaveAttribute('data-outcome', 'no_breach');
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
    await generateBatch(5);
    await openDraft(page, DEPOSIT_SPINS);
    const row = rule(page, id);
    await expect(row).toHaveAttribute('data-outcome', 'not_assessed');
    await expect(row.locator('[data-honesty="not-assessed"]')).toContainText(
      'appears after publishing',
    );
    expect(await row.locator('[data-status="success"]').count()).toBe(0);
  });
});

test.describe('loading: page load shows skeletons, never a spinner', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test('the line page', async ({ page }) => {
    await generateBatch(5);
    const { path } = await draftPage(DEPOSIT_SPINS);
    await page.goto(`${path}&delay=1500`, { waitUntil: 'commit' });
    await expect(page.getByTestId('line-loading')).toBeVisible();
    await expect(page.locator('[data-skeleton]').first()).toBeVisible();
    expect(await page.locator('[data-spinner]').count()).toBe(0);
    await expect(page.getByTestId('line-loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('promotion-card')).toBeVisible();
    await expect(page.getByTestId('chat')).toBeVisible();
  });
});
