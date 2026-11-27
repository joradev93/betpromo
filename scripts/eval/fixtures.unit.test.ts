import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadFixtures } from './fixtures.ts';

const META = {
  url: 'https://www.vbet.am/hy/promotions',
  captured_at: '2026-11-13T09:00:00.000Z',
  viewport: { width: 1440, height: 900 },
};

const EXPECTED = {
  human_count: 1,
  page: 'item',
  promotions: [
    {
      name: 'Cashback',
      raw_text: '10% back on net losses',
      components: [
        {
          vertical: 'sports',
          logic: { effect: { value: 'share_back', evidence: '10% back' } },
          cashback_percent: 10,
        },
      ],
    },
  ],
};

let root: string;

function writeFixture(
  id: string,
  files: { html?: string; meta?: string; expected?: string } = {},
): void {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  const all = {
    html: '<!doctype html><p>Cashback</p>',
    meta: JSON.stringify(META),
    expected: JSON.stringify(EXPECTED),
    ...files,
  };
  if (all.html !== '') writeFileSync(join(dir, 'page.html'), all.html);
  if (all.meta !== '') writeFileSync(join(dir, 'meta.json'), all.meta);
  if (all.expected !== '') writeFileSync(join(dir, 'expected.json'), all.expected);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'betpromo-fixtures-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the corpus', () => {
  it("every fixture's expected.json parses as a logic promotion", () => {
    const { fixtures, problems } = loadFixtures();
    expect(problems.map((p) => `${p.id}: ${p.reason}`)).toEqual([]);
    expect(fixtures.length).toBe(56);
  });

  it('marks the 12 list pages and list endpoints as lists; the rest are item pages', () => {
    const lists = loadFixtures()
      .fixtures.filter((f) => f.expected.page === 'list')
      .map((f) => f.id);
    expect(lists).toEqual([
      '1win.io-2026-11-27',
      'adjarabet.am-2026-11-13',
      'adjarabet.am-2026-11-14',
      'adjarabet.am-2026-11-14-2',
      'daznbet.fr-2026-11-13',
      'daznbet.fr-2026-11-14',
      'olybet.eu-2026-11-27',
      'totogaming.am-2026-11-13',
      'totogaming.am-2026-11-14',
      'totogaming.am-2026-11-14-2',
      'vbet.am-2026-11-14',
      'vbet.am-2026-11-14-2',
    ]);
  });
});

