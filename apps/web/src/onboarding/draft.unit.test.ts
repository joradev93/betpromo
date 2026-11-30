import { describe, expect, it } from 'vitest';
import {
  DRAFT_KEY,
  clearDraft,
  draftSchema,
  loadDraft,
  saveDraft,
  type OnboardingDraft,
} from './draft.ts';

const T = new Date('2026-11-30T12:00:00.000Z');
const plus = (ms: number): Date => new Date(T.getTime() + ms);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & {
  map: Map<string, string>;
} {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const draft: OnboardingDraft = {
  version: 1,
  savedAt: T.toISOString(),
  step: 2,
  company: 'Acme',
  licences: ['UKGC'],
  products: ['casino'],
  files: [{ id: '5b0a3e0e-0d52-4c35-8a2c-9f6d2f0b0a11', name: 'a.pdf', size: 10 }],
  competitors: [{ url: 'https://LeoVegas.com', domain: 'leovegas.com' }],
};

describe('draft', () => {
  it('loads a draft within 3 days and drops it after', () => {
    const s = memoryStorage();
    saveDraft(s, draft, T);
    expect(loadDraft(s, plus(2 * DAY + 23 * HOUR))).toMatchObject({ company: 'Acme', step: 2 });
    expect(loadDraft(s, plus(3 * DAY + 1000))).toBeUndefined();
    expect(s.map.has(DRAFT_KEY)).toBe(false);
  });

  it('sets savedAt on save', () => {
    const s = memoryStorage();
    saveDraft(s, { ...draft, savedAt: 'x' }, T);
    expect(JSON.parse(s.map.get(DRAFT_KEY) ?? '{}').savedAt).toBe(T.toISOString());
  });

  it.each([
    ['bad JSON', '{nope'],
    ['version 0', JSON.stringify({ ...draft, version: 0 })],
    ['an extra key', JSON.stringify({ ...draft, password: 'hunter2hunter2' })],
    ['missing keys', JSON.stringify({ version: 1, savedAt: T.toISOString() })],
  ])('discards a draft with %s', (_n, raw) => {
    const s = memoryStorage();
    s.map.set(DRAFT_KEY, raw);
    expect(loadDraft(s, T)).toBeUndefined();
    expect(s.map.has(DRAFT_KEY)).toBe(false);
  });

  it('returns undefined when nothing is stored', () => {
    expect(loadDraft(memoryStorage(), T)).toBeUndefined();
  });

  it('draftSchema rejects keys outside the type', () => {
    expect(draftSchema.safeParse(draft).success).toBe(true);
    expect(draftSchema.safeParse({ ...draft, token: 'x' }).success).toBe(false);
  });

  it('clearDraft removes the key', () => {
    const s = memoryStorage();
    saveDraft(s, draft, T);
    clearDraft(s);
    expect(s.map.has(DRAFT_KEY)).toBe(false);
  });
});
