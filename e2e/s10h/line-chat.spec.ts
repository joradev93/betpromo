/// <reference lib="dom" />
import { type Locator, type Page, type Route, expect, test } from '@playwright/test';
import { acquireSeedLock, releaseSeedLock, seedState } from '../s10b/seed.ts';
import {
  addWageringRule,
  clearChatSpend,
  generateBatch,
  query,
  spendOnChatToday,
  storedPromotion,
} from '../s10c/generate-seed.ts';

/**
 * S10g, moved to S10h — the AI chat, now about a comparison line, on the line page of a draft
 * (docs/phases/S10h-line-page.md; S10g design docs/superpowers/specs/2026-12-01-ai-chat-design.md
 * §6–§9). The e2e web server plays the
 * scripted model `E2E_CHAT_SCRIPT` (`BETPROMO_E2E_FAKE_CHAT`, playwright.config.ts), so no test
 * calls the Claude API: every turn thinks, proposes the first component's wagering requirement at
 * 40x through `propose_change`, then answers "Done.".
 *
 * The suite uses the S10b `default` seed in the shared e2e database, so it takes the same advisory
 * lock as the S10b and S10c suites. Its own rule is the 35x wagering rule of the S10c suite.
 */
test.describe.configure({ mode: 'serial' });

const PROMPT = 'make wagering 40x';

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 20_000 });
}

const stored = (page: Page, role: 'user' | 'assistant'): Locator =>
  page.getByTestId('messages').locator(`li[data-role="${role}"]`);

const rule = (page: Page, id: string): Locator =>
  page.getByTestId('compliance-panel').locator(`[data-rule-id="${id}"]`).first();

const wagering = (page: Page): Locator =>
  page.getByTestId('promotion-card').locator('[data-field="wagering_requirement"]');

/** The line page of a stored draft, on its draft tab (S10h: /generate/<id> is gone). */
async function draftPage(id: string): Promise<string> {
  const [row] = await query<{ v: string; r: string; f: string }>(
    `SELECT origin ->> 'vertical' AS v, origin ->> 'row' AS r, origin ->> 'form' AS f
       FROM generated_promotions WHERE id = $1`,
    [id],
  );
  if (row === undefined) throw new Error(`no draft ${id}`);
  return `/compare/${row.v}/${row.r}/${row.f}?tab=draft`;
}

async function openPromotion(page: Page, id: string): Promise<void> {
  await page.goto(await draftPage(id));
  await expect(page.getByTestId('chat')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/** Types a message (retrying until the page has hydrated) and presses Send. */
async function typeAndSend(page: Page, text: string): Promise<void> {
  const input = page.getByTestId('chat-input');
  await until(
    () => input.fill(text, { timeout: 1_000 }),
    () => expect(page.getByTestId('send')).toBeEnabled({ timeout: 1_000 }),
  );
  await page.getByTestId('send').click();
}

/** Sends one message and waits until its reply is stored and on screen. */
async function send(page: Page, text: string): Promise<void> {
  const before = await stored(page, 'assistant').count();
  await typeAndSend(page, text);
  await expect(stored(page, 'assistant')).toHaveCount(before + 1, { timeout: 20_000 });
  await expect(page.locator('[data-testid="messages"] li[data-live]')).toHaveCount(0);
}

/** What the turn on its way showed, recorded in the page as it changed. */
interface LiveSeen {
  readonly headers: string[];
  readonly steps: string[];
  /** The whole text of the live reply, each time it changed. */
  readonly texts: string[];
}

/**
 * Records every state of the reply on its way (`li[data-live="assistant"]`): the header of its
 * steps, each step and the reply text. The scripted model answers at once, so the live turn is on
 * screen only briefly; a MutationObserver sees every state React renders.
 */
async function watchLiveTurn(page: Page): Promise<() => Promise<LiveSeen>> {
  await page.evaluate(() => {
    const seen = { headers: [] as string[], steps: [] as string[], texts: [] as string[] };
    const add = (list: string[], value: string | undefined) => {
      const text = value?.trim();
      if (text !== undefined && text !== '' && !list.includes(text)) list.push(text);
    };
    const record = () => {
      const live = document.querySelector('[data-testid="messages"] li[data-live="assistant"]');
      if (live === null) return;
      add(seen.headers, live.querySelector('[data-testid="chain-of-thought"] button')?.textContent);
      for (const step of live.querySelectorAll('[data-slot="chain-of-thought-step"]')) {
        add(seen.steps, step.textContent);
      }
      add(seen.texts, live.textContent);
    };
    new MutationObserver(record).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    (window as unknown as { __liveSeen: typeof seen }).__liveSeen = seen;
  });
  return () => page.evaluate(() => (window as unknown as { __liveSeen: LiveSeen }).__liveSeen);
}

let promotionId = '';
let ruleId = '';

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await acquireSeedLock();
  await seedState('default');
  ruleId = (await addWageringRule(35)).id;
  promotionId = (await generateBatch()).promotionId;
});

