import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { E2E_ONBOARDING_DATABASE, E2E_SCAN_DATABASE, e2eDatabaseUrl } from './db/e2e.ts';
import { ONBOARDING_UPLOADS } from './e2e/s10d/db.ts';
import {
  LIMITS_ENV,
  SCAN_BASE_URL,
  SCAN_PORT,
  SCAN_UPLOADS,
  WORKER_CONTROL_PORT,
  WORKER_CONTROL_URL,
} from './e2e/s10f/server.ts';

/**
 * End-to-end tests. Screens arrive from S10a; the suite must then cover
 * four states (default, loading, empty, first-run) for all 19 screens.
 *
 * @playwright/test is pinned to the version whose browser revisions are already
 * installed on this machine. Browsers are never re-downloaded: set
 * PLAYWRIGHT_BROWSERS_PATH to point at an existing install if it is not in the
 * default cache location. `pnpm check:browsers` confirms they are present.
 *
 * S10d: every app screen needs a session. The `setup` project logs in once on the main server
 * (e2e/auth.setup.ts) and `chromium` and `extension` start from the saved state. The S10d suite
 * (`onboarding`) needs an empty account table instead, so it has its own server and database.
 *
 * S10f: the manual scan suite (`scan`) has its own server and database too, and a test-only scan
 * worker (apps/worker/src/test/serve-fake.ts): the real worker loop with a scripted model and a
 * local site, so no test reads a real site or calls the Claude API.
 *
 * S10g: the main server's chat answers with a scripted model (`BETPROMO_E2E_FAKE_CHAT`), so the AI
 * chat suite (e2e/s10h, moved there from e2e/s10g with the line page) and the S10c suites run offline.
 */

/**
 * S10g: the web server copies ANTHROPIC_API_KEY from the root `.env` unless the variable is already
 * set (apps/web/src/lib/root-env.ts). Set empty on every e2e web server, so no test can reach the
 * paid API even if the scripted model were not selected.
 */
const NO_MODEL_KEY = { ANTHROPIC_API_KEY: '' } as const;

/** Written by e2e/auth.setup.ts; git-ignored. */
const AUTH_FILE = fileURLToPath(new URL('./e2e/.auth/user.json', import.meta.url));

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  fullyParallel: true,
  reporter: 'list',
  // Playwright starts these in order, each once the one before answers its URL: the first one
  // builds the web app, and the second one starts that same build on another port.
  webServer: [
    {
      // The web app, built and served as in production (apps/web). Next telemetry is off.
      command: 'pnpm --filter @betpromo/web build && pnpm --filter @betpromo/web start',
      url: 'http://localhost:3100/sign-in',
      reuseExistingServer: false,
      timeout: 240_000,
      // S07: the extension e2e posts manifests for the local site at 127.0.0.1 (review I7).
      // The app layout reads the workspace, so the web server needs the e2e database (S10b).
      // S10g: the chat plays a scripted model (packages/generation/src/agent/fake-model.ts), never
      // a paid call; the chat limits are the defaults, set here so the shell cannot change them.
      env: {
        BETPROMO_ALLOW_LOCAL_SITES: '1',
        DATABASE_URL: e2eDatabaseUrl(),
        ...NO_MODEL_KEY,
        BETPROMO_E2E_FAKE_CHAT: '1',
        BETPROMO_CHAT_DAY_USD: '5',
        BETPROMO_CHAT_MONTH_USD: '50',
      },
    },
    {
      // S10d: the same build on its own database, which starts with no account and no workspace.
      command: 'pnpm --filter @betpromo/web exec next start -p 3101',
      url: 'http://localhost:3101/sign-in',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NEXT_TELEMETRY_DISABLED: '1',
        ...NO_MODEL_KEY,
        DATABASE_URL: e2eDatabaseUrl(E2E_ONBOARDING_DATABASE),
        BETPROMO_UPLOADS_DIR: ONBOARDING_UPLOADS,
      },
    },
    {
      // S10f: the same build on its own database, read by the test-only scan worker below. The
      // scan limits are the defaults, set here so the shell's environment cannot change them.
      command: `pnpm --filter @betpromo/web exec next start -p ${String(SCAN_PORT)}`,
      url: `${SCAN_BASE_URL}/sign-in`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NEXT_TELEMETRY_DISABLED: '1',
        ...NO_MODEL_KEY,
        DATABASE_URL: e2eDatabaseUrl(E2E_SCAN_DATABASE),
        BETPROMO_UPLOADS_DIR: SCAN_UPLOADS,
        ...LIMITS_ENV,
      },
    },
    {
      // S10f: the test-only scan worker on the same database. It never loads .env and refuses any
      // database but betpromo_e2e_scan.
      command: 'pnpm exec tsx apps/worker/src/test/serve-fake.ts',
      url: `${WORKER_CONTROL_URL}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL: e2eDatabaseUrl(E2E_SCAN_DATABASE),
        BETPROMO_UPLOADS_DIR: SCAN_UPLOADS,
        BETPROMO_E2E_CONTROL_PORT: String(WORKER_CONTROL_PORT),
      },
    },
    {
      // S07: a local site for the extension (structure only, no real competitor content).
      command: 'pnpm exec tsx e2e/extension/site-server.ts',
      url: 'http://127.0.0.1:4100/promotions.html',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
  use: {
    baseURL: 'http://localhost:3100',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'dark',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      testIgnore: /(extension|s10d|s10f)\//,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: AUTH_FILE },
    },
    // S07: Chromium with the unpacked extension (apps/extension/dist; run `pnpm extension:build`).
    // Its persistent context takes the saved session cookie from `storageState` itself.
    {
      name: 'extension',
      testMatch: /extension\/.*\.spec\.ts/,
      dependencies: ['setup'],
      use: { storageState: AUTH_FILE },
    },
    // S10d: sign-up, the access gate, onboarding and capture, logged out at the start of every
    // test. Every file resets the one onboarding database and signs up again, so the files run
    // one at a time (`workers: 1`), also under `--repeat-each`.
    {
      name: 'onboarding',
      testMatch: /s10d\/.*\.spec\.ts/,
      workers: 1,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3101' },
    },
    // S10f: the manual scan on `/scan`, on the scan server with the test-only worker. The tests
    // share one database and one worker, so they run one at a time.
    {
      name: 'scan',
      testMatch: /s10f\/.*\.spec\.ts/,
      workers: 1,
      use: { ...devices['Desktop Chrome'], baseURL: SCAN_BASE_URL },
    },
  ],
});
