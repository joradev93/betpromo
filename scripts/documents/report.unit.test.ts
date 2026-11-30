import { describe, expect, it } from 'vitest';
import type { DocumentText } from '@betpromo/documents';
import type { DocumentFixture } from './fixtures.ts';
import { checkFixtures, liveLine, parseEffort, textLines } from './report.ts';

describe('textLines', () => {
  it('prints line number, location and line; a dash for blank lines', () => {
    const doc: DocumentText = {
      text: 'Welcome offer\nWager 35x\n\nCashback',
      locations: [{ page: 2, line: 4 }, { page: 2, line: 5 }, undefined, { page: 3, line: 1 }],
    };
    expect(textLines(doc)).toEqual([
      'L1 p2 L4 | Welcome offer',
      'L2 p2 L5 | Wager 35x',
      'L3 - | ',
      'L4 p3 L1 | Cashback',
    ]);
  });

  it('uses the file line for TXT and the paragraph for DOCX', () => {
    const txt: DocumentText = { text: 'One\nTwo', locations: [{ line: 1 }, { line: 12 }] };
    expect(textLines(txt)).toEqual(['L1 L1 | One', 'L2 L12 | Two']);
    const docx: DocumentText = {
      text: 'One\nTwo',
      locations: [{ paragraph: 1 }, { paragraph: 3 }],
    };
    expect(textLines(docx)).toEqual(['L1 ¶1 | One', 'L2 ¶3 | Two']);
  });
});

const fixture = (id: string, format: DocumentFixture['format']): DocumentFixture =>
  ({ id, format }) as DocumentFixture;

describe('checkFixtures', () => {
  it('fails and says which kinds are missing', () => {
    const result = checkFixtures({ fixtures: [], problems: [] });
    expect(result.ok).toBe(false);
    expect(result.lines).toContain('missing: a spreadsheet fixture, a PDF fixture');
  });

  it('names only the missing kind', () => {
    const result = checkFixtures({ fixtures: [fixture('a-b-2026-11-27', 'xlsx')], problems: [] });
    expect(result.ok).toBe(false);
    expect(result.lines).toEqual(['missing: a PDF fixture']);
  });

  it('fails on a loader problem even when both kinds exist', () => {
    const result = checkFixtures({
      fixtures: [fixture('a-b-2026-11-27', 'csv'), fixture('a-c-2026-11-27', 'pdf')],
      problems: [{ id: 'a-d-2026-11-27', reason: 'missing expected.json' }],
    });
    expect(result.ok).toBe(false);
    expect(result.lines).toEqual(['a-d-2026-11-27: missing expected.json']);
  });

  it('passes with a spreadsheet and a PDF fixture and no problems', () => {
    const result = checkFixtures({
      fixtures: [fixture('a-b-2026-11-27', 'csv'), fixture('a-c-2026-11-27', 'pdf')],
      problems: [],
    });
    expect(result).toEqual({ ok: true, lines: [] });
  });
});

describe('liveLine', () => {
  it('shows counts, the scores and the cost', () => {
    expect(
      liveLine({
        id: 'acme-terms-2026-11-27',
        humanCount: 3,
        found: 2,
        costUsd: 0.12345,
        score: {
          fieldsCorrect: 8,
          fieldsExpected: 10,
          rowsCorrect: 2,
          componentsExpected: 3,
          evidenceTraced: 5,
          evidenceTotal: 5,
        },
      }),
    ).toBe(
      '  acme-terms-2026-11-27: 2 of 3 promotions, fields 8/10, rows 2/3, evidence 5/5, $0.1235',
    );
  });

  it('shows the failure reason', () => {
    expect(
      liveLine({ id: 'acme-terms-2026-11-27', humanCount: 3, failed: 'no text', costUsd: 0 }),
    ).toBe('  acme-terms-2026-11-27: FAILED: no text, expected 3 promotions, $0.0000');
  });
});

describe('parseEffort', () => {
  it('takes the effort levels the parser accepts', () => {
    expect(parseEffort(undefined)).toEqual({ ok: true, effort: 'medium' });
    for (const effort of ['low', 'medium', 'high'] as const) {
      expect(parseEffort(effort)).toEqual({ ok: true, effort });
    }
  });

  it('refuses any other value, naming the allowed ones', () => {
    expect(parseEffort('max')).toEqual({
      ok: false,
      message: 'unknown --effort "max": use low, medium or high',
    });
    expect(parseEffort('')).toMatchObject({ ok: false });
  });
});
