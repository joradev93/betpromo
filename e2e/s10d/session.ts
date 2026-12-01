/// <reference lib="dom" />
import {
  type Browser,
  type BrowserContext,
  type Cookie,
  type Page,
  expect,
} from '@playwright/test';
import { forbiddenClaimsIn } from '../../apps/web/src/copy/forbidden.ts';

/**
 * Shared steps of the S10d onboarding and capture specs: the owner account they sign up after
 * resetting the onboarding database, the session they reuse in every test, and the checks every
 * screen gets.
 */
export const OWNER = {
  email: 'owner@betpromo.test',
  // A test account on a local test database only.
  password: 'onboarding-e2e-owner',
} as const;

const ONBOARDING_BASE_URL = 'http://localhost:3101';

/**
 * Signs the owner up in a context of its own and returns its cookies (the session). `baseURL` is
 * the server whose database has no account yet: the onboarding server, or the S10f scan server.
 */
export async function signUpOwner(
  browser: Browser,
  baseURL: string = ONBOARDING_BASE_URL,
): Promise<Cookie[]> {
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/sign-up');
    await page.getByLabel('Email').fill(OWNER.email);
    await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
    await page.getByLabel('Confirm password', { exact: true }).fill(OWNER.password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/onboarding/);
    return await context.cookies();
  } finally {
    await context.close();
  }
}

export async function useSession(context: BrowserContext, cookies: Cookie[]): Promise<void> {
  await context.addCookies(cookies);
}

/** Clicks sent before React hydrates are lost; retry until the effect is visible. */
export async function until(
  action: () => Promise<void>,
  check: () => Promise<void>,
): Promise<void> {
  await expect(async () => {
    await action();
    await check();
  }).toPass({ timeout: 15_000 });
}

/** The rendered page promises no timing the product does not keep (spec §7). */
export async function expectNoForbiddenClaims(page: Page): Promise<void> {
  const text = await page.evaluate(() => document.body.innerText);
  expect(text.trim()).not.toBe('');
  expect(forbiddenClaimsIn(text).map(String)).toEqual([]);
}
