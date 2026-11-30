import { describe, expect, it } from 'vitest';
import { normaliseCompetitor } from './domain.ts';

describe('normaliseCompetitor', () => {
  it('adds https and lower-cases the host', () => {
    expect(normaliseCompetitor('LeoVegas.com/promotions')).toEqual({
      ok: true,
      url: 'https://LeoVegas.com/promotions',
      domain: 'leovegas.com',
    });
  });

  it('strips www.', () => {
    expect(normaliseCompetitor('https://www.leovegas.com/')).toMatchObject({
      ok: true,
      domain: 'leovegas.com',
    });
  });

  it('trims spaces', () => {
    expect(normaliseCompetitor('  leovegas.com ')).toMatchObject({
      ok: true,
      domain: 'leovegas.com',
    });
  });

  it.each(['', 'localhost', 'not a url', 'ftp://x.com', 'http://'])('refuses %j', (raw) => {
    const r = normaliseCompetitor(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
  });
});
