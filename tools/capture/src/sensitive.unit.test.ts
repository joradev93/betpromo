import { describe, expect, it } from 'vitest';
import { sensitiveDataWarnings } from './sensitive.ts';

const URL_CLEAN = 'https://www.vbet.am/hy/promotions';
const JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('sensitiveDataWarnings (review finding 2)', () => {
  it('finds nothing on a clean public page', () => {
    expect(sensitiveDataWarnings('<h1>Weekly cashback 10%</h1>', URL_CLEAN)).toEqual([]);
  });

  it('flags a JWT without printing the whole token', () => {
    const [w, ...rest] = sensitiveDataWarnings(`<script>window.s={t:"${JWT}"}</script>`, URL_CLEAN);
    expect(rest).toEqual([]);
    expect(w).toMatch(/JWT/);
    expect(w).not.toContain(JWT);
  });

  it('flags email addresses', () => {
    const w = sensitiveDataWarnings('<span>player.one@mail.am</span>', URL_CLEAN);
    expect(w.join('\n')).toMatch(/email/i);
  });

  it('flags CSRF tokens', () => {
    const w = sensitiveDataWarnings('<input name="csrf_token" value="abc123">', URL_CLEAN);
    expect(w.join('\n')).toMatch(/csrf/i);
  });

  it('flags a session or token parameter in the URL', () => {
    const w = sensitiveDataWarnings('<p>x</p>', 'https://x.am/promos?lang=hy&session_id=9f8e7d');
    expect(w.join('\n')).toContain('session_id');
    expect(w.join('\n')).not.toContain('lang');
  });
});
