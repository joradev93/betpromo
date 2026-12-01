/// <reference lib="dom" />
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type Cookie, type Page, expect, test } from '@playwright/test';
import {
  BACK,
  CHOOSE_FILES,
  COMPANY_LABEL,
  COMPETITOR_URL_LABEL,
  CONTINUE,
  CREATE_CTA,
  CREATED_TITLE,
  CREATING_TITLE,
  DO_LATER,
  DRAFT_NOTE,
  DUPLICATE_COMPETITOR,
  EDIT,
  EXTENSION_CONNECTED,
  GO_TO_SCAN,
  LATER_LINE,
  NEW_SITE,
  PROFILE_TITLE,
  PROMOTIONS_URL_LABEL,
  READY_TO_SCAN,
  REGION_LABEL,
  REMOVE,
  REVIEW_TITLE,
  WEBSITE_YES,
  stepLabel,
  usedLine,
} from '../../apps/web/src/app/(onboarding)/onboarding/copy.ts';
import { defaultCompetitorLimit } from '../../apps/web/src/data/config.ts';
import { DRAFT_KEY, type OnboardingDraft } from '../../apps/web/src/onboarding/draft.ts';
import { productsLine } from '../../apps/web/src/onboarding/products-line.ts';
import {
  MAX_BODY_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  TOO_LARGE_MESSAGE,
} from '../../apps/web/src/uploads/limits.ts';
import { installExtensionDouble, setInstalled } from '../support/extension-double.ts';
import {
  ONBOARDING_UPLOADS,
  projectRowCounts,
  resetOnboardingDatabase,
  withOnboardingDatabase,
} from './db.ts';
import { seedManifest } from './seed.ts';
import { OWNER, expectNoForbiddenClaims, signUpOwner, useSession } from './session.ts';

/**
 * S10d — the onboarding wizard (spec §5.2, §5.5, §8) on its own server and database (port 3101,
 * betpromo_e2e_onboarding). The file resets that database, learns one site (vbet.am, for the
 * "ready to scan" chip) and signs the owner up once; every test starts from that session with an
 * empty localStorage. The last test creates the project, so the tests run in order.
 */
test.describe.configure({ mode: 'serial' });

/** The keys of `OnboardingDraft`, as spec §5.2 lists them. */
const DRAFT_KEYS = [
  'version',
  'savedAt',
  'step',
  // The furthest step reached (a number; commit 2352075, onboarding fixes).
  'reached',
  'company',
  'region',
  'licences',
  'products',
  'hasWebsite',
  'promotionsUrl',
  'files',
  'competitors',
  'extensionLater',
];

const LEARNED_URL = 'https://www.vbet.am/hy/promotions/all';
const NEW_URL = 'https://newsite.example/promotions';
const DOCUMENT_TEXT = 'Welcome bonus: 100% up to 200 GBP. Wagering 10x the bonus.';

let session: Cookie[] = [];

test.beforeAll(async ({ browser }) => {
  await resetOnboardingDatabase();
  await seedManifest('vbet.am');
  session = await signUpOwner(browser);
});

test.beforeEach(async ({ context }) => {
  await useSession(context, session);
});

const company = (page: Page) => page.getByLabel(COMPANY_LABEL);
const region = (page: Page) => page.getByLabel(REGION_LABEL);
const product = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function readDraft(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), DRAFT_KEY);
}

async function storedDraft(page: Page): Promise<OnboardingDraft> {
  const raw = await readDraft(page);
  expect(raw).not.toBeNull();
  return JSON.parse(raw ?? '') as OnboardingDraft;
}

/** A draft with a complete step 1, as the wizard saves it. */
function profileDraft(step: OnboardingDraft['step']): OnboardingDraft {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    step,
    company: 'Draft Casino',
    region: 'United Kingdom',
    licences: ['UKGC'],
    products: ['casino'],
    files: [],
    competitors: [],
  };
}

/** Puts a draft in localStorage, then opens `path`. */
async function openWithDraft(page: Page, draft: OnboardingDraft, path: string): Promise<void> {
  await page.goto('/onboarding?step=1');
  await expect(company(page)).toBeVisible();
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [
    DRAFT_KEY,
    JSON.stringify(draft),
  ] as const);
  await page.goto(path);
}

