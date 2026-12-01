/// <reference lib="dom" />
import { type Cookie, type Locator, type Page, expect, test } from '@playwright/test';
import type { RunState } from '../../apps/extension/src/messages.ts';
import { LOG_FORBIDDEN, logLine } from '../../apps/extension/src/recon/log.ts';
import { SITE_PROMOS } from '../../apps/worker/src/test/serve-fake.ts';
import {
  ALREADY_LEARNED,
  CANCEL,
  CHECK_WAITING,
  COMPARISON_LABEL,
  COMPETITORS_HEADING,
  COMPLIANCE_LABEL,
  EMPTY_SUB,
  EMPTY_TITLE,
  INTRO_LINES,
  INTRO_TITLE,
  LEARNED,
  LEARNING_NEEDS_PAGE,
  LOST_RUN,
  LINK_COMPARE,
  LINK_COMPLIANCE,
  LINK_DASHBOARD,
  NEEDS_EXTENSION_SKIP,
  NOT_CHECKED_RUN_ENDED,
  NOT_FINISHED_LABEL,
  NOT_READ_RUN_ENDED,
  NOT_READ_YET,
  NO_ACTIVE_RULES,
  NO_OWN_PROMOTIONS,
  NO_SCAN_YET,
  OWN_HEADING,
  READ_WAITING,
  RUN_DONE,
  RUN_NEW_SCAN,
  RUN_SCAN,
  RUN_STATE,
  SCAN_TITLE,
  SKIPPED_WITHOUT,
  STOPPED_EARLY,
  STEP_STATE_LABEL,
  WAITING_FOR_WORKER,
  WORKER_NOT_RUNNING,
  WORKER_RUNNING,
  YOUR_WEBSITE,
  blockedSites,
  callsLine,
  earlierRunLine,
  endReason,
  failureText,
  itemHalted,
  itemRead,
  itemSummary,
  itemUnchanged,
  limitsLine,
  listRead,
  monthSpend,
  notLearned,
  partlyRead,
  readingItem,
  runMaySpend,
  runSpend,
  skipText,
  stopNotice,
  spendLine,
  unchangedPart,
} from '../../apps/web/src/app/(app)/scan/copy.ts';
import { doubleCalls, installExtensionDouble, releaseRecon } from '../support/extension-double.ts';
import { expectNoForbiddenClaims, signUpOwner, useSession } from '../s10d/session.ts';
import {
  type ScanProject,
  clearHeartbeat,
  doneReadSteps,
  latestRun,
  learnSite,
  learningFailure,
  queueRun,
  resetScanDatabase,
  runCount,
  seedEarlierRun,
  seedScanProject,
  waitForWorker,
  worker,
} from './seed.ts';
import { LIMITS, SCAN_BASE_URL } from './server.ts';

/**
 * S10f — the manual scan on `/scan` (spec §6, §8, §9) on the scan server (port 3103) and its
 * database, with the test-only scan worker (apps/worker/src/test/serve-fake.ts): the real worker
 * loop and run executor, a scripted model that a test can hold at its gate, and a local site
 * stored as every learned competitor's manifest. The extension is the S10d double
 * (e2e/support/extension-double.ts). Nothing here reads a real site or calls the Claude API.
 *
 * The file resets the database and signs the owner up once; each test seeds its project
 * (e2e/s10f/seed.ts). The tests share one database and one worker, so they run in order.
 */
test.describe.configure({ mode: 'serial' });

const ALPHA = { url: 'https://alpha.example/promotions', domain: 'alpha.example' } as const;
const BETA = { url: 'https://beta.example/offers', domain: 'beta.example' } as const;
const GAMMA = { url: 'https://gamma.example/promotions', domain: 'gamma.example' } as const;
const WEBSITE = 'https://operator.example/promotions';
const FAILURE_CODE = 'no_promotions_found';

/** The local site's promotion pages, in list order (serve-fake.ts `SITE_PROMOS`). */
const PAGES = SITE_PROMOS.length;
const [CASH, SPINS] = SITE_PROMOS.map((p) => p.title);

