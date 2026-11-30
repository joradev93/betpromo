import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parsePromotion } from '@betpromo/domain';
import { minimalPdf } from '../../packages/documents/test/build.ts';
import { compareExact, loadDocumentFixtures } from './fixtures.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'document-fixtures-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const META = {
  filename: 'bonuses.csv',
  captured_at: '2026-11-27',
  products: ['casino'],
  notes: 'made-up test input',
};

const promotion = (name: string, wagering: number): unknown => ({
  name,
  raw_text: `${name} 100 free spins`,
  components: [
    {
      vertical: 'casino',
      logic: {},
      spins_count: 100,
      wagering_requirement: wagering,
    },
  ],
});

const EXPECTED = { human_count: 1, page: 'item', promotions: [promotion('Spins', 40)] };

function write(name: string, files: Record<string, string | Buffer>): void {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  for (const [file, content] of Object.entries(files)) writeFileSync(join(dir, file), content);
}

const CSV = 'Name,Description\nSpins,100 free spins\n';

describe('loadDocumentFixtures', () => {
  it('treats a missing folder as zero fixtures', async () => {
    expect(await loadDocumentFixtures(join(root, 'nope'))).toEqual({ fixtures: [], problems: [] });
  });

  it('loads a CSV fixture with its format, meta and expected promotions', async () => {
    write('acme-bonuses-2026-11-27', {
      'document.csv': CSV,
      'meta.json': JSON.stringify(META),
      'expected.json': JSON.stringify(EXPECTED),
    });
    const { fixtures, problems } = await loadDocumentFixtures(root);
    expect(problems).toEqual([]);
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0]?.id).toBe('acme-bonuses-2026-11-27');
    expect(fixtures[0]?.format).toBe('csv');
    expect(fixtures[0]?.file.filename).toBe('bonuses.csv');
    expect(fixtures[0]?.meta.products).toEqual(['casino']);
    expect(fixtures[0]?.expected.promotions).toHaveLength(1);
  });

  it('reports a missing expected.json as a problem and keeps the other fixtures', async () => {
    write('acme-bonuses-2026-11-27', { 'document.csv': CSV, 'meta.json': JSON.stringify(META) });
    write('acme-other-2026-11-28', {
      'document.csv': CSV,
      'meta.json': JSON.stringify(META),
      'expected.json': JSON.stringify(EXPECTED),
    });
    const { fixtures, problems } = await loadDocumentFixtures(root);
    expect(fixtures.map((f) => f.id)).toEqual(['acme-other-2026-11-28']);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.id).toBe('acme-bonuses-2026-11-27');
    expect(problems[0]?.reason).toContain('expected.json');
  });

  it('reports a bad meta.json', async () => {
    write('acme-bonuses-2026-11-27', {
      'document.csv': CSV,
      'meta.json': JSON.stringify({ ...META, captured_at: 'yesterday' }),
      'expected.json': JSON.stringify(EXPECTED),
    });
    const { problems } = await loadDocumentFixtures(root);
    expect(problems[0]?.reason).toContain('meta.json');
  });

  it('reports a bad folder name', async () => {
    write('Bonuses', {
      'document.csv': CSV,
      'meta.json': JSON.stringify(META),
      'expected.json': JSON.stringify(EXPECTED),
    });
    expect((await loadDocumentFixtures(root)).problems[0]?.reason).toContain(
      '<operator>-<what>-<YYYY-MM-DD>',
    );
  });

  it('reports a missing document file', async () => {
    write('acme-bonuses-2026-11-27', {
      'meta.json': JSON.stringify(META),
      'expected.json': JSON.stringify(EXPECTED),
    });
    expect((await loadDocumentFixtures(root)).problems[0]?.reason).toContain('document.');
  });

  it('reports an expected.json that is not an item file', async () => {
    write('acme-bonuses-2026-11-27', {
      'document.csv': CSV,
      'meta.json': JSON.stringify(META),
      'expected.json': JSON.stringify({ human_count: 0, page: 'list', promotions: [] }),
    });
    expect((await loadDocumentFixtures(root)).problems[0]?.reason).toContain('expected.json');
  });

  it('reports a vertical in meta.json on a file that cannot be previewed', async () => {
    write('acme-terms-2026-11-27', {
      'document.pdf': Buffer.from(minimalPdf([['Welcome Bonus']])),
      'meta.json': JSON.stringify({ ...META, filename: 'terms.pdf', vertical: 'casino' }),
      'expected.json': JSON.stringify(EXPECTED),
    });
    const { fixtures, problems } = await loadDocumentFixtures(root);
    expect(fixtures).toEqual([]);
    expect(problems).toEqual([
      {
        id: 'acme-terms-2026-11-27',
        reason:
          'meta.vertical is set but the file cannot be previewed: a preview exists for spreadsheets only',
      },
    ]);
  });
});

describe('compareExact', () => {
  const make = (name: string, wagering: number, raw?: string) =>
    parsePromotion({ ...(promotion(name, wagering) as object), ...(raw ? { raw_text: raw } : {}) });

  it('returns no differences for equal promotions', () => {
    expect(compareExact([make('Spins', 40)], [make('Spins', 40)])).toEqual([]);
  });

  it('names the promotion, the path and both values', () => {
    expect(compareExact([make('Spins', 35)], [make('Spins', 40)])).toEqual([
      'promotion 1 (Spins): components[0].wagering_requirement: 35 ≠ 40',
    ]);
  });

  it('ignores a differing raw_text', () => {
    expect(compareExact([make('Spins', 40, 'Spins: other words')], [make('Spins', 40)])).toEqual(
      [],
    );
  });

  it('reports a different number of promotions', () => {
    const diffs = compareExact([make('Spins', 40)], [make('Spins', 40), make('Cashback', 1)]);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toContain('1 ≠ 2 promotions');
  });
});
