/// <reference lib="dom" />
import { type Cookie, type Locator, type Page, expect, test } from '@playwright/test';
import type { RunState } from '../../apps/extension/src/messages.ts';
import { LOG_FORBIDDEN, logLine } from '../../apps/extension/src/recon/log.ts';
import {
  ALREADY_LEARNED,
  CAPTURE_TITLE,
  COMPETITORS_HEADING,
  EMPTY_SUB,
  EMPTY_TITLE,
  FINISH_SETUP,
  LEARNED,
  LOST_RUN,
  NEEDS_EXTENSION,
  NOT_STARTED_STOPPED,
  READING_NOT_RUN,
  SCAN_NOT_RUN,
  SOURCES_LINK,
  STOP,
  STOPPED,
  STEP_STATE_LABEL,
  STOPS_AFTER_CURRENT,
  TRY_AGAIN,
  YOUR_WEBSITE,
  blockedTitle,
  failureText,
  ledTo,
  notLearned,
  scanDone,
  unlearnedLine,
} from '../../apps/web/src/app/(app)/scan/copy.ts';
import {
  CAPTURE_LINK,
  NOT_READ_YET,
  NO_SOURCES,
  SOURCES_TITLE,
  STATUS_LABEL,
} from '../../apps/web/src/app/(app)/scan/sources/copy.ts';
import { doubleCalls, installExtensionDouble, setInstalled } from '../support/extension-double.ts';
import { learningFailure, resetOnboardingDatabase } from './db.ts';
import { SCANNED_COUNTS, type SeedProject, seedProject } from './seed.ts';
import { expectNoForbiddenClaims, signUpOwner, until, useSession } from './session.ts';

/**
 * S10d — the capture screen `/scan` and the sources screen `/scan/sources` (spec §5.3–5.5, §8) on
 * the onboarding server and database (port 3101). The file resets the database and signs the
 * owner up once; each test seeds its project (e2e/s10d/seed.ts) and, where the extension matters,
 * installs the extension double (e2e/support/extension-double.ts), whose state resets on every
 * navigation. The tests share the database, so they run in order.
 */
test.describe.configure({ mode: 'serial' });

const WEBSITE = 'https://operator.example/promotions';
const LEARNED_SITE = { url: 'https://www.vbet.am/hy/promotions/all', domain: 'vbet.am' } as const;
const NEW = { url: 'https://newsite.example/promotions', domain: 'newsite.example' } as const;
const FIRST = { url: 'https://alpha.example/offers', domain: 'alpha.example' } as const;
const FAILED = { url: 'https://failed.example/promotions', domain: 'failed.example' } as const;
const FAILURE_CODE = 'no_promotions_found';

/** No competitors and no own sources. */
const EMPTY: SeedProject = {};
/** Right after create: nothing learned, nothing read. */
const FIRST_RUN: SeedProject = {
  website: WEBSITE,
  documents: ['Welcome bonus: 100% up to 200 GBP.'],
  competitors: [{ url: FIRST.url }, { url: NEW.url }],
};
/** A mix: learned and scanned, failed, and one that waits for the extension. */
const MIX: SeedProject = {
  website: WEBSITE,
  documents: ['Welcome bonus: 100% up to 200 GBP.'],
  competitors: [
    { url: LEARNED_SITE.url, learned: true, scanned: true },
    { url: FAILED.url, failure: FAILURE_CODE },
    { url: NEW.url },
  ],
};

