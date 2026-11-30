import { describe, expect, it } from 'vitest';
import { validateSignUp } from './accounts.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { newSessionToken, tokenHash } from './session.ts';

describe('password hashing', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
    expect(await verifyPassword('correct horse batterz', stored)).toBe(false);
  });

  it('salts: two hashes of one password differ, both verify', async () => {
    const a = await hashPassword('same password 1');
    const b = await hashPassword('same password 1');
    expect(a).not.toBe(b);
    expect(await verifyPassword('same password 1', a)).toBe(true);
    expect(await verifyPassword('same password 1', b)).toBe(true);
  });

  it('rejects a malformed stored value instead of throwing', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });
});

describe('session token', () => {
  it('hashes to 64 hex characters that differ from the token', () => {
    const token = newSessionToken();
    const hash = tokenHash(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('validateSignUp', () => {
  const ok = { email: 'a@b.co', password: '1234567890', confirm: '1234567890' };

  it('accepts a good input and normalises the email', () => {
    expect(validateSignUp({ ...ok, email: ' Jora@Example.COM ' })).toEqual({
      ok: true,
      email: 'jora@example.com',
    });
  });

  it('rejects a password of 9 characters', () => {
    const r = validateSignUp({ ...ok, password: '123456789', confirm: '123456789' });
    expect(r).toMatchObject({ ok: false, field: 'password' });
  });

  it('rejects a mismatched confirm', () => {
    expect(validateSignUp({ ...ok, confirm: '1234567891' })).toMatchObject({
      ok: false,
      field: 'confirm',
    });
  });

  it('rejects an email without @ or without a dot after it', () => {
    expect(validateSignUp({ ...ok, email: 'nobody.example.com' })).toMatchObject({
      ok: false,
      field: 'email',
    });
    expect(validateSignUp({ ...ok, email: 'a@localhost' })).toMatchObject({
      ok: false,
      field: 'email',
    });
  });
});
