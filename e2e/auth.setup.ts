import { fileURLToPath } from 'node:url';
import { expect, test as setup } from '@playwright/test';
import pg from 'pg';
import { e2eDatabaseUrl } from '../db/e2e.ts';

/**
 * S10d: every app screen needs a session. Before the `chromium` and `extension` projects run, this
 * logs in once as the e2e operator on the main web server (port 3100, `betpromo_e2e`) and saves
 * the browser state they start from. The first run on a fresh database signs the account up;
 * later runs log in to it. The S10b seed never truncates `users`, so the account survives it.
 */
const AUTH_FILE = fileURLToPath(new URL('.auth/user.json', import.meta.url));
const EMAIL = 'e2e@betpromo.test';
// A test account on a local test database only.
const PASSWORD = 'e2e-operator-password';

async function hasAccount(): Promise<boolean> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT 1 FROM users LIMIT 1');
    return rows.length > 0;
  } finally {
    await client.end();
  }
}

setup('log in as the e2e operator', async ({ page }) => {
  if (await hasAccount()) {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
  } else {
    await page.goto('/sign-up');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
  }
  // Onboarding while no workspace exists, the dashboard once one does. Stuck on /sign-in means
  // betpromo_e2e holds an account other than this one (see e2e/README.md).
  await expect(page).toHaveURL(/\/(onboarding(\?step=1)?|dashboard)$/);
  await page.context().storageState({ path: AUTH_FILE });
});
