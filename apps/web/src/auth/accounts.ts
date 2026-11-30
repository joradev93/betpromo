import { randomUUID } from 'node:crypto';
import type { ClientBase } from 'pg';
import { hashPassword, verifyPassword } from './password.ts';

export const MIN_PASSWORD_LENGTH = 10;

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

type Field = 'email' | 'password' | 'confirm';
type Invalid = { ok: false; field: Field; message: string };

export function validateSignUp(input: {
  email: string;
  password: string;
  confirm: string;
}): { ok: true; email: string } | Invalid {
  const email = normaliseEmail(input.email);
  const at = email.indexOf('@');
  if (at < 1 || !email.slice(at + 1).includes('.') || email.endsWith('.') || /\s/.test(email))
    return { ok: false, field: 'email', message: 'Enter a valid email address.' };
  if (input.password.length < MIN_PASSWORD_LENGTH)
    return {
      ok: false,
      field: 'password',
      message: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  if (input.password !== input.confirm)
    return { ok: false, field: 'confirm', message: 'The passwords do not match.' };
  return { ok: true, email };
}

export type SignUpResult =
  | { ok: true; userId: string }
  | { ok: false; reason: 'closed'; message: string }
  | { ok: false; reason: 'invalid'; field: Field; message: string };

/** Open only while `users` is empty. The check and the insert share one locked transaction. */
export async function signUp(
  client: ClientBase,
  input: { email: string; password: string; confirm: string },
  now: Date,
): Promise<SignUpResult> {
  const checked = validateSignUp(input);
  if (!checked.ok) return { ...checked, reason: 'invalid' };
  const passwordHash = await hashPassword(input.password);
  const userId = randomUUID();
  await client.query('BEGIN');
  try {
    await client.query('LOCK TABLE users IN EXCLUSIVE MODE');
    const { rows } = await client.query('SELECT 1 FROM users LIMIT 1');
    if (rows.length > 0) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'closed', message: 'This installation already has an account.' };
    }
    await client.query(
      'INSERT INTO users (id, email, password_hash, created_at) VALUES ($1, $2, $3, $4)',
      [userId, checked.email, passwordHash, now],
    );
    await client.query('COMMIT');
    return { ok: true, userId };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

export async function logIn(
  client: ClientBase,
  email: string,
  password: string,
): Promise<{ userId: string } | undefined> {
  const { rows } = await client.query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE email = $1',
    [normaliseEmail(email)],
  );
  const user = rows[0];
  if (!user) return undefined;
  return (await verifyPassword(password, user.password_hash)) ? { userId: user.id } : undefined;
}

/** New hash, and every session of that user ends. False when the email is unknown. */
export async function setPassword(
  client: ClientBase,
  email: string,
  password: string,
): Promise<boolean> {
  const passwordHash = await hashPassword(password);
  await client.query('BEGIN');
  try {
    const { rows } = await client.query<{ id: string }>(
      'UPDATE users SET password_hash = $2 WHERE email = $1 RETURNING id',
      [normaliseEmail(email), passwordHash],
    );
    const user = rows[0];
    if (user) await client.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    await client.query('COMMIT');
    return user !== undefined;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}
