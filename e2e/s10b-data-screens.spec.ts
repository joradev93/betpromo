/// <reference lib="dom" />
import { type Page, expect, test } from '@playwright/test';
import { bundledRuleset } from '../apps/web/src/data/ruleset.ts';
import { COMPLIANCE_REVIEW } from '../apps/web/src/lib/features.ts';
import {
  SEED,
  acquireSeedLock,
  addUnreadCompetitor,
  provisionalOutcome,
  releaseSeedLock,
  seedState,
} from './s10b/seed.ts';

/**
 * S10b — the data screens (docs/phases/S10b-data-screens.md) in their four states: default,
 * empty, first-run and loading (AGENTS.md, "Frontend e2e specifically"). Every state is seeded
 * into the e2e database by e2e/s10b/seed.ts; the web server reads the same database.
 *
 * The seeds share one database, so the tests run in order and one copy of this file at a time:
 * `acquireSeedLock` takes a Postgres advisory lock held from the first seed to the last test, so
 * parallel workers (`--repeat-each`, `--workers`) wait for each other instead of reseeding
 * under one another.
 */
test.describe.configure({ mode: 'serial' });

const SCREENS = {
  dashboard: '/dashboard',
  competitor: `/competitors/${SEED.competitors.leo.domain}`,
  compare: '/compare',
  compliance: '/compliance',
} as const;

const LOADING_TEST_ID: Readonly<Record<keyof typeof SCREENS, string>> = {
  dashboard: 'dashboard-loading',
  competitor: 'competitor-detail-loading',
  compare: 'compare-loading',
  compliance: 'compliance-loading',
};

/** Each screen's page heading: rendered only with its content, never by loading or error pages. */
const HEADING: Readonly<Record<keyof typeof SCREENS, string>> = {
  dashboard: 'Dashboard',
  competitor: SEED.competitors.leo.domain,
  compare: 'Comparison and gaps',
  compliance: 'Compliance review',
};

/** The bundled ruleset the app checks against (UKGC and MGA rule files). */
const RULES = new Map(bundledRuleset().rules.map((rule) => [rule.id, rule]));

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 15_000 });
}

/**
 * Colour is never the only carrier of a vertical: every badge has its label. `some` waits for a
 * badge first; without it, call this only once the screen's content is visible.
 */
async function expectVerticalLabels(page: Page, some: 'some' | 'any'): Promise<void> {
  const badges = page.locator('[data-vertical]');
  if (some === 'some') await expect(badges.first()).toBeVisible();
  for (const badge of await badges.all()) {
    expect((await badge.innerText()).trim()).not.toBe('');
  }
}

async function expectNotFound(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByText('This page could not be found.')).toBeVisible();
}

const casinoTable = (page: Page) =>
  page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Casino lines', exact: true }) });

/**
 * The no-casino competitor (latest complete scan: casino 0, unknown 0) reads "no casino" in every
 * casino line, takes no part in a gap, and the summary names it as excluded.
 */
async function expectNoCasinoCompetitor(page: Page): Promise<void> {
  const table = casinoTable(page);
  const { id, domain } = SEED.competitors.noCasino;
  await expect(table.getByRole('columnheader', { name: domain })).toBeVisible();
  await expect(table).toContainText(`${domain} excluded, no casino product.`);
  const cells = table.locator(`td[data-party="${id}"]`);
  expect(await cells.count()).toBeGreaterThan(0);
  for (const cell of await cells.all()) await expect(cell).toHaveText('no casino');
}

/**
 * Every flag shows its rule id and a link to that rule's cited source from the bundled ruleset.
 * The link is compared, not requested: tests never reach the network (AGENTS.md "Test policy").
 * Call once the compliance list is visible; returns the number of flags.
 */
async function expectCitedFlags(page: Page): Promise<number> {
  const cards = page.locator('[data-flag-card]');
  const count = await cards.count();
  for (const card of await cards.all()) {
    const ruleId = (await card.getAttribute('data-rule-id')) ?? '';
    const rule = RULES.get(ruleId);
    expect(rule, `flag rule ${ruleId} is in the bundled ruleset`).toBeDefined();
    await expect(card).toContainText(ruleId);
    await expect(card.getByRole('link')).toHaveAttribute('href', rule?.url ?? '');
  }
  return count;
}

/** A held jurisdiction without rules (Curacao) is shown as not assessed, never left out. */
async function expectCuracaoNotAssessed(page: Page): Promise<void> {
  const rows = page.locator('[data-honesty="not-assessed"]').filter({ hasText: 'Curacao' });
  await expect(rows.first()).toBeVisible();
  await expect(rows.first()).toContainText('Not assessed');
}

test.beforeAll(async () => {
  // Waits while another worker runs its copy of this file (see the comment at the top).
  test.setTimeout(600_000);
  await acquireSeedLock();
});

test.afterAll(async () => {
  await releaseSeedLock();
});

