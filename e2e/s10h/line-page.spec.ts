import { type Locator, type Page, expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';
import {
  addWageringRule,
  clearChatSpend,
  clearGenerationLimits,
  query,
} from '../s10c/generate-seed.ts';

/**
 * S10h — the line page and what leads to it (docs/phases/S10h-line-page.md; spec
 * docs/superpowers/specs/2026-12-02-line-page-design.md §2, §7). /compare lists gap lines first in
 * light red; a line only you cover is light green, and a line you share with a competitor has no
 * tint. A line's chat answers on a line with no draft and creates the draft only when asked after a
 * discussed change; the stance and the generation limits live on Settings.
 *
 * The e2e server's scripted model (`e2eChatModel`): a message that asks to create the draft plays
 * `create_draft` from the operator's first promotion on the line with wagering at 20x; any other
 * message tries the wagering at 40x on the draft (refused while the line has none) and answers
 * "Done.". No test calls the Claude API.
 *
 * The state is the S10b `default` seed in the shared e2e database, so this file takes the same
 * advisory lock as the S10b and S10c suites. In it, the operator's own welcome offer and
 * spinfield.example's both sit on "Deposit offer · bonus": a line with no gap.
 */
test.describe.configure({ mode: 'serial' });

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 20_000 });
}

const casinoTable = (page: Page): Locator =>
  page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Casino lines', exact: true }) });

const GREEN_LINE = '/compare/casino/deposit_offer/bonus';

async function drafts(): Promise<number> {
  const [row] = await query<{ n: number }>('SELECT count(*)::int AS n FROM generated_promotions');
  return row?.n ?? 0;
}

/** Sends one chat message and waits until its reply is on screen. */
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
  await expect(page.locator('[data-testid="messages"] li[data-live]')).toHaveCount(0);
}

test.beforeAll(async () => {
  test.setTimeout(600_000);
  await acquireSeedLock();
  await seedState('default');
  await clearChatSpend();
  await clearGenerationLimits();
});

test.afterAll(async () => {
  await clearGenerationLimits();
  await releaseSeedLock();
});

test('/compare orders lines gap, only you, matched, each with its badge and tint', async ({
  page,
}) => {
  await page.goto('/compare');
  const rows = casinoTable(page).locator('tbody tr');
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  // Each row as the screen states it: its tint, its badge, and who covers it.
  const seen = await rows.evaluateAll((trs) =>
    trs.map((tr) => {
      const covered = (party: Element) => party.querySelector('[data-cell="covered"]') !== null;
      const parties = [...tr.querySelectorAll('td[data-party]')];
      const you = parties.find((td) => td.getAttribute('data-party') === 'you');
      return {
        line: tr.getAttribute('data-line'),
        tint: tr.className.includes('bg-warning-subtle')
          ? 'yellow'
          : tr.className.includes('bg-success-subtle')
            ? 'green'
            : 'none',
        badge: tr.querySelector('[data-line-badge]')?.textContent?.trim() ?? null,
        you: you !== undefined && covered(you),
        competitor: parties.some((td) => td.getAttribute('data-party') !== 'you' && covered(td)),
      };
    }),
  );
  // Owner decisions, 2026-12-02, 2026-12-03 and 2026-12-08: a gap is yellow with "gap"; a line
  // only you cover is green with "only you"; a line you and a competitor both cover has no tint and
  // says "matched".
  const statusOf = (r: (typeof seen)[number]) =>
    r.badge === 'gap' ? 'gap' : r.you && !r.competitor ? 'only you' : r.you ? 'matched' : null;
  for (const r of seen) {
    const status = statusOf(r);
    expect(r.badge, `row ${String(r.line)}`).toBe(status);
    const tint = status === 'gap' ? 'yellow' : status === 'only you' ? 'green' : 'none';
    expect(r.tint, `row ${String(r.line)}`).toBe(tint);
  }
  // In that order: gap, then matched, then only you (then any line with no badge).
  const rank = (b: string | null) =>
    b === 'gap' ? 0 : b === 'matched' ? 1 : b === 'only you' ? 2 : 3;
  const ranks = seen.map((r) => rank(r.badge));
  expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  expect(seen.some((r) => r.badge === 'gap')).toBe(true);
  // The seed's shared line: your welcome offer and spinfield.example's both sit on it.
  expect(seen.find((r) => r.line === 'deposit_offer:bonus')).toMatchObject({
    badge: 'matched',
    tint: 'none',
  });
});

