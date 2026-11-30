/// <reference lib="dom" />
// page.evaluate callbacks run in the browser.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, test as base, chromium, expect } from '@playwright/test';
import pg from 'pg';
// The web server under test stores manifests in the e2e database (playwright.config.ts).
import { e2eDatabaseUrl } from '../../db/e2e.ts';
import { loadManifest } from '../../packages/manifest/src/store.ts';

/**
 * S07, "Tests owed": the extension loads, detects itself to the app, and reports a manifest for a
 * fixture page served locally (e2e/extension/site, structure only). Runs in Chromium with the
 * unpacked build of `pnpm extension:build` (docs/distribution.md §2).
 */
const DIST = fileURLToPath(new URL('../../apps/extension/dist', import.meta.url));
const EXTENSION_ID = 'cdojlkamdiiglgiphkdcfdepddabhcgi';
const SITE = 'http://127.0.0.1:4100';

type Cookies = Parameters<BrowserContext['addCookies']>[0];

/** The session saved by e2e/auth.setup.ts: a persistent context does not apply `storageState`. */
async function sessionCookies(
  storageState: string | { readonly cookies: Cookies } | undefined,
): Promise<Cookies> {
  if (storageState === undefined) throw new Error('the extension project needs storageState');
  if (typeof storageState !== 'string') return storageState.cookies;
  return (JSON.parse(await readFile(storageState, 'utf8')) as { cookies: Cookies }).cookies;
}

const test = base.extend<{ context: BrowserContext }>({
  context: async ({ storageState }, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1280, height: 800 },
      colorScheme: 'dark',
      args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
    });
    await context.addCookies(await sessionCookies(storageState));
    await use(context);
    await context.close();
  },
});

type Status = { type: string; state?: string; reason?: string; log?: string[] };

async function recon(context: BrowserContext, url: string): Promise<Status> {
  const page = await context.newPage();
  await page.goto('http://localhost:3100/extension');
  await expect(page.getByTestId('extension-state')).toHaveAttribute('data-state', 'installed', {
    timeout: 15_000,
  });
  const send = (message: unknown): Promise<Status> =>
    page.evaluate(
      ([id, m]) =>
        new Promise<Status>((resolve) => {
          const runtime = (
            window as unknown as {
              chrome: {
                runtime: { sendMessage: (i: string, m: unknown, cb: (r: Status) => void) => void };
              };
            }
          ).chrome.runtime;
          runtime.sendMessage(id as string, m, resolve);
        }),
      [EXTENSION_ID, message] as const,
    );
  const started = (await send({
    type: 'recon',
    url,
    products: ['casino'],
    app_origin: 'http://localhost:3100',
  })) as Status & { run_id: string };
  expect(started.type).toBe('recon_started');
  let status: Status = { type: 'recon_status', state: 'running' };
  await expect(async () => {
    status = await send({ type: 'recon_status', run_id: started.run_id });
    expect(status.state).not.toBe('running');
  }).toPass({ timeout: 60_000, intervals: [1000] });
  await page.close();
  return status;
}

async function stored() {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    return await loadManifest(client, '127.0.0.1');
  } finally {
    await client.end();
  }
}

/** Each test learns the local site from scratch: a stored wider scope would refuse it (D15). */
async function forget(): Promise<void> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    await client.query('DELETE FROM site_manifests WHERE domain = $1', ['127.0.0.1']);
  } finally {
    await client.end();
  }
}

test.describe('S07 extension', () => {
  test.describe.configure({ mode: 'serial' });
  test.beforeEach(forget);

  test('loads and detects itself to the app', async ({ context }) => {
    const page = await context.newPage();
    await page.goto('http://localhost:3100/extension');
    const state = page.getByTestId('extension-state');
    await expect(state).toHaveAttribute('data-state', 'installed', { timeout: 15_000 });
    await expect(state).toContainText('Extension installed, version');
  });

  test('learns a server-rendered list and reports its manifest to the app', async ({ context }) => {
    const status = await recon(context, `${SITE}/promotions.html`);
    expect(status, JSON.stringify(status)).toMatchObject({ state: 'done' });
    const m = await stored();
    expect(m?.lists).toHaveLength(1);
    expect(m?.lists[0]).toMatchObject({
      tier: 'ssr',
      observed_count: 3,
      items: { kind: 'html_links' },
      item: { fetch: { tier: 'ssr' } },
    });
    expect(m?.log).toContain('Found 3 promotions');
  });

  test('starts a reconnaissance from the /extension form and shows its log', async ({
    context,
  }) => {
    const page = await context.newPage();
    await page.goto('http://localhost:3100/extension');
    await expect(page.getByTestId('extension-state')).toHaveAttribute('data-state', 'installed', {
      timeout: 15_000,
    });
    await page.getByLabel('Promotions page address').fill(`${SITE}/promotions.html`);
    await page.getByRole('button', { name: 'Learn this site' }).click();
    const run = page.getByTestId('recon-run');
    await expect(run).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
    await expect(run).toContainText('Found 3 promotions');
  });

  test('learns a client-rendered list from its data feed', async ({ context }) => {
    const status = await recon(context, `${SITE}/spa.html`);
    expect(status, JSON.stringify(status)).toMatchObject({ state: 'done' });
    const m = await stored();
    expect(m?.lists[0]).toMatchObject({
      tier: 'endpoint',
      observed_count: 3,
      request: { method: 'POST', url: `${SITE}/api/promotions` },
      items: { kind: 'json', list_at: 'items', key_at: 'url' },
    });
  });
});
