import { defineConfig, devices } from '@playwright/test';
import { e2eDatabaseUrl } from './db/e2e.ts';

/**
 * End-to-end tests. Screens arrive from S10a; the suite must then cover
 * four states (default, loading, empty, first-run) for all 19 screens.
 *
 * @playwright/test is pinned to the version whose browser revisions are already
 * installed on this machine. Browsers are never re-downloaded: set
 * PLAYWRIGHT_BROWSERS_PATH to point at an existing install if it is not in the
 * default cache location. `pnpm check:browsers` confirms they are present.
 */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  fullyParallel: true,
  reporter: 'list',
  // The web app, built and served as in production (apps/web). Next telemetry is off.
  webServer: [
    {
      command: 'pnpm --filter @betpromo/web build && pnpm --filter @betpromo/web start',
      url: 'http://localhost:3100/primitives',
      reuseExistingServer: false,
      timeout: 240_000,
      // S07: the extension e2e posts manifests for the local site at 127.0.0.1 (review I7).
      // The app layout reads the workspace, so the web server needs the e2e database (S10b).
      env: { BETPROMO_ALLOW_LOCAL_SITES: '1', DATABASE_URL: e2eDatabaseUrl() },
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
    { name: 'chromium', testIgnore: /extension\//, use: { ...devices['Desktop Chrome'] } },
    // S07: Chromium with the unpacked extension (apps/extension/dist; run `pnpm extension:build`).
    { name: 'extension', testMatch: /extension\/.*\.spec\.ts/ },
  ],
});