/** Selector shapes that would show machinery: `.class`, `#id`, `a[href]`, pseudo-classes, `>`. */
const CSS_SELECTOR = /(?:^|\s)[.#][a-z_][\w-]*|\w\[[^\]]*\]|:(?:nth-|first-|last-|not\()|\s>\s/im;

/** The extension's first log line of a learning run of `url`. */
const openedLine = (url: string): string => logLine({ kind: 'opened', url });

/** The extension's own log lines (apps/extension/src/recon/log.ts) for a learning run of `url`. */
function reconLog(url: string): { opened: string[]; skipped: string[]; found: string[] } {
  const opened = [openedLine(url)];
  const skipped = [
    ...opened,
    logLine({ kind: 'tabs', labels: ['Casino', 'Live casino', 'Poker'] }),
    logLine({ kind: 'skipped', label: 'Poker', vertical: 'poker' }),
  ];
  const found = [
    ...skipped,
    logLine({ kind: 'list_source', tier: 'ssr' }),
    logLine({ kind: 'found', count: 4 }),
    logLine({ kind: 'item_source', tier: 'endpoint' }),
  ];
  return { opened, skipped, found };
}

const running = (log: readonly string[]): RunState => ({ state: 'running', log });

let session: Cookie[] = [];

test.beforeAll(async ({ browser }) => {
  await resetOnboardingDatabase();
  session = await signUpOwner(browser);
});

test.beforeEach(async ({ context }) => {
  await useSession(context, session);
});

const competitorBlock = (page: Page, domain: string): Locator =>
  page.locator(`[data-testid="capture-competitor"][data-domain="${domain}"]`);

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The block's step line whose text is exactly `text` (after its screen-reader state label). */
const stepLine = (block: Locator, text: string): Locator =>
  block.getByTestId('capture-step').filter({ hasText: new RegExp(`: ${escapeRegExp(text)}$`) });

/**
 * The block's step lines as [state, text] pairs, in order. Each line starts with its state for
 * screen readers ("Done: "), which must match `data-state`; it is checked and cut off.
 */
async function stepsOf(block: Locator): Promise<[string, string][]> {
  const out: [string, string][] = [];
  for (const line of await block.getByTestId('capture-step').all()) {
    const state = (await line.getAttribute('data-state')) ?? 'none';
    const label = `${STEP_STATE_LABEL[state as keyof typeof STEP_STATE_LABEL]}: `;
    const text = ((await line.textContent()) ?? '').trim();
    expect(text.startsWith(label), `"${text}" starts with "${label}"`).toBe(true);
    out.push([state, text.slice(label.length).trim()]);
  }
  return out;
}

async function expectSkeletonsNoSpinner(page: Page, path: string, testId: string): Promise<void> {
  await page.goto(`${path}?delay=1500`, { waitUntil: 'commit' });
  await expect(page.getByTestId(testId)).toBeVisible();
  await expect(page.locator('[data-skeleton]').first()).toBeVisible();
  expect(await page.locator('[data-spinner]').count()).toBe(0);
  await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 15_000 });
}

