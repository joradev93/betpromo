import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseUrl } from '../../../../db/config.ts';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { logIn, setPassword, signUp } from './accounts.ts';
import { SESSION_DAYS, createSession, deleteSession, readSession, tokenHash } from './session.ts';

/** A second connection to the same test database. */
function urlFor(database: string): string {
  const url = new URL(databaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

let client: pg.Client;
let drop: () => Promise<void>;
const now = new Date('2026-12-01T10:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const good = { email: 'jora@example.com', password: 'a long password', confirm: 'a long password' };

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10d_accounts'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query('TRUNCATE users CASCADE');
});

describe('signUp', () => {
  it('lets the first sign-up in and closes the door for the second', async () => {
    expect((await signUp(client, good, now)).ok).toBe(true);
    const second = await signUp(client, { ...good, email: 'other@example.com' }, now);
    expect(second).toMatchObject({ ok: false, reason: 'closed' });
    const { rows } = await client.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(1);
  });

  it('returns invalid with the field for bad input and writes nothing', async () => {
    const r = await signUp(client, { ...good, password: 'short', confirm: 'short' }, now);
    expect(r).toMatchObject({ ok: false, reason: 'invalid', field: 'password' });
    const { rows } = await client.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(0);
  });

  it('two concurrent first sign-ups produce exactly one user', async () => {
    const other = new pg.Client({ connectionString: urlFor('betpromo_s10d_accounts') });
    await other.connect();
    try {
      const results = await Promise.all([
        signUp(client, good, now),
        signUp(other, { ...good, email: 'second@example.com' }, now),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.reason === 'closed')).toHaveLength(1);
      const { rows } = await client.query('SELECT count(*)::int AS n FROM users');
      expect(rows[0].n).toBe(1);
    } finally {
      await other.end();
    }
  });

  it('signs up " Jora@Example.COM " and logs in as jora@example.com', async () => {
    const r = await signUp(client, { ...good, email: ' Jora@Example.COM ' }, now);
    expect(r.ok).toBe(true);
    const { rows } = await client.query('SELECT email FROM users');
    expect(rows[0].email).toBe('jora@example.com');
    expect(await logIn(client, 'jora@example.com', good.password)).toBeDefined();
    expect(await logIn(client, '  JORA@example.com ', good.password)).toBeDefined();
  });
});

describe('logIn', () => {
  it('refuses a wrong password and an unknown email the same way', async () => {
    await signUp(client, good, now);
    expect(await logIn(client, good.email, 'not the password')).toBeUndefined();
    expect(await logIn(client, 'nobody@example.com', good.password)).toBeUndefined();
  });
});

describe('sessions', () => {
  it('stores the hash, never the token', async () => {
    const r = await signUp(client, good, now);
    if (!r.ok) throw new Error('sign-up failed');
    const { token } = await createSession(client, r.userId, now);
    const { rows } = await client.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(rows.map((x) => x.token_hash)).toEqual([tokenHash(token)]);
    expect(rows[0]?.token_hash).not.toBe(token);
    expect(await readSession(client, token, now)).toEqual({ userId: r.userId });
  });

  it('lives 30 days, not sliding, and refuses after that', async () => {
    const r = await signUp(client, good, now);
    if (!r.ok) throw new Error('sign-up failed');
    const { token, expiresAt } = await createSession(client, r.userId, now);
    expect(expiresAt.getTime() - now.getTime()).toBe(SESSION_DAYS * DAY_MS);
    const almost = new Date(now.getTime() + SESSION_DAYS * DAY_MS - 1000);
    expect(await readSession(client, token, almost)).toBeDefined();
    const late = new Date(now.getTime() + SESSION_DAYS * DAY_MS + 1000);
    expect(await readSession(client, token, late)).toBeUndefined();
  });

  it('returns undefined for an unknown token and after deleteSession', async () => {
    const r = await signUp(client, good, now);
    if (!r.ok) throw new Error('sign-up failed');
    expect(await readSession(client, 'nope', now)).toBeUndefined();
    const { token } = await createSession(client, r.userId, now);
    await deleteSession(client, token);
    expect(await readSession(client, token, now)).toBeUndefined();
  });
});

describe('setPassword', () => {
  it('changes the password and ends the old sessions', async () => {
    const r = await signUp(client, good, now);
    if (!r.ok) throw new Error('sign-up failed');
    const { token } = await createSession(client, r.userId, now);
    expect(await setPassword(client, ' JORA@example.com', 'a brand new password')).toBe(true);
    expect(await readSession(client, token, now)).toBeUndefined();
    expect(await logIn(client, good.email, good.password)).toBeUndefined();
    expect(await logIn(client, good.email, 'a brand new password')).toEqual({ userId: r.userId });
  });

  it('returns false for an unknown email', async () => {
    expect(await setPassword(client, 'nobody@example.com', 'a brand new password')).toBe(false);
  });
});
