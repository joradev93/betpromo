import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ClientBase } from 'pg';
import { loadWorkspace } from '../data/workspace.ts';
import { dbPool } from '../lib/db.ts';
import { SESSION_COOKIE, readSession } from './session.ts';

/** Where a logged-in user starts: onboarding until a workspace exists, then the dashboard. */
export async function landingFor(
  client: ClientBase,
  token: string | undefined,
  now: Date,
): Promise<'/onboarding' | '/dashboard' | undefined> {
  if (token === undefined) return undefined;
  const session = await readSession(client, token, now);
  if (session === undefined) return undefined;
  return (await loadWorkspace(client)) === undefined ? '/onboarding' : '/dashboard';
}

/** The user behind the `bp_session` cookie. Undefined for no cookie, a stale cookie or an expired session. */
export async function currentUser(): Promise<{ userId: string } | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token === undefined) return undefined;
  const client = await dbPool().connect();
  try {
    return await readSession(client, token, new Date());
  } finally {
    client.release();
  }
}

/**
 * For /sign-in and /sign-up: a user with a real session goes on to the app. A cookie whose session
 * row is gone or expired does not redirect, so the page shows its form (no loop after a password reset).
 */
export async function redirectIfLoggedIn(): Promise<void> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const client = await dbPool().connect();
  let target;
  try {
    target = await landingFor(client, token, new Date());
  } finally {
    client.release();
  }
  if (target !== undefined) redirect(target);
}

export async function hasUsers(): Promise<boolean> {
  const client = await dbPool().connect();
  try {
    const { rows } = await client.query('SELECT 1 FROM users LIMIT 1');
    return rows.length > 0;
  } finally {
    client.release();
  }
}