test.describe('capture states', () => {
  test('loading: skeletons, never a spinner', async ({ page }) => {
    await seedProject(MIX);
    await installExtensionDouble(page, { installed: false, runs: {} });
    await expectSkeletonsNoSpinner(page, '/scan', 'capture-loading');
    await expect(page.getByRole('heading', { level: 1, name: CAPTURE_TITLE })).toBeVisible();
  });

  test('empty: "Nothing to scan yet"', async ({ page }) => {
    await seedProject(EMPTY);
    await page.goto('/scan');
    await expect(page.getByTestId('capture-empty')).toContainText(EMPTY_TITLE);
    await expect(page.getByTestId('capture-empty')).toContainText(EMPTY_SUB);
    await expect(page.getByTestId('capture-step')).toHaveCount(0);
    await expectNoForbiddenClaims(page);
  });

  test('first-run: every step waits', async ({ page }) => {
    await seedProject(FIRST_RUN);
    await installExtensionDouble(page, { installed: false, runs: {} });
    await page.goto('/scan');
    await expect(page.getByTestId('extension-required')).toHaveCount(2);
    await expect(page.locator('[data-skeleton]')).toHaveCount(0);
    // Two competitors (learning, server scan) and two own sources (website, document).
    const steps = page.getByTestId('capture-step');
    await expect(steps).toHaveCount(6);
    for (const step of await steps.all())
      await expect(step).toHaveAttribute('data-state', 'waiting');
    for (const domain of [FIRST.domain, NEW.domain]) {
      expect(await stepsOf(competitorBlock(page, domain))).toEqual([
        ['waiting', NEEDS_EXTENSION],
        ['waiting', SCAN_NOT_RUN],
      ]);
    }
    const sources = page.getByTestId('capture-source');
    await expect(sources).toHaveCount(2);
    await expect(sources.first()).toContainText(YOUR_WEBSITE);
    await expect(sources.first()).toContainText(WEBSITE);
    for (const source of await sources.all()) await expect(source).toContainText(READING_NOT_RUN);
    await expectNoForbiddenClaims(page);
  });

  test('default: learned and scanned, failed, and waiting for the extension', async ({ page }) => {
    await seedProject(MIX);
    await installExtensionDouble(page, { installed: false, runs: {} });
    await page.goto('/scan');
    await expect(page.getByTestId('extension-required')).toHaveCount(1);

    const learned = competitorBlock(page, LEARNED_SITE.domain);
    expect(await stepsOf(learned)).toEqual([
      ['done', ALREADY_LEARNED],
      ['done', scanDone(SCANNED_COUNTS.promotions)],
    ]);
    await expect(learned.getByTestId('extension-required')).toHaveCount(0);
    await expect(learned.getByRole('button', { name: TRY_AGAIN })).toHaveCount(0);

    const failed = competitorBlock(page, FAILED.domain);
    expect(await stepsOf(failed)).toEqual([
      ['failed', notLearned(failureText(FAILURE_CODE))],
      ['waiting', SCAN_NOT_RUN],
    ]);
    await expect(failed.getByRole('button', { name: TRY_AGAIN })).toBeVisible();
    await expect(failed.getByTestId('extension-required')).toHaveCount(0);

    const blocked = competitorBlock(page, NEW.domain);
    await expect(blocked.getByTestId('extension-required')).toContainText(blockedTitle(NEW.domain));
    expect(await stepsOf(blocked)).toEqual([
      ['waiting', NEEDS_EXTENSION],
      ['waiting', SCAN_NOT_RUN],
    ]);
    await expect(page.getByTestId('capture-source')).toHaveCount(2);
    await expectNoForbiddenClaims(page);
  });
});

test.describe('sources states', () => {
  const countSlots = (page: Page) => page.getByTestId('source-count');

  test('loading: skeletons, never a spinner', async ({ page }) => {
    await seedProject(MIX);
    await expectSkeletonsNoSpinner(page, '/scan/sources', 'sources-loading');
    await expect(page.getByRole('heading', { level: 1, name: SOURCES_TITLE })).toBeVisible();
  });

  test('empty: no sources', async ({ page }) => {
    await seedProject(EMPTY);
    await page.goto('/scan/sources');
    await expect(page.getByTestId('sources-empty')).toHaveText(NO_SOURCES);
    await expect(page.getByTestId('source-row')).toHaveCount(0);
    await expectNoForbiddenClaims(page);
  });

  test('first-run: every count is a dash, "not read yet", never a digit', async ({ page }) => {
    await seedProject(FIRST_RUN);
    await page.goto('/scan/sources');
    const rows = page.getByTestId('source-row');
    // Website, document, two competitors.
    await expect(rows).toHaveCount(4);
    for (const row of await rows.all()) {
      await expect(row).toHaveAttribute('data-status', 'waiting');
      await expect(row).toContainText(STATUS_LABEL.waiting);
    }
    // Casino and live casino per row.
    await expect(countSlots(page)).toHaveCount(8);
    for (const slot of await countSlots(page).all()) {
      await expect(slot).toContainText('—');
      await expect(slot).toContainText(NOT_READ_YET);
      expect(await slot.innerText()).not.toMatch(/\d/);
    }
    await expectNoForbiddenClaims(page);
  });

  test('default: the scanned competitor shows its counts, the rest wait', async ({ page }) => {
    await seedProject(MIX);
    await page.goto('/scan/sources');
    const rows = page.getByTestId('source-row');
    await expect(rows).toHaveCount(5);
    const scanned = rows.filter({ hasText: LEARNED_SITE.domain });
    await expect(scanned).toHaveAttribute('data-status', 'read');
    await expect(scanned).toContainText(STATUS_LABEL.read);
    const slot = (vertical: string) =>
      scanned
        .getByTestId('source-count')
        .filter({ has: page.locator(`[data-vertical="${vertical}"]`) });
    await expect(slot('casino')).toContainText(String(SCANNED_COUNTS.casino));
    await expect(slot('live_casino')).toContainText(String(SCANNED_COUNTS.live_casino));
    await expect(scanned).not.toContainText('—');
    for (const row of await rows.filter({ hasNotText: LEARNED_SITE.domain }).all()) {
      await expect(row).toHaveAttribute('data-status', 'waiting');
      await expect(row).toContainText(NOT_READ_YET);
    }
    await expectNoForbiddenClaims(page);
  });
});

