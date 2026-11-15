import { defineConfig, devices } from '@playwright/test';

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
  webServer: {
    command: 'pnpm --filter @betpromo/web build && pnpm --filter @betpromo/web start',
    url: 'http://localhost:3100/primitives',
    reuseExistingServer: false,
    timeout: 240_000,
  },
  use: {
    baseURL: 'http://localhost:3100',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'dark',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