/** Every string anywhere in a parsed JSON value. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

const textFile = (name: string, text = DOCUMENT_TEXT) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
});

async function upload(page: Page, files: ReturnType<typeof textFile>[]): Promise<void> {
  await page.locator('#setup-files').setInputFiles(files);
}

async function continueTo(page: Page, step: number): Promise<void> {
  await page.getByRole('button', { name: CONTINUE }).click();
  await expect(page).toHaveURL(new RegExp(`/onboarding\\?step=${String(step)}$`));
  await expect(page.getByText(stepLabel(step))).toBeVisible();
}

async function fillProfile(page: Page): Promise<void> {
  await company(page).fill('Northern Lights Casino');
  await region(page).fill('United Kingdom');
  await page.getByRole('button', { name: 'UKGC' }).click();
  await product(page, 'Casino').check();
  await product(page, 'Live casino').check();
}

async function addCompetitor(page: Page, url: string): Promise<void> {
  await page.getByLabel(COMPETITOR_URL_LABEL).fill(url);
  await page.getByLabel(COMPETITOR_URL_LABEL).press('Enter');
}

const chip = (page: Page, domain: string) => page.locator(`li[data-domain="${domain}"]`);

test('empty: without a draft step 1 starts empty and nothing is saved', async ({ page }) => {
  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/onboarding\?step=1$/);
  await expect(page.getByRole('heading', { name: PROFILE_TITLE })).toBeVisible();
  await expect(page.getByText(stepLabel(1))).toBeVisible();
  await expect(company(page)).toHaveValue('');
  await expect(region(page)).toHaveValue('');
  expect(await readDraft(page)).toBeNull();
  await expectNoForbiddenClaims(page);
});

test('the products line follows the selection live', async ({ page }) => {
  await page.goto('/onboarding?step=1');
  const line = page.getByText(productsLine([]));
  await expect(line).toBeVisible();
  for (const label of ['Sports betting', 'Poker', 'Bingo']) {
    await expect(product(page, label)).toBeDisabled();
  }
  await product(page, 'Casino').check();
  await expect(page.getByText(productsLine(['casino']))).toBeVisible();
  await product(page, 'Live casino').check();
  await expect(
    page.getByText('2 product types selected — casino and live casino promotions will be read.'),
  ).toBeVisible();
  await product(page, 'Casino').uncheck();
  await expect(page.getByText(productsLine(['live_casino']))).toBeVisible();
});

test('?step=4 with an empty draft lands on ?step=1', async ({ page }) => {
  await page.goto('/onboarding?step=4');
  await expect(page).toHaveURL(/\/onboarding\?step=1$/);
  await expect(page.getByText(stepLabel(1))).toBeVisible();
});

test('default: the draft survives a closed page, resumes its step and holds only draft fields', async ({
  context,
  page,
}) => {
  await page.goto('/onboarding?step=1');
  await fillProfile(page);
  await continueTo(page, 2);
  await page.getByLabel(WEBSITE_YES).check();
  await page.getByLabel(PROMOTIONS_URL_LABEL).fill('operator.example/promotions');
  await page.getByLabel(PROMOTIONS_URL_LABEL).blur();
  await upload(page, [textFile('welcome.txt')]);
  await expect(page.getByText('welcome.txt')).toBeVisible();
  await continueTo(page, 3);
  await addCompetitor(page, NEW_URL);
  await expect(chip(page, 'newsite.example')).toBeVisible();
  await page.close();

  const again = await context.newPage();
  // No ?step=: the restored draft opens at its saved step.
  await again.goto('/onboarding');
  await expect(again).toHaveURL(/\/onboarding\?step=3$/);
  await expect(chip(again, 'newsite.example')).toBeVisible();
  await again.getByRole('button', { name: BACK }).click();
  await expect(again).toHaveURL(/\/onboarding\?step=2$/);
  await expect(again.getByLabel(PROMOTIONS_URL_LABEL)).toHaveValue(
    'https://operator.example/promotions',
  );
  await expect(again.getByText('welcome.txt')).toBeVisible();
  await again.getByRole('button', { name: BACK }).click();
  await expect(company(again)).toHaveValue('Northern Lights Casino');
  await expect(region(again)).toHaveValue('United Kingdom');
  await expect(product(again, 'Live casino')).toBeChecked();

  // The stored object itself: only the draft's keys, no credential, no file contents.
  const raw = (await readDraft(again)) ?? '';
  const draft = JSON.parse(raw) as Record<string, unknown>;
  for (const key of Object.keys(draft)) expect(DRAFT_KEYS).toContain(key);
  expect(strings(draft)).not.toContain(OWNER.password);
  const cookie = (await context.cookies()).find((c) => c.name === 'bp_session');
  expect(cookie?.value.length).toBeGreaterThan(0);
  expect(raw).not.toContain(cookie?.value ?? 'no session cookie');
  expect(raw).not.toContain(DOCUMENT_TEXT);
  const files = draft['files'] as Record<string, unknown>[];
  expect(files).toHaveLength(1);
  for (const file of files) expect(Object.keys(file).sort()).toEqual(['id', 'name', 'size']);
  expect(draft['competitors']).toEqual([{ url: NEW_URL, domain: 'newsite.example' }]);
});

test('the draft is discarded 3 days after it was saved', async ({ page }) => {
  await page.clock.install();
  await page.goto('/onboarding?step=1');
  await company(page).fill('Expiring Casino');
  await expect.poll(async () => (await readDraft(page)) !== null).toBe(true);
  await page.reload();
  await expect(company(page)).toHaveValue('Expiring Casino');

  await page.clock.fastForward(3 * 86_400_000 + 60_000);
  await page.reload();
  await expect(page.getByText(stepLabel(1))).toBeVisible();
  await expect(company(page)).toHaveValue('');
  expect(await readDraft(page)).toBeNull();
});

test('step 3: a learned domain is "ready to scan", another is a "new site"', async ({ page }) => {
  const limit = defaultCompetitorLimit();
  await openWithDraft(page, profileDraft(3), '/onboarding?step=3');
  await expect(page.getByText(usedLine(0, limit))).toBeVisible();
  await addCompetitor(page, LEARNED_URL);
  await expect(chip(page, 'vbet.am')).toContainText(READY_TO_SCAN);
  await addCompetitor(page, 'NewSite.example/promotions');
  await expect(chip(page, 'newsite.example')).toContainText(NEW_SITE);
  await expect(chip(page, 'vbet.am')).not.toContainText(NEW_SITE);
  await expect(page.getByText(usedLine(2, limit))).toBeVisible();
  // The same site again, typed another way, is refused.
  await addCompetitor(page, 'https://VBET.am/');
  await expect(page.getByText(DUPLICATE_COMPETITOR)).toBeVisible();
  await expect(page.getByText(usedLine(2, limit))).toBeVisible();
  await expectNoForbiddenClaims(page);
});

test('step 4 flips to connected without a reload when the extension appears', async ({ page }) => {
  await installExtensionDouble(page, { installed: false, runs: {} });
  // Step 4 opens only once a competitor is added (step 3 blocks; commit 2352075).
  await openWithDraft(
    page,
    { ...profileDraft(4), competitors: [{ url: NEW_URL, domain: 'newsite.example' }] },
    '/onboarding?step=4',
  );
  const panel = page.getByTestId('onboarding-extension');
  await expect(panel).toHaveAttribute('data-state', 'missing');
  await expect(page.getByText(LATER_LINE)).toBeVisible();
  await expectNoForbiddenClaims(page);
  await setInstalled(page, true);
  await expect(panel).toHaveAttribute('data-state', 'connected');
  await expect(page.getByText(EXTENSION_CONNECTED)).toBeVisible();
  await expect(page.getByText(LATER_LINE)).toHaveCount(0);
  await expectNoForbiddenClaims(page);
});

test('step 2: a refused upload is shown and not kept; a removed file leaves list, draft and staging', async ({
  page,
}) => {
  await openWithDraft(page, profileDraft(2), '/onboarding?step=2');
  await expect(page.getByText(CHOOSE_FILES)).toBeVisible();

  const refused = page.waitForResponse((r) => r.url().endsWith('/api/onboarding/files'));
  await upload(page, [
    { name: 'promotions.pdf', mimeType: 'application/pdf', buffer: Buffer.from(DOCUMENT_TEXT) },
  ]);
  const response = await refused;
  expect(response.status()).toBe(422);
  const { error } = (await response.json()) as { error: string };
  const alert = page.getByRole('alert').filter({ hasText: 'promotions.pdf' });
  await expect(alert).toContainText(error);
  expect((await storedDraft(page)).files).toEqual([]);

  await upload(page, [textFile('kept.txt')]);
  const row = page.getByRole('listitem').filter({ hasText: 'kept.txt' });
  // A file under 1 KB shows its size in bytes.
  await expect(row).toContainText(`${String(Buffer.byteLength(DOCUMENT_TEXT))} B`);
  const [file] = (await storedDraft(page)).files;
  expect(file?.name).toBe('kept.txt');
  const staged = join(ONBOARDING_UPLOADS, 'staging', file?.id ?? 'missing');
  expect(existsSync(staged)).toBe(true);

  const removed = page.waitForResponse((r) => r.request().method() === 'DELETE');
  await page.getByRole('button', { name: `${REMOVE} kept.txt` }).click();
  expect((await removed).status()).toBe(204);
  await expect(row).toHaveCount(0);
  expect((await storedDraft(page)).files).toEqual([]);
  expect(existsSync(staged)).toBe(false);
  await expectNoForbiddenClaims(page);
});

test('step 2: Continue waits for an upload in flight', async ({ page }) => {
  await openWithDraft(page, profileDraft(2), '/onboarding?step=2');
  await expect(page.getByText(CHOOSE_FILES)).toBeVisible();
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/onboarding/files', async (route) => {
    await held;
    await route.continue();
  });
  await upload(page, [textFile('slow.txt')]);
  const next = page.getByRole('button', { name: CONTINUE });
  await expect(next).toBeDisabled();
  release();
  await expect(page.getByRole('listitem').filter({ hasText: 'slow.txt' })).toBeVisible();
  await expect(next).toBeEnabled();
  expect((await storedDraft(page)).files.map((f) => f.name)).toEqual(['slow.txt']);
});

test('step 2: with five files the picker is disabled', async ({ page }) => {
  await openWithDraft(page, profileDraft(2), '/onboarding?step=2');
  await upload(
    page,
    Array.from({ length: MAX_UPLOAD_FILES }, (_, i) => textFile(`file-${String(i + 1)}.txt`)),
  );
  for (let i = 1; i <= MAX_UPLOAD_FILES; i += 1) {
    await expect(page.getByText(`file-${String(i)}.txt`)).toBeVisible();
  }
  await expect(page.locator('#setup-files')).toBeDisabled();
  await expect.poll(async () => (await storedDraft(page)).files.length).toBe(MAX_UPLOAD_FILES);
});

test('the upload endpoint: 401 without a session, 413 when too large, 422 on a mismatch, 400 on a bad id', async ({
  page,
  playwright,
  baseURL,
}) => {
  const anonymous = await playwright.request.newContext(baseURL === undefined ? {} : { baseURL });
  try {
    const signedOut = await anonymous.post('/api/onboarding/files', {
      multipart: { file: textFile('a.txt') },
      maxRedirects: 0,
    });
    expect(signedOut.status()).toBe(401);
    expect(await signedOut.json()).toEqual({ error: 'Not signed in.' });
  } finally {
    await anonymous.dispose();
  }

  // `page.request` carries the session cookie.
  const overBody = await page.request.post('/api/onboarding/files', {
    multipart: { file: textFile('huge.txt', 'a'.repeat(MAX_BODY_BYTES + 512 * 1024)) },
  });
  expect(overBody.status()).toBe(413);
  expect(await overBody.json()).toEqual({ error: TOO_LARGE_MESSAGE });

  // Over the file limit, under the body limit: refused for its size, not as "no file".
  const overFile = await page.request.post('/api/onboarding/files', {
    multipart: { file: textFile('large.txt', 'a'.repeat(MAX_UPLOAD_BYTES + 512 * 1024)) },
  });
  expect(overFile.status()).toBe(413);
  expect(await overFile.json()).toEqual({ error: TOO_LARGE_MESSAGE });

  const mismatch = await page.request.post('/api/onboarding/files', {
    multipart: {
      file: {
        name: 'offer.docx',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(DOCUMENT_TEXT),
      },
    },
  });
  expect(mismatch.status()).toBe(422);

  const badId = await page.request.delete('/api/onboarding/files/not-a-file-id');
  expect(badId.status()).toBe(400);
});

test('nothing is written before create; one create (even double-clicked) writes the project', async ({
  page,
}) => {
  await installExtensionDouble(page, { installed: false, runs: {} });
  const empty = {
    workspace: 0,
    own_sources: 0,
    scan_targets: 0,
    competitor_learning: 0,
    scan_jobs: 0,
  };
  await page.goto('/onboarding?step=1');
  await fillProfile(page);
  await expectNoForbiddenClaims(page);
  await continueTo(page, 2);
  await page.getByLabel(WEBSITE_YES).check();
  await page.getByLabel(PROMOTIONS_URL_LABEL).fill('https://operator.example/promotions');
  await upload(page, [textFile('own-offers.txt')]);
  await expect(page.getByText('own-offers.txt')).toBeVisible();
  await expectNoForbiddenClaims(page);
  await continueTo(page, 3);
  await addCompetitor(page, LEARNED_URL);
  await addCompetitor(page, NEW_URL);
  await expect(chip(page, 'vbet.am')).toContainText(READY_TO_SCAN);
  await expect(chip(page, 'newsite.example')).toContainText(NEW_SITE);
  await expectNoForbiddenClaims(page);
  await continueTo(page, 4);
  await expect(page.getByTestId('onboarding-extension')).toHaveAttribute('data-state', 'missing');
  await expectNoForbiddenClaims(page);
  expect(await projectRowCounts()).toEqual(empty);

  await page.getByRole('button', { name: DO_LATER }).click();
  await expect(page).toHaveURL(/\/onboarding\?step=5$/);
  await expect(page.getByRole('heading', { name: REVIEW_TITLE })).toBeVisible();
  await expect(page.getByText(DRAFT_NOTE)).toBeVisible();
  await expect(page.getByText('Northern Lights Casino')).toBeVisible();
  await expectNoForbiddenClaims(page);
  expect(await projectRowCounts()).toEqual(empty);

  // Hold the create request until the button has been seen disabled.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === '/onboarding',
    async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    },
  );
  const cta = page.getByRole('button', { name: CREATE_CTA });
  await cta.dblclick();
  await expect(cta).toBeDisabled();
  // While create runs the operator stays on step 5: Back is disabled, Edit is not a link, and the
  // draft (cleared before the request) is not written back.
  await expect(page.getByRole('button', { name: BACK })).toBeDisabled();
  await expect(page.getByRole('link', { name: new RegExp(`^${EDIT}`) })).toHaveCount(0);
  await page.getByLabel(`${EDIT} competitors`).click({ force: true });
  await expect(page).toHaveURL(/\/onboarding\?step=5$/);
  expect(await readDraft(page)).toBeNull();
  // The create screen covers the wizard while the request is held, and lists only real work.
  const progress = page.getByTestId('create-progress');
  await expect(progress).toHaveAttribute('data-phase', 'working');
  // The title is a live region (role status, commit 2352075), so it is found by that role.
  await expect(progress.getByRole('status')).toHaveText(CREATING_TITLE);
  // Each line starts with its state for screen readers (commit 2352075); none is ticked while
  // the request is held: the transaction saves all of them or none.
  await expect(progress.getByRole('listitem')).toContainText([
    'Saving your company profile',
    'Saving your sources',
    'Adding 2 competitors',
    'Preparing your first scan',
  ]);
  await expect(progress.getByRole('listitem')).toHaveCount(4);
  for (const line of await progress.getByRole('listitem').all()) {
    await expect(line).toHaveAttribute('data-done', 'false');
    await expect(line).not.toContainText('Done');
  }
  release();

  await expect(progress).toHaveAttribute('data-phase', 'done', { timeout: 10_000 });
  await expect(progress.getByRole('status')).toHaveText(CREATED_TITLE);
  await expectNoForbiddenClaims(page);
  await progress.getByRole('button', { name: GO_TO_SCAN }).click();
  await expect(page).toHaveURL(/\/scan$/);
  expect(await projectRowCounts()).toEqual({
    workspace: 1,
    own_sources: 2,
    scan_targets: 2,
    competitor_learning: 2,
    scan_jobs: 0,
  });
  expect(await readDraft(page)).toBeNull();
  const learning = await withOnboardingDatabase(async (client) => {
    const { rows } = await client.query<{ domain: string; url: string }>(
      `SELECT t.domain, l.url FROM scan_targets t
         JOIN competitor_learning l ON l.competitor_id = t.competitor_id ORDER BY t.domain`,
    );
    return rows;
  });
  expect(learning).toEqual([
    { domain: 'newsite.example', url: NEW_URL },
    { domain: 'vbet.am', url: LEARNED_URL },
  ]);

  // With a project, onboarding is closed.
  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/dashboard$/);
});