test.describe('learning in the browser through the extension', () => {
  test('a learned site is not learned again; a new site learns and logs skipped steps in plain words', async ({
    page,
  }) => {
    await seedProject({
      competitors: [{ url: LEARNED_SITE.url, learned: true }, { url: NEW.url }],
    });
    const log = reconLog(NEW.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [NEW.url]: [
          running(log.opened),
          running(log.skipped),
          running(log.found),
          { state: 'done', log: log.found, domain: NEW.domain },
        ],
      },
    });
    await page.goto('/scan');
    const block = competitorBlock(page, NEW.domain);
    await expect(stepLine(block, LEARNED)).toHaveAttribute('data-state', 'done', {
      timeout: 15_000,
    });
    expect(await stepsOf(block)).toEqual([
      ['done', log.found[0]],
      ['done', log.found[1]],
      ['skipped', "Skipped Poker — you don't run it"],
      ['done', log.found[3]],
      ['done', log.found[4]],
      ['done', log.found[5]],
      ['done', LEARNED],
      ['waiting', SCAN_NOT_RUN],
    ]);
    expect(await stepsOf(competitorBlock(page, LEARNED_SITE.domain))).toEqual([
      ['done', ALREADY_LEARNED],
      ['waiting', SCAN_NOT_RUN],
    ]);
    // Only the new site was opened, once.
    expect((await doubleCalls(page)).recons).toEqual([NEW.url]);

    const text = await page.locator(`section[aria-label="${COMPETITORS_HEADING}"]`).innerText();
    expect(text).not.toMatch(LOG_FORBIDDEN);
    expect(text).not.toMatch(CSS_SELECTOR);
    expect(await learningFailure(NEW.domain)).toBeNull();
    await expectNoForbiddenClaims(page);
  });

  test('a failed run shows its reason and "Try again", and a reload does not start it again', async ({
    page,
  }) => {
    await seedProject({ competitors: [{ url: NEW.url }] });
    const log = reconLog(NEW.url);
    const tabFailed = logLine({ kind: 'tab_failed', label: 'Casino', reason: FAILURE_CODE });
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [NEW.url]: [
          running(log.opened),
          {
            state: 'failed',
            log: [...log.opened, tabFailed, logLine({ kind: 'failed', reason: FAILURE_CODE })],
            reason: FAILURE_CODE,
          },
        ],
      },
    });
    await page.goto('/scan');
    const block = competitorBlock(page, NEW.domain);
    const reason = notLearned(failureText(FAILURE_CODE));
    await expect(stepLine(block, reason)).toHaveAttribute('data-state', 'failed', {
      timeout: 15_000,
    });
    // Every line in its state: no failure is ticked, and the reason is not shown twice.
    expect(await stepsOf(block)).toEqual([
      ['done', log.opened[0]],
      ['failed', tabFailed],
      ['failed', reason],
      ['waiting', SCAN_NOT_RUN],
    ]);
    await expect(block.getByRole('button', { name: TRY_AGAIN })).toBeVisible();
    await expect.poll(() => learningFailure(NEW.domain)).toBe(failureText(FAILURE_CODE));
    await expectNoForbiddenClaims(page);

    await page.reload();
    await expect(block.getByRole('button', { name: TRY_AGAIN })).toBeVisible();
    // Three pings answered: the page has seen the extension and decided; it starts nothing.
    await expect.poll(async () => (await doubleCalls(page)).pings).toBeGreaterThanOrEqual(3);
    expect((await doubleCalls(page)).recons).toEqual([]);
    expect(await stepsOf(block)).toEqual([
      ['failed', reason],
      ['waiting', SCAN_NOT_RUN],
    ]);

    // Only the operator starts it again.
    await until(
      () => block.getByRole('button', { name: TRY_AGAIN }).click(),
      async () => expect((await doubleCalls(page)).recons).toEqual([NEW.url]),
    );
  });

  test('a run the extension lost track of is stored as a failure after a reload, not restarted', async ({
    page,
  }) => {
    await seedProject({ competitors: [{ url: NEW.url }] });
    const log = reconLog(NEW.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: { [NEW.url]: [running(log.opened)] },
    });
    await page.goto('/scan');
    const block = competitorBlock(page, NEW.domain);
    await expect(stepLine(block, openedLine(NEW.url))).toBeVisible({
      timeout: 15_000,
    });
    expect(await learningFailure(NEW.domain)).toBeNull();

    // The double forgets its runs on navigation, as an extension that restarted would.
    await page.reload();
    await expect
      .poll(() => learningFailure(NEW.domain), { timeout: 15_000 })
      .toBe(failureText(LOST_RUN));
    await expect(block.getByRole('button', { name: TRY_AGAIN })).toBeVisible();
    await expect(stepLine(block, notLearned(failureText(LOST_RUN)))).toHaveAttribute(
      'data-state',
      'failed',
    );
    expect((await doubleCalls(page)).recons).toEqual([]);
  });

  test('a run that ends on another domain is stored as a failure naming that domain', async ({
    page,
  }) => {
    await seedProject({ competitors: [{ url: NEW.url }] });
    const log = reconLog(NEW.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [NEW.url]: [
          running(log.opened),
          { state: 'done', log: log.opened, domain: 'www.elsewhere.example' },
        ],
      },
    });
    await page.goto('/scan');
    const stored = failureText(ledTo('elsewhere.example'));
    expect(stored).toBe(
      'This address leads to elsewhere.example. Add that site as the competitor instead.',
    );
    await expect.poll(() => learningFailure(NEW.domain), { timeout: 15_000 }).toBe(stored);
    const block = competitorBlock(page, NEW.domain);
    await expect(block).toContainText(stored);
    await expect(block.getByRole('button', { name: TRY_AGAIN })).toBeVisible();
    expect(await stepsOf(block)).toEqual([
      ['done', log.opened[0]],
      ['failed', notLearned(stored)],
      ['waiting', SCAN_NOT_RUN],
    ]);
  });

  test('Stop: the current site finishes and no next site starts', async ({ page }) => {
    await seedProject({ competitors: [{ url: FIRST.url }, { url: NEW.url }] });
    const log = reconLog(FIRST.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [FIRST.url]: [
          ...Array.from({ length: 6 }, () => running(log.opened)),
          { state: 'done', log: log.opened, domain: FIRST.domain },
        ],
        [NEW.url]: [running(reconLog(NEW.url).opened)],
      },
    });
    await page.goto('/scan');
    await expect(stepLine(competitorBlock(page, FIRST.domain), openedLine(FIRST.url))).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: STOP }).click();
    await expect(page.getByTestId('capture-stopped')).toHaveText(STOPS_AFTER_CURRENT);
    expect(await stepsOf(competitorBlock(page, NEW.domain))).toEqual([
      ['waiting', NOT_STARTED_STOPPED],
      ['waiting', SCAN_NOT_RUN],
    ]);

    await expect(page.getByTestId('capture-stopped')).toHaveText(STOPPED, { timeout: 15_000 });
    await expect(stepLine(competitorBlock(page, FIRST.domain), LEARNED)).toHaveAttribute(
      'data-state',
      'done',
    );
    expect(await stepsOf(competitorBlock(page, NEW.domain))).toEqual([
      ['waiting', NOT_STARTED_STOPPED],
      ['waiting', SCAN_NOT_RUN],
    ]);
    expect((await doubleCalls(page)).recons).toEqual([FIRST.url]);
    await expectNoForbiddenClaims(page);
  });

  test('blocked: the block names its competitor only, and goes when the extension is installed', async ({
    page,
  }) => {
    await seedProject({
      competitors: [{ url: LEARNED_SITE.url, learned: true }, { url: NEW.url }],
    });
    const log = reconLog(NEW.url);
    await installExtensionDouble(page, {
      installed: false,
      runs: { [NEW.url]: [running(log.opened)] },
    });
    await page.goto('/scan');
    const blocked = competitorBlock(page, NEW.domain);
    const learned = competitorBlock(page, LEARNED_SITE.domain);
    await expect(blocked.getByTestId('extension-required')).toContainText(blockedTitle(NEW.domain));
    await expect(page.getByTestId('extension-required')).toHaveCount(1);
    await expect(learned.getByTestId('extension-required')).toHaveCount(0);
    expect(await stepsOf(learned)).toEqual([
      ['done', ALREADY_LEARNED],
      ['waiting', SCAN_NOT_RUN],
    ]);
    await expectNoForbiddenClaims(page);

    await setInstalled(page, true);
    await expect(blocked.getByTestId('extension-required')).toHaveCount(0);
    await expect(stepLine(blocked, openedLine(NEW.url))).toBeVisible();
    expect((await doubleCalls(page)).recons).toEqual([NEW.url]);
    expect(await stepsOf(learned)).toEqual([
      ['done', ALREADY_LEARNED],
      ['waiting', SCAN_NOT_RUN],
    ]);
    await expectNoForbiddenClaims(page);
  });
});

