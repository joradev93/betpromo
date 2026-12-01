/// <reference lib="dom" />
import { type Cookie, type Page, expect, test } from '@playwright/test';
import {
  FINISH_SETUP,
  SCAN_TITLE,
  SOURCES_LINK,
  unlearnedLine,
} from '../../apps/web/src/app/(app)/scan/copy.ts';
import {
  CAPTURE_LINK,
  NOT_READ_YET,
  NO_SOURCES,
  SOURCES_TITLE,
  STATUS_LABEL,
} from '../../apps/web/src/app/(app)/scan/sources/copy.ts';
import { resetOnboardingDatabase } from './db.ts';
import { SCANNED_COUNTS, type SeedProject, seedProject } from './seed.ts';
import { expectNoForbiddenClaims, signUpOwner, useSession } from './session.ts';

/**
 * S10d — the sources screen `/scan/sources` (spec §5.5, §8) and the ways between it, `/scan` and
 * the dashboard, on the onboarding server and database (port 3101). The scan screen `/scan`
 * itself changed with S10f: nothing is learned or read without a run the operator starts (owner
 * decision M1 replaced O3), so its states and the learning through the extension are tested in
 * e2e/s10f/scan.spec.ts. The file resets the database and signs the owner up once; each test
 * seeds its project (e2e/s10d/seed.ts). The tests share the database, so they run in order.
 */
test.describe.configure({ mode: 'serial' });

const WEBSITE = 'https://operator.example/promotions';
const LEARNED_SITE = { url: 'https://www.vbet.am/hy/promotions/all', domain: 'vbet.am' } as const;
const NEW = { url: 'https://newsite.example/promotions', domain: 'newsite.example' } as const;
const FIRST = { url: 'https://alpha.example/offers', domain: 'alpha.example' } as const;
const FAILED = { url: 'https://failed.example/promotions', domain: 'failed.example' } as const;

/** No competitors and no own sources. */
const EMPTY: SeedProject = {};
/** Right after create: nothing learned, nothing read. */
const FIRST_RUN: SeedProject = {
  website: WEBSITE,
  documents: ['Welcome bonus: 100% up to 200 GBP.'],
  competitors: [{ url: FIRST.url }, { url: NEW.url }],
};
/** A mix: learned and scanned, failed, and one not learned yet. */
const MIX: SeedProject = {
  website: WEBSITE,
  documents: ['Welcome bonus: 100% up to 200 GBP.'],
  competitors: [
    { url: LEARNED_SITE.url, learned: true, scanned: true },
    { url: FAILED.url, failure: 'no_promotions_found' },
    { url: NEW.url },
  ],
};

let session: Cookie[] = [];

test.beforeAll(async ({ browser }) => {
  await resetOnboardingDatabase();
  session = await signUpOwner(browser);
});

test.beforeEach(async ({ context }) => {
  await useSession(context, session);
});

async function expectSkeletonsNoSpinner(page: Page, path: string, testId: string): Promise<void> {
  await page.goto(`${path}?delay=1500`, { waitUntil: 'commit' });
  await expect(page.getByTestId(testId)).toBeVisible();
  await expect(page.locator('[data-skeleton]').first()).toBeVisible();
  expect(await page.locator('[data-spinner]').count()).toBe(0);
  await expect(page.getByTestId(testId)).toHaveCount(0, { timeout: 15_000 });
}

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
    // One count per own source (its promotions); casino and live casino per competitor.
    await expect(countSlots(page)).toHaveCount(2 + 2 * 2);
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

test.describe('ways to the scan and sources screens', () => {
  test('the scan and sources screens link to each other', async ({ page }) => {
    await seedProject(FIRST_RUN);
    await page.goto('/scan');
    await page.getByRole('link', { name: SOURCES_LINK }).click();
    await expect(page).toHaveURL(/\/scan\/sources$/);
    await expect(page.getByRole('heading', { level: 1, name: SOURCES_TITLE })).toBeVisible();
    await page.getByRole('link', { name: CAPTURE_LINK }).click();
    await expect(page).toHaveURL(/\/scan$/);
    await expect(page.getByRole('heading', { level: 1, name: SCAN_TITLE })).toBeVisible();
    await expectNoForbiddenClaims(page);
  });

  test('the dashboard links to the scan screen while a competitor is not learned', async ({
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
    await expect(page.getByRole('heading', { level: 1, name: SCAN_TITLE })).toBeVisible();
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