test.describe('empty: a workspace, no competitors, no own promotions', () => {
  test.beforeAll(async () => {
    await seedState('empty');
  });

  test('dashboard', async ({ page }) => {
    await page.goto(SCREENS.dashboard);
    await expect(page.getByText('Casino · 0 competitors')).toBeVisible();
    await expect(page.locator('[data-kpi="gaps"] dd')).toHaveText(
      'Add your promotions to see gaps',
    );
    const changes = page.locator('[data-kpi="changes"] dd');
    await expect(changes).toContainText('—');
    await expect(changes).toContainText('first scan');
    await expect(page.getByText('No competitors yet.')).toBeVisible();
    await expect(page.getByText('Activity appears after the next scan.')).toBeVisible();
    // No own promotions: Flags is an empty state, not a zero that reads as passed. With the
    // compliance review switched off (lib/features.ts) there is no Flags card at all.
    if (COMPLIANCE_REVIEW) {
      await expect(page.locator('[data-kpi="flags"] dd')).toHaveText('No promotions to check');
    } else {
      await expect(page.locator('[data-kpi="flags"]')).toHaveCount(0);
    }
    // No alerts exist yet (S12): the bell claims nothing unread.
    await expect(page.getByRole('button', { name: 'Alerts', exact: true })).toBeVisible();
    await expect(page.locator('[data-unread-dot]')).toHaveCount(0);
  });

  test('competitors: none listed, so a competitor page is not found', async ({ page }) => {
    await page.goto('/competitors');
    await expect(page.getByText('No competitors yet.')).toBeVisible();
    await expectNotFound(page, SCREENS.competitor);
  });

  test('compare', async ({ page }) => {
    await page.goto(SCREENS.compare);
    await expect(page.getByText('Nothing to compare against yet.')).toBeVisible();
    await expect(page.getByText('gap', { exact: true })).toHaveCount(0);
    // Nothing was compared, so no table claims "No gaps.".
    await expect(page.locator('main')).not.toContainText('No gaps');
  });

  test('compliance', async ({ page }) => {
    await page.goto(SCREENS.compliance);
    await expect(page.getByText('No promotions of yours to check yet.')).toBeVisible();
    await expect(page.locator('[data-flag-card]')).toHaveCount(0);
  });

  // Last in this state: it adds a competitor to the seeded data.
  test('competitor detail: a configured competitor with nothing read', async ({ page }) => {
    const { domain } = await addUnreadCompetitor();
    await page.goto(`/competitors/${domain}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(domain);
    await expect(page.getByText('No promotions read yet.')).toBeVisible();
    await expect(page.getByText('0 promotions · not scanned yet')).toBeVisible();
    await expect(page.locator('[data-record]')).toHaveCount(0);
  });
});

test.describe('first-run: one complete scan per competitor, no history', () => {
  test.beforeAll(async () => {
    await seedState('first-run');
  });

  test('dashboard: Changes is an em-dash with "first scan", never a number', async ({ page }) => {
    await page.goto(SCREENS.dashboard);
    await expect(page.getByText('Casino and live casino · 3 competitors')).toBeVisible();
    const changes = page.locator('[data-kpi="changes"] dd');
    await expect(changes).toContainText('—');
    await expect(changes).toContainText('first scan');
    expect(await changes.innerText()).not.toMatch(/\d/);
    // No flags, and the zero says what was not assessed (CLAUDE.md rule 7).
    if (COMPLIANCE_REVIEW) {
      const flags = page.locator('[data-kpi="flags"] dd');
      await expect(flags.getByText('0', { exact: true })).toBeVisible();
      await expect(flags.locator('[data-honesty="not-assessed"]')).toHaveText(
        `${String(SEED.ownPromotions)} not assessed`,
      );
    }
    await expect(page.getByText('Activity appears after the next scan.')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(3);
    await expectVerticalLabels(page, 'some');
  });

  test('competitor detail', async ({ page }) => {
    await page.goto(SCREENS.competitor);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SEED.competitors.leo.domain);
    await expect(page.locator('[data-record]')).toHaveCount(SEED.competitors.leo.firstScan);
    await expectVerticalLabels(page, 'some');
  });

  test('compare: the no-casino competitor is excluded and named', async ({ page }) => {
    await page.goto(SCREENS.compare);
    await expectNoCasinoCompetitor(page);
    await expectVerticalLabels(page, 'any');
  });

  test('compliance: no flags, and Curacao is not assessed', async ({ page }) => {
    await page.goto(SCREENS.compliance);
    await expect(page.locator('[data-testid="compliance-promotion"]')).toHaveCount(
      SEED.ownPromotions,
    );
    expect(await expectCitedFlags(page)).toBe(0);
    await expectCuracaoNotAssessed(page);
  });
});

test.describe('loading: page load shows skeletons, never a spinner', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  for (const [screen, path] of Object.entries(SCREENS) as [keyof typeof SCREENS, string][]) {
    test(screen, async ({ page }) => {
      await page.goto(`${path}?delay=1500`, { waitUntil: 'commit' });
      await expect(page.getByTestId(LOADING_TEST_ID[screen])).toBeVisible();
      await expect(page.locator('[data-skeleton]').first()).toBeVisible();
      expect(await page.locator('[data-spinner]').count()).toBe(0);
      await expect(page.getByTestId(LOADING_TEST_ID[screen])).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('[data-skeleton]')).toHaveCount(0);
      // The content arrived, not an error page.
      await expect(
        page.getByRole('heading', { level: 1, name: HEADING[screen], exact: true }),
      ).toBeVisible();
      if (screen === 'dashboard')
        await expect(page.locator('[data-kpi]')).toHaveCount(COMPLIANCE_REVIEW ? 5 : 4);
    });
  }
});

test.describe('default: two complete scans, changes, a provisional match, a gap and a flag', () => {
  test.beforeAll(async () => {
    await seedState('default');
  });

  test('dashboard', async ({ page }) => {
    await page.goto(SCREENS.dashboard);
    await expect(page.locator('[data-kpi="changes"] dd')).toHaveText(String(SEED.changed));
    if (COMPLIANCE_REVIEW) {
      const flags = page.locator('[data-kpi="flags"] dd');
      await expect(flags.getByText('1', { exact: true })).toBeVisible();
      await expect(flags.locator('[data-honesty="not-assessed"]')).toContainText('not assessed');
    }
    await expect(page.locator('[data-activity-group]')).toHaveCount(SEED.activity);
    await expect(page.locator('[data-honesty="provisional"]')).toContainText('Provisional');
    await expectVerticalLabels(page, 'some');
  });

  test('competitor detail: the domain matches in any case; an unknown one is not found', async ({
    page,
  }) => {
    await page.goto('/competitors/LeoVegas.com');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SEED.competitors.leo.domain);
    await expect(page.locator('[data-record]')).toHaveCount(SEED.competitors.leo.secondScan);
    await expectVerticalLabels(page, 'some');
    await expectNotFound(page, '/competitors/unknown.example');
  });

  test('compare: a real gap, and the no-casino competitor is not counted in it', async ({
    page,
  }) => {
    await page.goto(SCREENS.compare);
    const table = casinoTable(page);
    await expect(table.getByText(/real gaps?\./)).toBeVisible();
    const gapRows = table
      .locator('tbody tr')
      .filter({ has: page.getByText('gap', { exact: true }) });
    const gaps = await gapRows.count();
    expect(gaps).toBeGreaterThan(0);
    await expect(table).toContainText(`${String(gaps)} real ${gaps === 1 ? 'gap' : 'gaps'}.`);
    for (const row of await gapRows.all()) {
      await expect(
        row.locator('td[data-party="you"]').getByRole('img', { name: 'does not offer' }),
      ).toBeVisible();
      await expect(row.locator(`td[data-party="${SEED.competitors.noCasino.id}"]`)).toHaveText(
        'no casino',
      );
      // A competitor's check opens the promotions behind it (backlog item 10): a button.
      await expect(row.getByRole('button', { name: / offers .+ — show / }).first()).toBeVisible();
    }
    await expectNoCasinoCompetitor(page);
    await expectVerticalLabels(page, 'any');
  });

  test('compliance: every flag is cited, and Curacao is not assessed', async ({ page }) => {
    await page.goto(SCREENS.compliance);
    await expect(page.getByText('Compliance flags · 1 need review')).toBeVisible();
    const flags = await expectCitedFlags(page);
    expect(flags).toBe(1);
    await expect(page.locator(`[data-flag-card][data-rule-id="${SEED.breachRule}"]`)).toBeVisible();
    await expectCuracaoNotAssessed(page);
  });

  // Last in this state: it changes the seeded data.
  test('rejecting the provisional match removes "Provisional" and keeps "Rejected"', async ({
    page,
  }) => {
    await page.goto(SCREENS.dashboard);
    const item = page
      .locator('[data-activity-item]')
      .filter({ has: page.locator('[data-honesty="provisional"]') });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('Provisional');
    // A click before hydration is lost, so it is retried; but only while the button is still
    // there: once a (slow) reject has landed the button is gone and only the check runs.
    const reject = item.getByRole('button', { name: 'Reject' });
    await until(
      async () => {
        if (await reject.isVisible()) await reject.click({ timeout: 1_000 });
      },
      () => expect(item).toContainText('Rejected', { timeout: 1_000 }),
    );
    await page.reload();
    await expect(item).toContainText('Rejected');
    await expect(item).toContainText('Not the same promotion');
    await expect(item).not.toContainText('Provisional');
    // The answer reached the identity state too: the question is closed, the pair rejected.
    expect(await provisionalOutcome()).toEqual({
      decision: 'rejected',
      open: false,
      rejected: true,
    });
  });
});