test.afterAll(async () => {
  await clearChatSpend();
  await releaseSeedLock();
});

test('a message shows the steps, streams the reply, and the change reaches the card and the compliance panel', async ({
  page,
}) => {
  await openPromotion(page, promotionId);
  await expect(page.getByTestId('chat-empty')).toBeVisible();
  const before = await rule(page, ruleId).getAttribute('data-outcome');
  expect(before).not.toBe('breach');
  await expect(page.getByTestId('compliance-panel')).not.toHaveAttribute('data-state', 'breach');

  const seen = await watchLiveTurn(page);
  await send(page, PROMPT);

  // While it ran: "Working…", the steps in plain words, and the reply as it streamed in.
  const live = await seen();
  expect(live.headers).toContain('Working…');
  expect(live.steps).toEqual(
    expect.arrayContaining([
      'Reading the offer and competitor promotions',
      'Trying a change: wagering requirement',
      'Change saved',
    ]),
  );
  expect(live.texts.some((text) => text.includes('Done.'))).toBe(true);

  // The change is in the promotion on screen, and the compliance panel changed with it.
  await expect(wagering(page).locator('[data-value]')).toHaveText('40x');
  await expect(wagering(page)).toHaveAttribute('data-changed', 'true');
  await expect(wagering(page).locator('[data-reason]')).toHaveText('You set this in the chat');
  await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'breach');
  await expect(rule(page, ruleId)).toHaveAttribute('data-changed', 'true');
  await expect(page.getByTestId('compliance-panel')).toHaveAttribute('data-state', 'breach');
  await expect(page.getByTestId('recheck-line')).toContainText(ruleId);

  // The reply is in the chat, never in the promotion.
  await expect(stored(page, 'user').locator('p')).toHaveText([PROMPT]);
  await expect(stored(page, 'assistant')).toContainText('Done.');
  await expect(page.getByTestId('promotion-card')).not.toContainText('Done.');
  const promotion = (await storedPromotion(promotionId)) as {
    components: { wagering_requirement?: number }[];
  };
  expect(promotion.components[0]?.wagering_requirement).toBe(40);
  expect(JSON.stringify(promotion)).not.toContain('Done.');

  // Every model call was reserved before it ran and settled after it (the script costs $0).
  const calls = await query<{ state: string; n: number }>(
    `SELECT state, count(*)::int AS n FROM ai_calls GROUP BY state`,
  );
  expect(calls).toEqual([{ state: 'settled', n: 2 }]);
});

test('after a reload the answer says how long it worked, with its steps closed', async ({
  page,
}) => {
  await openPromotion(page, promotionId);
  const reply = stored(page, 'assistant').first();
  await expect(reply).toContainText('Done.');
  const work = reply.getByTestId('chain-of-thought');
  await expect(work).toHaveAttribute('data-state', 'closed');
  const header = work.getByRole('button').first();
  await expect(header).toHaveText(/^Worked for \d+ s$/);
  await expect(work.locator('[data-slot="chain-of-thought-step"]')).toHaveCount(0);

  // A click opens the steps, and the reasoning opens on a click of its own.
  await until(
    () => header.click({ timeout: 1_000 }),
    () => expect(work).toHaveAttribute('data-state', 'open', { timeout: 1_000 }),
  );
  await expect(work.locator('[data-slot="chain-of-thought-step"]').first()).toBeVisible();
  await expect(work).toContainText('Trying a change: wagering requirement');
  const reasoning = 'The operator wants a lower wagering requirement.';
  await expect(work.getByText(reasoning)).toHaveCount(0);
  await work.getByRole('button', { name: 'Show reasoning' }).click();
  await expect(work.getByText(reasoning)).toBeVisible();
  await expect(work.getByRole('button', { name: 'Hide reasoning' })).toBeVisible();
});

