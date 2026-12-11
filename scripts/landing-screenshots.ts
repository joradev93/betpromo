/**
 * Product screenshots for the landing page (S10e draft): apps/web/public/landing/*.png.
 *
 * Test data only. The e2e database (`betpromo_e2e`) is seeded with the S10b `default` state
 * (corpus ground truth, run through the real identity engine), one generated batch is added, and
 * every competitor brand and domain is then replaced with a neutral name, so no real operator
 * appears on the marketing page.
 *
 * Needs a production build of the web app served on port 3102 from that database, with no model
 * key, so the chat answers with its rule-based interpreter and never makes a paid call:
 * the `web-landing-shots` server (or the same command by hand):
 *
 *   DATABASE_URL=postgres://…/betpromo_e2e ANTHROPIC_API_KEY= pnpm --filter @betpromo/web \
 *     exec next start -p 3102
 *
 * Then: pnpm tsx scripts/landing-screenshots.ts
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Page, chromium } from '@playwright/test';
import pg from 'pg';
import { e2eDatabaseUrl, prepareE2eDatabase } from '../db/e2e.ts';
import { seedState } from '../e2e/s10b/seed.ts';
import { generateBatch } from '../e2e/s10c/generate-seed.ts';

const BASE = process.env['LANDING_SHOTS_URL'] ?? 'http://localhost:3102';
const OUT = fileURLToPath(new URL('../apps/web/public/landing/', import.meta.url));

// The e2e operator account (e2e/auth.setup.ts): a test account on the local test database only.
const EMAIL = 'e2e@betpromo.test';
const PASSWORD = 'e2e-operator-password';

/** Applied in order, case-insensitive, to every text and jsonb column of the seeded tables. */
const REPLACEMENTS: readonly (readonly [pattern: string, replacement: string])[] = [
  ['leovegas\\.com', 'competitor-a.example'],
  ['spinfield\\.example', 'competitor-b.example'],
  ['livetables\\.example', 'competitor-c.example'],
  ['\\m(olybet|1win|totogaming|adjarabet|leovegas|vbet)\\M', 'Competitor'],
  ['Seed Casino', 'Your Casino'],
  // One corpus promotion is named in Armenian; the landing page is in English.
  ['Սլոթ Ռոյալ', 'Slot Royal'],
];

/** Tables that hold no seeded content. */
const SKIPPED_TABLES = new Set(['users', 'sessions', 'schema_migrations', 'site_manifests']);

async function anonymise(): Promise<void> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    const { rows } = await client.query<{ t: string; c: string; type: string }>(
      `SELECT table_name AS t, column_name AS c, data_type AS type
         FROM information_schema.columns
        WHERE table_schema = 'public' AND data_type IN ('text', 'jsonb')`,
    );
    await client.query('BEGIN');
    for (const { t, c, type } of rows) {
      if (SKIPPED_TABLES.has(t)) continue;
      for (const [pattern, replacement] of REPLACEMENTS) {
        const value = `regexp_replace("${c}"::text, $1, $2, 'gi')`;
        await client.query(
          `UPDATE "${t}" SET "${c}" = ${type === 'jsonb' ? `${value}::jsonb` : value}
            WHERE "${c}"::text ~* $1`,
          [pattern, replacement],
        );
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

/** The line page of the generated draft on `row`. */
async function draftPath(row: string): Promise<string> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    const { rows } = await client.query<{ v: string; r: string; f: string }>(
      `SELECT origin ->> 'vertical' AS v, origin ->> 'row' AS r, origin ->> 'form' AS f
         FROM generated_promotions WHERE origin ->> 'row' = $1
        ORDER BY created_at DESC LIMIT 1`,
      [row],
    );
    const found = rows[0];
    if (found === undefined) throw new Error(`no draft on ${row}`);
    return `/compare/${found.v}/${found.r}/${found.f}?tab=draft`;
  } finally {
    await client.end();
  }
}

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, visible: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 40; i++) {
    await action().catch(() => undefined);
    if (await visible()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the page did not react');
}

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${OUT}${name}.png` });
  console.log(`wrote ${OUT}${name}.png`);
}

async function main(): Promise<void> {
  await prepareE2eDatabase();
  await seedState('default');
  await generateBatch(3);
  await anonymise();
  // The tournament line: its prizes are stated, so the calculator prices your draft and both
  // competitors. The free spins draft has no wagering yet, so the chat can set it.
  const tournament = await draftPath('ranked_competition');
  const draft = await draftPath('deposit_offer');
  mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({
    // Wide enough for the comparison table's four promotion columns.
    viewport: { width: 1680, height: 1000 },
    deviceScaleFactor: 2,
  });
  try {
    await page.goto(`${BASE}/sign-in`);
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.waitForURL(/\/dashboard$/);

    await page.goto(`${BASE}/compare`);
    await shot(page, 'compare');

    await page.goto(`${BASE}${tournament}`);
    await until(
      () => page.getByTestId('calculator-open').click({ timeout: 1_000 }),
      () => page.getByTestId('calculator-table').isVisible(),
    );
    const players = page.getByTestId('calculator-players');
    if ((await players.count()) > 0) await players.fill('1000');
    await page.getByTestId('calculator-table').scrollIntoViewIfNeeded();
    await shot(page, 'calculator');

    await page.goto(`${BASE}${draft}`);
    const input = page.getByTestId('chat-input');
    await until(
      () => input.fill('make wagering 30x', { timeout: 1_000 }),
      () => page.getByTestId('send').isEnabled(),
    );
    await page.getByTestId('send').click();
    await page
      .getByTestId('messages')
      .locator('li[data-role="assistant"]')
      .first()
      .waitFor({ timeout: 30_000 });
    await shot(page, 'chat');
  } finally {
    await browser.close();
  }
}

await main();