test('a line with no draft: the chat answers, and asking for a change creates nothing', async ({
  page,
}) => {
  // A line you cover opens on your tab; the draft tab says there is none yet.
  await page.goto(`${GREEN_LINE}?tab=draft`);
  await expect(page.getByTestId('chat')).toBeVisible();
  await expect(page.getByTestId('no-draft')).toBeVisible();
  // A line you cover offers no Generate; the chat can make the draft after a discussed change.
  await expect(page.getByTestId('no-draft').getByRole('button')).toHaveCount(0);
  const before = await drafts();

  await send(page, 'make wagering 40x');
  await expect(
    page.locator('[data-testid="messages"] li[data-role="assistant"]').last(),
  ).toContainText('Done.');
  expect(await drafts()).toBe(before);
  await expect(page.getByTestId('no-draft')).toBeVisible();
});

test('after the change is agreed, the chat creates the draft from your promotion', async ({
  page,
}) => {
  await page.goto(GREEN_LINE);
  await expect(page.getByTestId('chat')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const before = await drafts();

  await send(page, 'Yes, create the draft with 20x wagering');
  expect(await drafts()).toBe(before + 1);
  const [stored] = await query<{ origin: { kind: string; base?: { party: string } } }>(
    `SELECT origin FROM generated_promotions ORDER BY id DESC LIMIT 1`,
  );
  expect(stored?.origin.kind).toBe('chat');
  expect(stored?.origin.base?.party).toBe('own');

  // The draft tab shows it; the changed value says it was set in the chat, the others name your
  // promotion.
  await until(
    () => page.getByRole('tab', { name: 'Your draft' }).click(),
    () => expect(page.getByTestId('promotion-card')).toBeVisible({ timeout: 1_000 }),
  );
  const wagering = page
    .getByTestId('promotion-card')
    .locator('[data-field="wagering_requirement"]');
  await expect(wagering.locator('[data-value]')).toHaveText('20x');
  await expect(wagering.locator('[data-reason]')).toHaveText('You set this in the chat');
  await expect(page.getByTestId('promotion-card')).toContainText('From your promotion');

  // The conversation is the line's: it is there after a reload, and a second create is refused.
  await page.reload();
  await expect(page.getByTestId('messages').locator('li[data-role="user"] p').first()).toHaveText(
    'make wagering 40x',
  );
  await send(page, 'create the draft again');
  expect(await drafts()).toBe(before + 1);
});

test('Settings: the stance is saved, with its hint', async ({ page }) => {
  await page.goto('/settings');
  const section = page.locator('#stance');
  await expect(section.getByRole('heading', { name: 'Counter-offer stance' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await until(
    () => section.getByText('Aggressive', { exact: true }).click({ timeout: 1_000 }),
    () => expect(section).toContainText('10% better for the player than your best competitor'),
  );
  await section.getByRole('button', { name: 'Save' }).click();
  await expect(section.getByRole('status')).toHaveText('Saved.');
  const [row] = await query<{ stance: string }>(
    `SELECT generation_stance AS stance FROM workspace WHERE id = 'default'`,
  );
  expect(row?.stance).toBe('aggressive');
});

test('Settings: generation limits are numbers only, warn when your rule wins, and are saved', async ({
  page,
}) => {
  const { id } = await addWageringRule(30);
  await page.goto('/settings');
  const limits = page.getByTestId('generation-limits');
  await expect(page.getByRole('heading', { level: 2, name: 'Generation limits' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const lowest = limits.getByTestId('limit-min_wagering');
  await until(
    () => lowest.fill('40,5', { timeout: 1_000 }),
    () => expect(lowest).toHaveValue('40.5', { timeout: 1_000 }),
  );
  await lowest.fill('40x');
  await expect(lowest).toHaveValue('40');
  await expect(limits.getByTestId('limit-conflict')).toContainText(
    `Your rule ${id} allows at most 30x wagering.`,
  );
  await lowest.fill('');
  await limits.getByTestId('limit-max_free_spins').fill('10');
  await limits.getByTestId('save-limits').click();
  await expect(limits.getByRole('status')).toContainText('Limits saved.');
  await page.reload();
  await expect(page.getByTestId('limit-max_free_spins')).toHaveValue('10');
});