test('Stop while a turn runs: Send turns into Stop, and after it the input is usable again', async ({
  page,
}) => {
  await openPromotion(page, promotionId);
  const turns = await stored(page, 'assistant').count();

  // The scripted model answers at once, so the answer is held back on its way to the page: the
  // server finishes the turn and stores it, and the page sees nothing until Stop has been pressed.
  let fetched!: () => void;
  const serverDone = new Promise<void>((resolve) => (fetched = resolve));
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const hold = async (route: Route): Promise<void> => {
    const response = await route.fetch();
    fetched();
    await released;
    // The page gave up on the request: nothing is left to answer.
    await route.fulfill({ response }).catch(() => undefined);
  };
  await page.route('**/api/lines/*/*/*/chat', hold);

  await typeAndSend(page, PROMPT);
  const stop = page.getByTestId('chat-stop');
  await expect(stop).toBeVisible();
  await expect(page.getByTestId('send')).toHaveCount(0);
  await expect(page.locator('[data-testid="messages"] li[data-live="assistant"]')).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await serverDone;
  await stop.click();

  // Stopped: Send is back, and the screen shows what was stored, once.
  await expect(page.getByTestId('send')).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(stored(page, 'assistant')).toHaveCount(turns + 1);
  await expect(stored(page, 'user')).toHaveCount(turns + 1);
  await expect(page.locator('[data-testid="messages"] li[data-live]')).toHaveCount(0);
  release();
  await page.unroute('**/api/lines/*/*/*/chat', hold);

  // The input takes the next message, and it is answered.
  await send(page, 'and once more');
  await expect(stored(page, 'assistant')).toHaveCount(turns + 2);
  await expect(stored(page, 'assistant').last()).toContainText('Done.');
});

test('near the day limit the screen warns; at the limit the simple answers take over and say so', async ({
  page,
}) => {
  await clearChatSpend();
  // 80% of the $5 day limit set on the e2e server.
  await spendOnChatToday(4);
  await openPromotion(page, promotionId);
  await send(page, PROMPT);
  // A stored notice shows under its own reply; above the input only while a turn runs.
  const notice = stored(page, 'assistant').last().getByTestId('chat-notice');
  const onlyUnderReplies = async (): Promise<void> => {
    const all = await page.getByTestId('chat').getByTestId('chat-notice').count();
    await expect(page.getByTestId('messages').getByTestId('chat-notice')).toHaveCount(all);
  };
  await expect(notice).toHaveAttribute('data-kind', 'limit_near');
  await expect(notice).toHaveText("You have used most of today's AI answers.");
  await onlyUnderReplies();
  // Still an AI answer: it shows its steps.
  await expect(stored(page, 'assistant').last().getByTestId('chain-of-thought')).toBeVisible();

  await spendOnChatToday(1);
  const [{ n: callsBefore } = { n: -1 }] = await query<{ n: number }>(
    'SELECT count(*)::int AS n FROM ai_calls',
  );
  await send(page, 'wagering 30x');
  await expect(notice).toHaveAttribute('data-kind', 'limit_reached');
  await expect(notice).toHaveText('AI answers are paused until tomorrow. Simple answers are on.');
  await onlyUnderReplies();
  // The rule-based chat answered: no steps, and its change still goes through the promotion.
  const simple = stored(page, 'assistant').last();
  await expect(simple.getByTestId('chain-of-thought')).toHaveCount(0);
  await expect(wagering(page).locator('[data-value]')).toHaveText('30x');
  await expect(rule(page, ruleId)).toHaveAttribute('data-outcome', 'no_breach');
  // No model call was made past the limit.
  const [calls] = await query<{ n: number }>('SELECT count(*)::int AS n FROM ai_calls');
  expect(calls?.n).toBe(callsBefore);
});

test('a message sent while scrolled up brings the newest messages back into view', async ({
  page,
}) => {
  await clearChatSpend();
  // A long chat, so the message list scrolls inside the panel.
  // S10h: the chat is the line's, so the earlier turns go on the draft's line.
  for (let i = 0; i < 20; i += 1) {
    await query(
      `INSERT INTO line_chat_messages (vertical, row, form, role, text, created_at)
       SELECT origin ->> 'vertical', origin ->> 'row', origin ->> 'form', m.role, m.text,
              now() - interval '1 hour'
         FROM generated_promotions,
              (VALUES ('user', $2::text), ('assistant', $3::text)) AS m (role, text)
        WHERE id = $1`,
      [promotionId, `Earlier question ${String(i)}`, `Earlier answer ${String(i)}.\n\nMore text.`],
    );
  }
  await openPromotion(page, promotionId);

  /** The list's scroll box: the nearest scrolling ancestor of the message list. */
  const scroller = (where: 'top' | 'read') =>
    page.evaluate((to) => {
      let box = document.querySelector<HTMLElement>('[data-testid="messages"]');
      while (box !== null && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) {
        box = box.parentElement;
      }
      if (box === null) throw new Error('the message list does not scroll');
      if (to === 'top') box.scrollTop = 0;
      return {
        fromBottom: box.scrollHeight - box.clientHeight - box.scrollTop,
        overflows: box.scrollHeight > box.clientHeight,
      };
    }, where);

  await expect.poll(async () => (await scroller('read')).overflows).toBe(true);
  await scroller('top');
  await expect.poll(async () => (await scroller('read')).fromBottom).toBeGreaterThan(100);

  await send(page, 'and now?');
  await expect.poll(async () => (await scroller('read')).fromBottom).toBeLessThan(8);
  await expect(stored(page, 'user').last()).toBeInViewport();
});
