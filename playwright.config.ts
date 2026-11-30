import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { E2E_ONBOARDING_DATABASE, e2eDatabaseUrl } from './db/e2e.ts';
import { ONBOARDING_UPLOADS } from './e2e/s10d/db.ts';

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
 */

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
      env: { BETPROMO_ALLOW_LOCAL_SITES: '1', DATABASE_URL: e2eDatabaseUrl() },
    },
    {
      // S10d: the same build on its own database, which starts with no account and no workspace.
      command: 'pnpm --filter @betpromo/web exec next start -p 3101',
      url: 'http://localhost:3101/sign-in',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NEXT_TELEMETRY_DISABLED: '1',
        DATABASE_URL: e2eDatabaseUrl(E2E_ONBOARDING_DATABASE),
        BETPROMO_UPLOADS_DIR: ONBOARDING_UPLOADS,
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
      testIgnore: /(extension|s10d)\//,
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
  ],
});
