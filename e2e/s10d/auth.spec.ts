/// <reference lib="dom" />
import { type Page, expect, test } from '@playwright/test';
import { deleteAllSessions, resetOnboardingDatabase } from './db.ts';

/**
 * S10d — sign-up, log-in, log-out and the access gate (spec §5.1, §5.6, §6.2). Runs in the
 * `onboarding` project against its own server and database (port 3101, betpromo_e2e_onboarding),
 * which starts empty: no account, so sign-up is open, and no workspace.
 *
 * The tests build on each other (the account made by the sign-up test is used by the rest), so
 * they run in order.
 */
test.describe.configure({ mode: 'serial' });

/** Onboarding, before or after the wizard writes its first step into the address. */
const ONBOARDING = /\/onboarding(\?step=1)?$/;

const EMAIL = 'owner@betpromo.test';
// A test account on a local test database only.
const PASSWORD = 'onboarding-e2e-1';

test.beforeAll(async () => {
  await resetOnboardingDatabase();
});

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
async function until(action: () => Promise<void>, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 15_000 });
}

async function fillSignUp(page: Page, password: string): Promise<void> {
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password', { exact: true }).fill(password);
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  // No workspace yet, so a logged-in user lands on onboarding.
  await expect(page).toHaveURL(ONBOARDING);
}

async function sessionCookie(page: Page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === 'bp_session');
}

test('without a session an app route goes to /sign-in', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
});

test('sign-up refuses a 9-character password', async ({ page }) => {
  await page.goto('/sign-up');
  await fillSignUp(page, '123456789');
  // The input's own minLength would stop the browser first; this checks the server's rule.
  await page.locator('form').evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
  });
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-up$/);
  expect(await sessionCookie(page)).toBeUndefined();
});

test('sign-up lands on /onboarding with an httpOnly, SameSite=Lax session cookie', async ({
  page,
}) => {
  await page.goto('/sign-up');
  await fillSignUp(page, PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(ONBOARDING);
  const cookie = await sessionCookie(page);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
});

test('once an account exists, another browser sees sign-up closed', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext(baseURL === undefined ? {} : { baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/sign-up');
    await expect(page.getByText('This installation already has an account.')).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('a wrong password says "Email or password is wrong."', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Email or password is wrong.')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(await sessionCookie(page)).toBeUndefined();
});

test('log-out goes to /sign-in, removes the cookie, and the app is closed again', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/extension');
  const logOut = page.getByRole('menuitem', { name: 'Log out' });
  await until(
    () => page.getByRole('button', { name: 'Account' }).click(),
    () => expect(logOut).toBeVisible({ timeout: 1000 }),
  );
  await logOut.click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(await sessionCookie(page)).toBeUndefined();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('with a session and no workspace, /primitives and /extension load', async ({ page }) => {
  await signIn(page);
  await page.goto('/primitives');
  await expect(page).toHaveURL(/\/primitives$/);
  await expect(page.getByTestId('historic-none')).toBeVisible();
  await page.goto('/extension');
  await expect(page).toHaveURL(/\/extension$/);
  await expect(page.getByTestId('extension-state')).toBeVisible();
});

test('with a session and no workspace, /compare goes to /onboarding', async ({ page }) => {
  await signIn(page);
  await page.goto('/compare');
  await expect(page).toHaveURL(ONBOARDING);
});

test('with a session and no workspace, a sidebar link to /compare goes to /onboarding', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/extension');
  // A client-side navigation: the (app) layout does not re-render, so the proxy must decide.
  await until(
    () => page.getByRole('navigation').getByRole('link', { name: 'Compare' }).click(),
    () => expect(page).toHaveURL(ONBOARDING, { timeout: 2000 }),
  );
});

test('a cookie whose session is gone ends on the sign-in form, without a loop', async ({
  page,
}) => {
  await signIn(page);
  await deleteAllSessions();
  expect(await sessionCookie(page)).toBeDefined();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
});
