import { describe, expect, it } from 'vitest';
import { createInputSchema } from './input.ts';

const comp = (d: string) => ({ url: `https://${d}`, domain: d });
const base = {
  company: 'Acme',
  region: 'UK',
  licences: ['UKGC'],
  products: ['casino'],
  files: [],
  competitors: [comp('a.com'), comp('b.com'), comp('c.com')],
  hasWebsite: false,
};

describe('createInputSchema', () => {
  it('accepts 3 competitors at limit 3 and rejects 4', () => {
    expect(createInputSchema(3).safeParse(base).success).toBe(true);
    const four = { ...base, competitors: [...base.competitors, comp('d.com')] };
    expect(createInputSchema(3).safeParse(four).success).toBe(false);
    expect(
      createInputSchema(5).safeParse({ ...four, competitors: [...four.competitors, comp('e.com')] })
        .success,
    ).toBe(true);
  });

  it('rejects a duplicate domain', () => {
    expect(
      createInputSchema(3).safeParse({ ...base, competitors: [comp('a.com'), comp('a.com')] })
        .success,
    ).toBe(false);
  });

  it('rejects a competitor equal to the own website domain', () => {
    const r = createInputSchema(3).safeParse({
      ...base,
      hasWebsite: true,
      promotionsUrl: 'https://www.a.com/promos',
    });
    expect(r.success).toBe(false);
  });

  it('requires a product and only MVP products', () => {
    expect(createInputSchema(3).safeParse({ ...base, products: [] }).success).toBe(false);
    expect(createInputSchema(3).safeParse({ ...base, products: ['poker'] }).success).toBe(false);
    expect(
      createInputSchema(3).safeParse({ ...base, products: ['casino', 'live_casino'] }).success,
    ).toBe(true);
  });

  it('maps a known licence typed in another case to its code, so compliance rules apply', () => {
    const parsed = createInputSchema(3).safeParse({
      ...base,
      licences: [' ukgc ', 'Mga', 'Curacao'],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.licences).toEqual(['UKGC', 'MGA', 'Curacao']);
  });

  it('rejects the same licence twice in different cases', () => {
    const s = createInputSchema(3);
    expect(s.safeParse({ ...base, licences: ['UKGC', 'ukgc'] }).success).toBe(false);
    expect(s.safeParse({ ...base, licences: ['Curacao', 'CURACAO'] }).success).toBe(false);
  });

  it('rejects duplicate licences, bad promotionsUrl, too many or too big files', () => {
    const s = createInputSchema(3);
    expect(s.safeParse({ ...base, licences: ['UKGC', 'UKGC'] }).success).toBe(false);
    expect(s.safeParse({ ...base, promotionsUrl: 'ftp://x.com' }).success).toBe(false);
    const f = (i: number, size = 1) => ({
      id: `5b0a3e0e-0d52-4c35-8a2c-9f6d2f0b0a${String(i).padStart(2, '0')}`,
      name: 'a.pdf',
      size,
    });
    expect(s.safeParse({ ...base, files: Array.from({ length: 5 }, (_, i) => f(i)) }).success).toBe(
      true,
    );
    expect(s.safeParse({ ...base, files: Array.from({ length: 6 }, (_, i) => f(i)) }).success).toBe(
      false,
    );
    expect(s.safeParse({ ...base, files: [f(1, 5 * 1024 * 1024 + 1)] }).success).toBe(false);
    expect(s.safeParse({ ...base, files: [f(1, 5 * 1024 * 1024)] }).success).toBe(true);
  });

  it('requires at least one competitor', () => {
    expect(createInputSchema(3).safeParse({ ...base, competitors: [] }).success).toBe(false);
    expect(createInputSchema(3).safeParse({ ...base, competitors: [comp('a.com')] }).success).toBe(
      true,
    );
  });

  it('rejects empty company and region', () => {
    const s = createInputSchema(3);
    expect(s.safeParse({ ...base, company: '' }).success).toBe(false);
    expect(s.safeParse({ ...base, region: '' }).success).toBe(false);
  });

  it('rejects a competitor whose domain does not match its url', () => {
    const r = createInputSchema(3).safeParse({
      ...base,
      competitors: [{ url: 'https://a.com', domain: 'z.com' }],
    });
    expect(r.success).toBe(false);
  });

  it('rejects a competitor with an invalid url', () => {
    const r = createInputSchema(3).safeParse({
      ...base,
      competitors: [{ url: 'ftp://a.com', domain: 'a.com' }],
    });
    expect(r.success).toBe(false);
  });

  it('treats an empty promotionsUrl as absent', () => {
    const r = createInputSchema(3).safeParse({ ...base, promotionsUrl: '  ' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.promotionsUrl).toBeUndefined();
  });
});
