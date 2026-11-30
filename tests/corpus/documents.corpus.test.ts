import { describe, expect, it } from 'vitest';
import { normaliseLine, proseText, readDocument } from '@betpromo/documents';
import { activeVerticals } from '@betpromo/domain';
import {
  compareExact,
  loadDocumentFixtures,
  verticalMapping,
} from '../../scripts/documents/fixtures.ts';

/**
 * The document fixtures (S11), offline. fixtures/documents/<operator>-<what>-<YYYY-MM-DD>/ holds the
 * document, meta.json and a hand-written expected.json (read-only for agents, AGENTS.md rule 4).
 *
 * - Spreadsheet: exact match with expected.json, raw_text excepted (owner decision G7). raw_text is
 *   built by code, so it is only checked to be non-empty and traceable to rows.
 * - Other formats: every raw_text line of expected.json is a whole line of the extracted text.
 *
 * With zero fixtures this suite passes: the presence check is `cli.ts check` (part of verify:s11),
 * so `pnpm test:corpus` stays green in earlier phases.
 */
const { fixtures, problems } = await loadDocumentFixtures();

describe('document fixtures', () => {
  it('every fixture loads: document, meta.json and a schema-valid expected.json', () => {
    expect(problems).toEqual([]);
  });

  describe.each(fixtures.filter((f) => f.format === 'csv' || f.format === 'xlsx'))(
    'spreadsheet $id',
    (f) => {
      it('is read to exactly the expected promotions', async () => {
        const mapping = await verticalMapping(f);
        const result = await readDocument(f.file, {
          verticals: activeVerticals(f.meta.products),
          capturedAt: f.meta.captured_at,
          ...(mapping === undefined ? {} : { mapping }),
        });
        if (result.status !== 'read') throw new Error(`${f.id}: not read: ${result.reason}`);
        expect(
          compareExact(
            result.promotions.map((p) => p.promotion),
            f.expected.promotions,
          ),
        ).toEqual([]);
        for (const p of result.promotions) {
          expect(p.promotion.raw_text.trim()).not.toBe('');
          expect(p.sources.length).toBeGreaterThanOrEqual(1);
        }
      });
    },
  );

  describe.each(fixtures.filter((f) => f.format !== 'csv' && f.format !== 'xlsx'))(
    'document $id',
    (f) => {
      it('has every expected raw_text line in the extracted text', async () => {
        if (f.format === 'csv' || f.format === 'xlsx') throw new Error('unreachable');
        const prose = await proseText(f.format, f.file.bytes);
        if (!prose.ok) throw new Error(`${f.id}: text not read: ${prose.reason}`);
        const lines = new Set(prose.doc.text.split('\n'));
        const notFound = f.expected.promotions.flatMap((p, i) =>
          p.raw_text
            .split('\n')
            .map(normaliseLine)
            .filter((line) => line !== '' && !lines.has(line))
            .map((line) => `promotion ${i + 1} (${p.name}): "${line}"`),
        );
        expect(notFound).toEqual([]);
      });
    },
  );
});
