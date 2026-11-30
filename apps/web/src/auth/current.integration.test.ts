import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { signUp } from './accounts.ts';
import { landingFor } from './current.ts';
import { createSession, tokenHash } from './session.ts';

let client: pg.Client;
let drop: () => Promise<void>;
const now = new Date('2026-12-01T10:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10d_current'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query('TRUNCATE users CASCADE');
  await client.query('DELETE FROM workspace');
});

async function loggedIn(): Promise<string> {
  const result = await signUp(
    client,
    { email: 'jora@example.com', password: 'a long password', confirm: 'a long password' },
    now,
  );
  if (!result.ok) throw new Error('sign-up failed');
  return (await createSession(client, result.userId, now)).token;
}

describe('landingFor', () => {
  it('sends a logged-in user without a workspace to /onboarding', async () => {
    expect(await landingFor(client, await loggedIn(), now)).toBe('/onboarding');
  });

  it('sends a logged-in user with a workspace to /dashboard', async () => {
    const token = await loggedIn();
    await client.query(
      `INSERT INTO workspace (name, products, jurisdictions, created_at)
       VALUES ('Acme', '["casino"]', '["UKGC"]', $1)`,
      [now],
    );
    expect(await landingFor(client, token, now)).toBe('/dashboard');
  });

  it('does not redirect without a cookie', async () => {
    expect(await landingFor(client, undefined, now)).toBeUndefined();
  });

  it('does not redirect a stale cookie whose session row is gone (no redirect loop)', async () => {
    const token = await loggedIn();
    await client.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
    expect(await landingFor(client, token, now)).toBeUndefined();
  });

  it('does not redirect an expired session', async () => {
    const token = await loggedIn();
    expect(await landingFor(client, token, new Date(now.getTime() + 31 * DAY_MS))).toBeUndefined();
  });
});
