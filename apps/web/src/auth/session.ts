import { createHash, randomBytes } from 'node:crypto';
import type { ClientBase } from 'pg';

export const SESSION_COOKIE = 'bp_session';
export const SESSION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What the database stores. The token itself never leaves the cookie. */
export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(
  client: ClientBase,
  userId: string,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const token = newSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS);
  await client.query(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)',
    [tokenHash(token), userId, now, expiresAt],
  );
  return { token, expiresAt };
}

/** Undefined when the session is missing or expired. Not sliding: reading never extends it. */
export async function readSession(
  client: ClientBase,
  token: string,
  now: Date,
): Promise<{ userId: string } | undefined> {
  const { rows } = await client.query<{ user_id: string }>(
    'SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > $2',
    [tokenHash(token), now],
  );
  return rows[0] ? { userId: rows[0].user_id } : undefined;
}

export async function deleteSession(client: ClientBase, token: string): Promise<void> {
  await client.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
}