test.describe('ways to the capture and sources screens', () => {
  test('the capture and sources screens link to each other', async ({ page }) => {
    await seedProject(FIRST_RUN);
    await page.goto('/scan');
    await page.getByRole('link', { name: SOURCES_LINK }).click();
    await expect(page).toHaveURL(/\/scan\/sources$/);
    await expect(page.getByRole('heading', { level: 1, name: SOURCES_TITLE })).toBeVisible();
    await page.getByRole('link', { name: CAPTURE_LINK }).click();
    await expect(page).toHaveURL(/\/scan$/);
    await expect(page.getByRole('heading', { level: 1, name: CAPTURE_TITLE })).toBeVisible();
    await expectNoForbiddenClaims(page);
  });

  test('the dashboard links to the capture screen while a competitor is not learned', async ({
    page,
  }) => {
    await seedProject({
      competitors: [{ url: LEARNED_SITE.url, learned: true }, { url: NEW.url }],
    });
    await page.goto('/dashboard');
    const line = page.getByTestId('finish-setup');
    await expect(line).toContainText(unlearnedLine(1));
    await line.getByRole('link', { name: FINISH_SETUP }).click();
    await expect(page).toHaveURL(/\/scan$/);
    await expect(page.getByRole('heading', { level: 1, name: CAPTURE_TITLE })).toBeVisible();
  });

  test('the dashboard shows no such line when every competitor is learned, or there is none', async ({
    page,
  }) => {
    await seedProject({ competitors: [{ url: LEARNED_SITE.url, learned: true }] });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByTestId('finish-setup')).toHaveCount(0);
    await expect(page.getByText(FINISH_SETUP)).toHaveCount(0);

    await seedProject(EMPTY);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByTestId('finish-setup')).toHaveCount(0);
  });
});