describe('loadFixtures', () => {
  it('loads a valid fixture with parsed promotions and derived verticals', () => {
    writeFixture('vbet.am-2026-11-13');
    const { fixtures, problems } = loadFixtures(root);

    expect(problems).toEqual([]);
    expect(fixtures).toHaveLength(1);
    const [f] = fixtures;
    expect(f?.id).toBe('vbet.am-2026-11-13');
    expect(f?.source).toBe('page');
    expect(f?.source === 'page' ? f.html : '').toContain('Cashback');
    expect(f?.meta.url).toBe(META.url);
    expect(f?.expected.human_count).toBe(1);
    const expected = f?.expected;
    expect(expected?.page === 'item' ? expected.promotions[0]?.verticals : undefined).toEqual([
      'sports',
    ]);
  });

  it('returns nothing and no problems for an empty corpus', () => {
    expect(loadFixtures(root)).toEqual({ fixtures: [], problems: [] });
  });

  it('reports a missing expected.json, naming the fixture', () => {
    writeFixture('vbet.am-2026-11-13', { expected: '' });
    const { fixtures, problems } = loadFixtures(root);
    expect(fixtures).toEqual([]);
    expect(problems).toEqual([
      { id: 'vbet.am-2026-11-13', reason: expect.stringContaining('expected.json') },
    ]);
  });

  it('reports every missing file in one problem', () => {
    writeFixture('vbet.am-2026-11-13', { html: '', meta: '' });
    const [p] = loadFixtures(root).problems;
    expect(p?.reason).toContain('page.html');
    expect(p?.reason).toContain('meta.json');
  });

  it('reports malformed JSON', () => {
    writeFixture('vbet.am-2026-11-13', { expected: '{ not json' });
    const [p] = loadFixtures(root).problems;
    expect(p).toEqual({
      id: 'vbet.am-2026-11-13',
      reason: expect.stringContaining('expected.json'),
    });
  });

  it('reports a schema-invalid promotion with its path', () => {
    const bad = {
      ...EXPECTED,
      promotions: [{ ...EXPECTED.promotions[0], min_deposit: '20' }],
    };
    writeFixture('vbet.am-2026-11-13', { expected: JSON.stringify(bad) });
    const [p] = loadFixtures(root).problems;
    expect(p?.id).toBe('vbet.am-2026-11-13');
    expect(p?.reason).toContain('min_deposit');
  });

  it('loads a list fixture as names only', () => {
    const list = { human_count: 2, page: 'list', promotions: [{ name: 'A' }, { name: 'B' }] };
    writeFixture('vbet.am-2026-11-13', { expected: JSON.stringify(list) });
    const [f] = loadFixtures(root).fixtures;
    expect(f?.expected).toEqual(list);
  });

  it('rejects logic, terms or values on a list fixture: a card never feeds logic', () => {
    const list = { human_count: 1, page: 'list', promotions: [EXPECTED.promotions[0]] };
    writeFixture('vbet.am-2026-11-13', { expected: JSON.stringify(list) });
    expect(loadFixtures(root).problems[0]?.reason).toMatch(/raw_text|components/);
  });

  it('reports a missing page kind', () => {
    const { page: _page, ...noKind } = EXPECTED;
    void _page;
    writeFixture('vbet.am-2026-11-13', { expected: JSON.stringify(noKind) });
    expect(loadFixtures(root).problems[0]?.reason).toContain('page');
  });

  it('reports a missing human_count', () => {
    writeFixture('vbet.am-2026-11-13', {
      expected: JSON.stringify({ page: 'item', promotions: EXPECTED.promotions }),
    });
    expect(loadFixtures(root).problems[0]?.reason).toContain('human_count');
  });

  it('reports a blank page.html (review finding 3)', () => {
    writeFixture('vbet.am-2026-11-13', { html: '   \n' });
    expect(loadFixtures(root).problems).toEqual([
      { id: 'vbet.am-2026-11-13', reason: expect.stringContaining('page.html') },
    ]);
  });

  it('reports an unreadable page.html instead of crashing (review finding 3)', () => {
    writeFixture('a.com-2026-11-13', { html: '' });
    mkdirSync(join(root, 'a.com-2026-11-13', 'page.html'));
    writeFixture('b.com-2026-11-13');
    const { fixtures, problems } = loadFixtures(root);
    expect(fixtures.map((f) => f.id)).toEqual(['b.com-2026-11-13']);
    expect(problems).toEqual([
      { id: 'a.com-2026-11-13', reason: expect.stringContaining('page.html') },
    ]);
  });

  it('reports an invalid meta.json', () => {
    writeFixture('vbet.am-2026-11-13', { meta: JSON.stringify({ ...META, url: '/promotions' }) });
    expect(loadFixtures(root).problems[0]?.reason).toContain('meta.json');
  });

  it('reports a directory whose name is not <domain>-<YYYY-MM-DD>', () => {
    writeFixture('vbet-promos');
    expect(loadFixtures(root).problems).toEqual([
      { id: 'vbet-promos', reason: expect.stringContaining('<domain>-<YYYY-MM-DD>') },
    ]);
  });

  it('accepts the -2 suffix for a second capture on one day (D4)', () => {
    writeFixture('vbet.am-2026-11-13-2');
    expect(loadFixtures(root).problems).toEqual([]);
  });

  it('does not let one bad fixture hide a good one', () => {
    writeFixture('a.com-2026-11-13', { expected: '{' });
    writeFixture('b.com-2026-11-13');
    const { fixtures, problems } = loadFixtures(root);
    expect(fixtures.map((f) => f.id)).toEqual(['b.com-2026-11-13']);
    expect(problems.map((p) => p.id)).toEqual(['a.com-2026-11-13']);
  });

  it('ignores probe/, parser-runs/, alerts/, hidden directories and loose files', () => {
    mkdirSync(join(root, 'alerts'));
    writeFileSync(join(root, 'alerts', 's01-wagering-change.html'), '<!doctype html>');
    mkdirSync(join(root, 'parser-runs'));
    writeFileSync(join(root, 'parser-runs', 'spend.json'), '[]');
    mkdirSync(join(root, 'probe'));
    writeFileSync(join(root, 'probe', 'verdicts.md'), '# verdicts');
    mkdirSync(join(root, '.cache'));
    writeFileSync(join(root, 'README.md'), 'notes');
    expect(loadFixtures(root)).toEqual({ fixtures: [], problems: [] });
  });

  it('loads an endpoint fixture: response.json with an endpoint meta.json', () => {
    const dir = join(root, 'vbet.am-2026-11-14');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'response.json'), JSON.stringify({ data: { data: [] } }));
    writeFileSync(
      join(dir, 'meta.json'),
      JSON.stringify({
        source: 'endpoint',
        url: 'https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?limit=30',
        method: 'GET',
        captured_at: '2026-11-14T10:00:00.000Z',
      }),
    );
    writeFileSync(join(dir, 'expected.json'), JSON.stringify(EXPECTED));
    const { fixtures, problems } = loadFixtures(root);
    expect(problems).toEqual([]);
    const [f] = fixtures;
    expect(f?.source).toBe('endpoint');
    if (f?.source !== 'endpoint') return;
    expect(f.domain).toBe('vbet.am');
    expect(f.json).toEqual({ data: { data: [] } });
    expect(f.meta.method).toBe('GET');
  });

  it('reports a fixture with neither page.html nor response.json', () => {
    writeFixture('vbet.am-2026-11-13', { html: '' });
    const [p] = loadFixtures(root).problems;
    expect(p?.reason).toMatch(/page\.html or response\.json/);
  });

  it('reports an endpoint fixture whose meta.json is not an endpoint meta', () => {
    const dir = join(root, 'vbet.am-2026-11-14');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'response.json'), '{}');
    writeFileSync(join(dir, 'meta.json'), JSON.stringify(META));
    writeFileSync(join(dir, 'expected.json'), JSON.stringify(EXPECTED));
    expect(loadFixtures(root).problems[0]?.reason).toMatch(/meta\.json is invalid/);
  });
});