/** A learned competitor only: a run has nothing to learn and reads it at once. */
const ONE_LEARNED: ScanProject = { competitors: [{ url: ALPHA.url, learned: true }] };
/** A learned competitor and one the browser must learn first. */
const ONE_TO_LEARN: ScanProject = {
  competitors: [{ url: ALPHA.url, learned: true }, { url: BETA.url }],
};

/** Selector shapes that would show machinery: `.class`, `#id`, `a[href]`, pseudo-classes, `>`. */
const CSS_SELECTOR = /(?:^|\s)[.#][a-z_][\w-]*|\w\[[^\]]*\]|:(?:nth-|first-|last-|not\()|\s>\s/im;

/** The extension's own log lines (apps/extension/src/recon/log.ts) for a learning run of `url`. */
function reconLog(url: string): { opened: string[]; found: string[] } {
  const opened = [logLine({ kind: 'opened', url })];
  const found = [
    ...opened,
    logLine({ kind: 'tabs', labels: ['Casino', 'Live casino', 'Poker'] }),
    logLine({ kind: 'skipped', label: 'Poker', vertical: 'poker' }),
    logLine({ kind: 'list_source', tier: 'ssr' }),
    logLine({ kind: 'found', count: 4 }),
    logLine({ kind: 'item_source', tier: 'endpoint' }),
  ];
  return { opened, found };
}

const running = (log: readonly string[]): RunState => ({ state: 'running', log });

type Line = [state: string, text: string];

/** The learning lines of a site learned from `reconLog(url).found`: a "Skipped" line is skipped. */
const learnedLines = (found: readonly string[]): Line[] =>
  found.map((text): Line => [text.startsWith('Skipped') ? 'skipped' : 'done', text]);

/** A competitor of the local site read in full: every page parsed, one casino offer each. */
const readLines: Line[] = [
  ['done', listRead(PAGES)],
  ['done', itemRead(1, PAGES, CASH)],
  ['done', itemRead(2, PAGES, SPINS)],
  ['done', itemSummary(PAGES, PAGES, PAGES)],
];

let session: Cookie[] = [];

test.beforeAll(async ({ browser }) => {
  await resetScanDatabase();
  session = await signUpOwner(browser, SCAN_BASE_URL);
});

test.beforeEach(async ({ context }) => {
  await useSession(context, session);
  await worker.gate(true);
  await waitForWorker();
});

const block = (page: Page, label: string): Locator =>
  page.locator(`[data-testid="scan-block"][data-label="${label}"]`);
const header = (page: Page): Locator => page.getByTestId('scan-header');
const dialog = (page: Page): Locator => page.getByTestId('scan-dialog');

/**
 * The block's step lines as [state, text] pairs, in the order they happened. Each line starts with
 * its state for screen readers ("Done: "), which must match `data-state`; it is checked and cut
 * off. The run log shows the newest line first and folds finished promotion lines (still in the
 * DOM, inside <details>); `data-seq` keeps each line's place in time, so lines are read back
 * oldest first.
 */
async function stepsOf(b: Locator): Promise<Line[]> {
  const read: { seq: number; line: Line }[] = [];
  for (const line of await b.getByTestId('capture-step').all()) {
    const state = (await line.getAttribute('data-state')) ?? 'none';
    const label = `${STEP_STATE_LABEL[state as keyof typeof STEP_STATE_LABEL]}: `;
    const text = ((await line.textContent()) ?? '').trim();
    expect(text.startsWith(label), `"${text}" starts with "${label}"`).toBe(true);
    const seq = Number((await line.getAttribute('data-seq')) ?? read.length);
    read.push({ seq, line: [state, text.slice(label.length).trim()] });
  }
  return read.sort((x, y) => x.seq - y.seq).map((r) => r.line);
}

/** Every block of the page by its label, with its lines. */
async function logOf(page: Page): Promise<Record<string, Line[]>> {
  const out: Record<string, Line[]> = {};
  for (const b of await page.getByTestId('scan-block').all()) {
    out[(await b.getAttribute('data-label')) ?? ''] = await stepsOf(b);
  }
  return out;
}

async function expectChecks(page: Page, lines: Line[]): Promise<void> {
  for (const check of [COMPLIANCE_LABEL, COMPARISON_LABEL]) {
    expect(await stepsOf(block(page, check)), check).toEqual(lines);
  }
}

/** Clicks "Run scan" / "Run new scan" until the dialog shows (a click before hydration is lost). */
async function openDialog(page: Page): Promise<void> {
  await expect(async () => {
    if (!(await dialog(page).isVisible())) {
      await page.getByTestId('scan-run').click({ timeout: 2_000 });
    }
    await expect(dialog(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}

/** Run scan → Start scan; resolves once the new run is stored. */
async function startScan(page: Page): Promise<void> {
  const before = await runCount();
  await openDialog(page);
  const start = page.getByTestId('scan-start');
  await expect(start).toBeEnabled();
  await start.click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(runCount).toBe(before + 1);
}

/** Waits until the newest stored run has ended, then until the page shows that end. */
async function waitForEnd(page: Page, status: 'done' | 'stopped' | 'failed'): Promise<void> {
  await expect.poll(async () => (await latestRun()).status, { timeout: 60_000 }).toBe(status);
  await expect(header(page)).toHaveAttribute('data-status', status, { timeout: 15_000 });
}

test.describe('the manual scan', () => {
  test('empty view: Run scan, no extension message and no run row before the click', async ({
    page,
  }) => {
    await seedScanProject(ONE_TO_LEARN);
    await installExtensionDouble(page, { installed: true, runs: {} });
    await page.goto('/scan');
    await expect(page.getByTestId('scan-intro')).toBeVisible();
    await expect(page.getByTestId('scan-run')).toHaveText(RUN_SCAN);
    await expect(page.getByTestId('scan-run')).toBeEnabled();
    await expect(header(page)).toHaveCount(0);

    // Time passes on the page: still no message to the extension and no run.
    await page.waitForTimeout(3_000);
    expect(await doubleCalls(page)).toEqual({ pings: 0, recons: [] });
    expect(await runCount()).toBe(0);

    // The click opens the confirmation only. It looks for the extension (a site needs learning)
    // and starts nothing; Cancel leaves nothing behind.
    await openDialog(page);
    await expect(dialog(page)).toContainText(BETA.domain);
    await expect(dialog(page)).toContainText(ALPHA.domain);
    await expect(dialog(page)).toContainText(runMaySpend(LIMITS.runUsd));
    await expect(dialog(page)).toContainText(NO_SCAN_YET);
    await expect(dialog(page).getByTestId('scan-worker')).toHaveText(WORKER_RUNNING);
    await expect.poll(async () => (await doubleCalls(page)).pings).toBeGreaterThan(0);
    await dialog(page).getByRole('button', { name: CANCEL, exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.waitForTimeout(2_000);
    expect((await doubleCalls(page)).recons).toEqual([]);
    expect(await runCount()).toBe(0);
    await expectNoForbiddenClaims(page);
  });

  test('click → confirm → learning lines appear live → reading steps appear, none done early', async ({
    page,
  }) => {
    await seedScanProject(ONE_TO_LEARN);
    const log = reconLog(BETA.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [BETA.url]: [
          running(log.opened),
          running(log.found),
          { state: 'done', log: log.found, domain: BETA.domain },
        ],
      },
      hold: [BETA.url],
    });
    // The worker's model waits until the test has looked at the page in progress.
    await worker.gate(false);
    await page.goto('/scan');
    await startScan(page);

    // Learning, live: the extension's lines arrive while the site is learned; the last one is
    // in progress. Nothing is read yet, and the learned competitor is not opened again.
    const alpha = block(page, ALPHA.domain);
    const beta = block(page, BETA.domain);
    await expect(header(page)).toHaveAttribute('data-status', 'learning');
    await expect(header(page)).toContainText(RUN_STATE.learning);
    await expect(page.getByText(LEARNING_NEEDS_PAGE)).toBeVisible();
    const learning = learnedLines(log.found);
    await expect
      .poll(() => stepsOf(beta), { timeout: 15_000 })
      .toEqual([...learning.slice(0, -1), ['in_progress', log.found.at(-1) ?? '']]);
    expect(learning[2]).toEqual(['skipped', "Skipped Poker — you don't run it"]);
    expect(await stepsOf(alpha)).toEqual([
      ['done', ALREADY_LEARNED],
      ['waiting', READ_WAITING],
    ]);
    await expectChecks(page, [['waiting', CHECK_WAITING]]);
    expect(await doneReadSteps()).toBe(0);
    expect((await doubleCalls(page)).recons).toEqual([BETA.url]);

    // The extension stores the manifest before it reports done (S07); then the run reads.
    await learnSite(BETA.domain);
    await releaseRecon(page, BETA.url);

    // Reading: the worker holds at the first page's model call. That page is in progress, and
    // nothing after it is done: no page, no summary, no other site, no check.
    await expect
      .poll(async () => (await worker.model()).waiting, { timeout: 30_000 })
      .toBeGreaterThan(0);
    await expect(header(page)).toHaveAttribute('data-status', 'running', { timeout: 15_000 });
    await expect(header(page)).toContainText(RUN_STATE.running);
    await expect
      .poll(() => stepsOf(alpha), { timeout: 15_000 })
      .toEqual([
        ['done', ALREADY_LEARNED],
        ['done', listRead(PAGES)],
        ['in_progress', readingItem(1, PAGES, CASH)],
      ]);
    const betaLearned: Line[] = [...learning, ['done', LEARNED]];
    expect(await stepsOf(beta)).toEqual([...betaLearned, ['waiting', READ_WAITING]]);
    await expectChecks(page, [['waiting', CHECK_WAITING]]);
    // Only the list is stored as done.
    expect(await doneReadSteps()).toBe(1);
    expect((await doubleCalls(page)).recons).toEqual([BETA.url]);

    // A reload mid-run shows the same log.
    const before = await logOf(page);
    await page.reload();
    await expect(header(page)).toHaveAttribute('data-status', 'running');
    expect(await logOf(page)).toEqual(before);

    // The model answers: the run reads to its end.
    await worker.gate(true);
    await waitForEnd(page, 'done');
    await expect(header(page)).toContainText(RUN_DONE);
    await expect.poll(() => stepsOf(alpha)).toEqual([['done', ALREADY_LEARNED], ...readLines]);
    expect(await stepsOf(beta)).toEqual([...betaLearned, ...readLines]);
    // UKGC rules wait for gate G5: not checked, never a tick. No own promotion to compare.
    expect(await stepsOf(block(page, COMPLIANCE_LABEL))).toEqual([['skipped', NO_ACTIVE_RULES]]);
    expect(await stepsOf(block(page, COMPARISON_LABEL))).toEqual([['skipped', NO_OWN_PROMOTIONS]]);

    const competitors = await page
      .locator(`section[aria-label="${COMPETITORS_HEADING}"]`)
      .innerText();
    expect(competitors).not.toMatch(LOG_FORBIDDEN);
    expect(competitors).not.toMatch(CSS_SELECTOR);
    await expectNoForbiddenClaims(page);
  });

  test('worker not running → Run scan disabled with a plain notice', async ({ page }) => {
    await seedScanProject(ONE_LEARNED);
    try {
      await worker.pause();
      await clearHeartbeat();
      await page.goto('/scan');
      await expect(page.getByTestId('scan-notice')).toHaveText(WORKER_NOT_RUNNING);
      await expect(page.getByTestId('scan-run')).toBeDisabled();
      expect(await runCount()).toBe(0);
      await expectNoForbiddenClaims(page);

      // A run already queued waits for the worker and says so; the worker takes it once it runs.
      await queueRun();
      await page.reload();
      await expect(header(page)).toHaveAttribute('data-status', 'queued');
      await expect(header(page)).toContainText(WAITING_FOR_WORKER);
      await expect(page.getByTestId('scan-run')).toBeDisabled();
      await worker.resume();
      await waitForEnd(page, 'done');
      await expect(header(page)).toContainText(RUN_DONE);
    } finally {
      await worker.resume();
    }
  });

  test('run ended → Run new scan; reload shows the same log', async ({ page }) => {
    await seedScanProject(ONE_LEARNED);
    await page.goto('/scan');
    await startScan(page);
    await waitForEnd(page, 'done');

    const first = await latestRun();
    expect(first.modelCalls).toBeGreaterThan(0);
    await expect(header(page)).toContainText(RUN_DONE);
    await expect(header(page)).toContainText(
      [
        runSpend(first.spentUsd, LIMITS.runUsd),
        monthSpend(first.spentUsd, LIMITS.monthUsd),
        callsLine(first.modelCalls, LIMITS.modelCalls),
      ].join(' · '),
    );
    for (const link of [LINK_DASHBOARD, LINK_COMPARE, LINK_COMPLIANCE]) {
      await expect(header(page).getByRole('link', { name: link })).toBeVisible();
    }
    await expect(page.getByTestId('scan-run')).toHaveText(RUN_NEW_SCAN);
    await expect(page.getByTestId('scan-run')).toBeEnabled();
    await expect
      .poll(() => stepsOf(block(page, ALPHA.domain)))
      .toEqual([['done', ALREADY_LEARNED], ...readLines]);
    await expect(page.getByTestId('earlier-run')).toHaveCount(0);

    const log = await logOf(page);
    await page.reload();
    await expect(header(page)).toHaveAttribute('data-status', 'done');
    expect(await logOf(page)).toEqual(log);

    // Run new scan: the same pages, unchanged, are not sent to the model again (D11); the first
    // run moves under the log.
    await startScan(page);
    await expect(page.getByTestId('earlier-run')).toHaveCount(1, { timeout: 15_000 });
    await waitForEnd(page, 'done');
    const second = await latestRun();
    expect(second.modelCalls).toBe(0);
    await expect
      .poll(() => stepsOf(block(page, ALPHA.domain)))
      .toEqual([
        ['done', ALREADY_LEARNED],
        ['done', listRead(PAGES)],
        ['done', itemUnchanged(1, PAGES, CASH)],
        ['done', itemUnchanged(2, PAGES, SPINS)],
        ['done', [itemSummary(PAGES, 0, 0), unchangedPart(PAGES)].join(' · ')],
      ]);
    await expect(header(page)).toContainText(runSpend(0, LIMITS.runUsd));
    const earlier = (await page.getByTestId('earlier-run').innerText()).trim();
    expect(earlier.endsWith(earlierRunLine('', RUN_DONE, first.spentUsd))).toBe(true);
    await expectNoForbiddenClaims(page);
  });

  test('limit reached → the stop line with the $ amount', async ({ page }) => {
    await seedScanProject(ONE_LEARNED);
    // Earlier this month the scans spent $9.99 of $10: the first model call would pass the limit.
    await seedEarlierRun(9.99);
    const calls = (await worker.model()).calls;
    await page.goto('/scan');
    await openDialog(page);
    await expect(dialog(page)).toContainText(spendLine(LIMITS.runUsd, 9.99, LIMITS.monthUsd));
    await dialog(page).getByRole('button', { name: CANCEL, exact: true }).click();
    await startScan(page);
    await waitForEnd(page, 'stopped');

    const stopLine = endReason('month_limit', LIMITS);
    expect(stopLine).toContain(`$${String(LIMITS.monthUsd)}`);
    await expect(header(page)).toContainText(STOPPED_EARLY);
    // The notice under the header says why, what was left and what to do (§7a).
    const notice = stopNotice('month_limit', LIMITS, 0);
    const banner = page.getByTestId('scan-stop-notice');
    await expect(banner).toHaveAttribute('data-tone', 'warning');
    for (const line of [notice.title, notice.why, notice.next])
      await expect(banner).toContainText(line);
    await expect(page.getByTestId('scan-stop-unfinished')).toHaveText(
      `${NOT_FINISHED_LABEL} ${ALPHA.domain}, ${COMPLIANCE_LABEL}, ${COMPARISON_LABEL}`,
    );
    await expect(header(page)).toContainText(
      [
        runSpend(0, LIMITS.runUsd),
        monthSpend(9.99, LIMITS.monthUsd),
        callsLine(0, LIMITS.modelCalls),
      ].join(' · '),
    );
    await expect
      .poll(() => stepsOf(block(page, ALPHA.domain)))
      .toEqual([
        ['done', ALREADY_LEARNED],
        ['done', listRead(PAGES)],
        ['skipped', itemHalted(1, PAGES, CASH)],
        ['skipped', stopLine],
        ['partial', partlyRead(itemSummary(0, 0, 0))],
      ]);
    await expectChecks(page, [['skipped', NOT_CHECKED_RUN_ENDED]]);
    expect(await latestRun()).toEqual({
      status: 'stopped',
      endReason: 'month_limit',
      spentUsd: 0,
      modelCalls: 0,
    });
    // Strict (M11): the call that would pass the limit was never made.
    expect((await worker.model()).calls).toBe(calls);
    await expectNoForbiddenClaims(page);
  });
});

test.describe('learning inside a run', () => {
  test('a site whose learning fails shows its reason, is skipped in reading, and the rest is read', async ({
    page,
  }) => {
    await seedScanProject(ONE_TO_LEARN);
    const log = reconLog(BETA.url);
    const tabFailed = logLine({ kind: 'tab_failed', label: 'Casino', reason: FAILURE_CODE });
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [BETA.url]: [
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
    await startScan(page);
    await waitForEnd(page, 'done');

    // Every line in its state: no failure is ticked, and the reason is not shown twice.
    await expect
      .poll(() => stepsOf(block(page, BETA.domain)))
      .toEqual([
        ['done', log.opened[0] ?? ''],
        ['failed', tabFailed],
        ['failed', notLearned(failureText(FAILURE_CODE))],
        ['skipped', skipText('learning_failed', LIMITS)],
      ]);
    expect(await stepsOf(block(page, ALPHA.domain))).toEqual([
      ['done', ALREADY_LEARNED],
      ...readLines,
    ]);
    expect(await learningFailure(BETA.domain)).toBe(failureText(FAILURE_CODE));
    expect((await doubleCalls(page)).recons).toEqual([BETA.url]);
    await expectNoForbiddenClaims(page);
  });

  test('reload while a site is being learned: the lost run is stored as a failure, not restarted', async ({
    page,
  }) => {
    await seedScanProject(ONE_TO_LEARN);
    const log = reconLog(BETA.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [BETA.url]: [running(log.opened), { state: 'done', log: log.opened, domain: BETA.domain }],
      },
      hold: [BETA.url],
    });
    await page.goto('/scan');
    await startScan(page);
    const beta = block(page, BETA.domain);
    await expect
      .poll(() => stepsOf(beta), { timeout: 15_000 })
      .toEqual([['in_progress', log.opened[0] ?? '']]);
    expect(await learningFailure(BETA.domain)).toBeNull();

    // The double forgets its runs on navigation, as an extension that restarted would. The page
    // resumes the site from this tab's storage, gets no answer for it, and stores it as lost.
    await page.reload();
    await expect
      .poll(() => learningFailure(BETA.domain), { timeout: 20_000 })
      .toBe(failureText(LOST_RUN));
    await waitForEnd(page, 'done');
    // Never shown as learned: the line the extension wrote, the lost-run reason, then skipped.
    await expect
      .poll(() => stepsOf(beta))
      .toEqual([
        ['done', log.opened[0] ?? ''],
        ['failed', notLearned(failureText(LOST_RUN))],
        ['skipped', skipText('learning_failed', LIMITS)],
      ]);
    expect(await stepsOf(block(page, ALPHA.domain))).toEqual([
      ['done', ALREADY_LEARNED],
      ...readLines,
    ]);
    // Not restarted: nothing was opened in the extension after the reload.
    expect((await doubleCalls(page)).recons).toEqual([]);
    await expectNoForbiddenClaims(page);
  });

  test('without the extension the dialog names the site, Start still works, and the site is skipped', async ({
    page,
  }) => {
    await seedScanProject(ONE_TO_LEARN);
    await installExtensionDouble(page, { installed: false, runs: {} });
    await page.goto('/scan');
    await openDialog(page);
    const required = dialog(page).getByTestId('extension-required');
    await expect(required).toContainText(blockedSites([BETA.domain]));
    await expect(required).toContainText(SKIPPED_WITHOUT);
    await dialog(page).getByRole('button', { name: CANCEL, exact: true }).click();
    await startScan(page);
    await waitForEnd(page, 'done');

    // Not learned and not read: skipped with the reason, never a tick.
    const beta = await stepsOf(block(page, BETA.domain));
    expect(beta.length).toBeGreaterThan(0);
    expect(
      beta.every(([state, text]) => state === 'skipped' && text === NEEDS_EXTENSION_SKIP),
    ).toBe(true);
    expect(await stepsOf(block(page, ALPHA.domain))).toEqual([
      ['done', ALREADY_LEARNED],
      ...readLines,
    ]);
    expect((await doubleCalls(page)).recons).toEqual([]);
    await expectNoForbiddenClaims(page);
  });

  test('Stop while learning: the run ends, no next site starts and nothing is read', async ({
    page,
  }) => {
    await seedScanProject({
      competitors: [{ url: ALPHA.url, learned: true }, { url: BETA.url }, { url: GAMMA.url }],
    });
    const log = reconLog(BETA.url);
    await installExtensionDouble(page, {
      installed: true,
      runs: {
        [BETA.url]: [running(log.opened), { state: 'done', log: log.opened, domain: BETA.domain }],
        [GAMMA.url]: [running(reconLog(GAMMA.url).opened)],
      },
      hold: [BETA.url],
    });
    const calls = (await worker.model()).calls;
    await page.goto('/scan');
    await startScan(page);
    await expect
      .poll(() => stepsOf(block(page, BETA.domain)), { timeout: 15_000 })
      .toEqual([['in_progress', log.opened[0] ?? '']]);

    await page.getByTestId('scan-stop').click();
    await waitForEnd(page, 'stopped');
    await expect(header(page)).toContainText(endReason('stopped_by_you', LIMITS));
    await expect(page.getByTestId('scan-stop-notice')).toHaveAttribute('data-tone', 'info');
    await expect
      .poll(() => stepsOf(block(page, BETA.domain)))
      .toEqual([
        ['done', log.opened[0] ?? ''],
        ['skipped', NOT_READ_RUN_ENDED],
      ]);
    expect(await stepsOf(block(page, GAMMA.domain))).toEqual([['skipped', NOT_READ_RUN_ENDED]]);
    expect(await stepsOf(block(page, ALPHA.domain))).toEqual([
      ['done', ALREADY_LEARNED],
      ['skipped', NOT_READ_RUN_ENDED],
    ]);
    await expectChecks(page, [['skipped', NOT_CHECKED_RUN_ENDED]]);

    // Later: still only the first site was opened, and the worker made no model call.
    await releaseRecon(page, BETA.url);
    await page.waitForTimeout(3_000);
    expect((await doubleCalls(page)).recons).toEqual([BETA.url]);
    expect((await worker.model()).calls).toBe(calls);
    expect(await latestRun()).toMatchObject({ status: 'stopped', endReason: 'stopped_by_you' });
    await expectNoForbiddenClaims(page);
  });
});

test.describe('scan states', () => {
  test('loading: skeletons, never a spinner', async ({ page }) => {
    await seedScanProject(ONE_LEARNED);
    await page.goto('/scan?delay=1500', { waitUntil: 'commit' });
    await expect(page.getByTestId('capture-loading')).toBeVisible();
    await expect(page.locator('[data-skeleton]').first()).toBeVisible();
    expect(await page.locator('[data-spinner]').count()).toBe(0);
    await expect(page.getByTestId('capture-loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1, name: SCAN_TITLE })).toBeVisible();
  });

  test('empty: nothing to scan, and no button', async ({ page }) => {
    await seedScanProject({});
    await page.goto('/scan');
    await expect(page.getByTestId('capture-empty')).toContainText(EMPTY_TITLE);
    await expect(page.getByTestId('capture-empty')).toContainText(EMPTY_SUB);
    await expect(page.getByTestId('scan-run')).toHaveCount(0);
    await expect(page.getByTestId('capture-step')).toHaveCount(0);
    expect(await runCount()).toBe(0);
    await expectNoForbiddenClaims(page);
  });

  test('first-run: no run yet, every source waits, the month is a dash', async ({ page }) => {
    await seedScanProject({
      website: WEBSITE,
      documents: ['Welcome bonus: 100% up to 200 GBP.'],
      competitors: [{ url: ALPHA.url, learned: true }, { url: BETA.url }],
    });
    await installExtensionDouble(page, { installed: true, runs: {} });
    await page.goto('/scan');
    const intro = page.getByTestId('scan-intro');
    await expect(intro).toContainText(INTRO_TITLE);
    for (const line of INTRO_LINES) await expect(intro).toContainText(line);
    await expect(intro).toContainText(limitsLine(LIMITS));
    const month = page.getByTestId('scan-month');
    await expect(month).toContainText('—');
    await expect(month).toContainText(NO_SCAN_YET);
    expect(await month.innerText()).not.toMatch(/\d/);
    await expect(page.getByTestId('scan-run')).toHaveText(RUN_SCAN);
    await expect(header(page)).toHaveCount(0);
    await expect(page.locator('[data-skeleton]')).toHaveCount(0);

    // Website, document, two competitors: each "Not read yet", nothing done.
    await expect(page.getByRole('region', { name: OWN_HEADING })).toBeVisible();
    await expect(page.getByRole('region', { name: COMPETITORS_HEADING })).toBeVisible();
    const log = await logOf(page);
    expect(Object.keys(log)).toHaveLength(4);
    expect(Object.keys(log)).toEqual(
      expect.arrayContaining([YOUR_WEBSITE, ALPHA.domain, BETA.domain]),
    );
    for (const lines of Object.values(log)) expect(lines).toEqual([['waiting', NOT_READ_YET]]);
    await expect(block(page, YOUR_WEBSITE)).toContainText(WEBSITE);
    expect(await doubleCalls(page)).toEqual({ pings: 0, recons: [] });
    expect(await runCount()).toBe(0);
    await expectNoForbiddenClaims(page);
  });

  test('default: the last run, ended, with its log, Run new scan and the links', async ({
    page,
  }) => {
    await seedScanProject(ONE_LEARNED);
    await page.goto('/scan');
    await startScan(page);
    await waitForEnd(page, 'done');
    await page.reload();
    await expect(header(page)).toHaveAttribute('data-status', 'done');
    await expect(header(page)).toContainText(RUN_DONE);
    await expect(page.getByTestId('scan-stop')).toHaveCount(0);
    await expect(page.getByTestId('scan-run')).toHaveText(RUN_NEW_SCAN);
    await expect(page.getByTestId('scan-run')).toBeEnabled();
    for (const link of [LINK_DASHBOARD, LINK_COMPARE, LINK_COMPLIANCE]) {
      await expect(header(page).getByRole('link', { name: link })).toBeVisible();
    }
    expect(await stepsOf(block(page, ALPHA.domain))).toEqual([
      ['done', ALREADY_LEARNED],
      ...readLines,
    ]);
    // An ended run has nothing waiting and nothing in progress.
    for (const lines of Object.values(await logOf(page))) {
      for (const [state] of lines) expect(['waiting', 'in_progress']).not.toContain(state);
    }
    await expectNoForbiddenClaims(page);
  });
});
