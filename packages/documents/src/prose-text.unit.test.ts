import { describe, expect, it } from 'vitest';
import { minimalDocx, minimalPdf } from '../test/build.ts';
import { normaliseLine, proseText, splitParagraphs } from './prose-text.ts';

const enc = (s: string) => new TextEncoder().encode(s);

function lines(r: Awaited<ReturnType<typeof proseText>>): string[] {
  if (!r.ok) throw new Error(r.reason);
  return r.doc.text.split('\n');
}

describe('normaliseLine', () => {
  it('applies NFKC, drops soft hyphens and collapses space', () => {
    expect(normaliseLine('ﬁve\u00ADfold  spins')).toBe('fivefold spins');
  });
  it('never joins a hyphenated line end', () => {
    expect(normaliseLine('wager-\ning')).toBe('wager- ing');
  });
});

describe('proseText', () => {
  it('keeps every TXT line as its own line, located by its line in the file', async () => {
    const r = await proseText('txt', enc('A b.\n\nC\nd.'));
    expect(lines(r)).toEqual(['A b.', '', 'C', 'd.']);
    if (r.ok) {
      expect(r.doc.locations).toEqual([{ line: 1 }, undefined, { line: 3 }, { line: 4 }]);
    }
  });

  it('keeps the lines of a TXT file that has no blank lines', async () => {
    const r = await proseText('txt', enc('Welcome Bonus\r\n100% up to £100\r\nWager 35x\r\n'));
    expect(lines(r)).toEqual(['Welcome Bonus', '100% up to £100', 'Wager 35x']);
    if (r.ok) expect(r.doc.locations).toEqual([{ line: 1 }, { line: 2 }, { line: 3 }]);
  });

  it('counts blank and empty lines in TXT line numbers, and gives one blank between blocks', async () => {
    const r = await proseText('txt', enc('A\n\n \u00AD \n\n\nB'));
    expect(lines(r)).toEqual(['A', '', 'B']);
    if (r.ok) expect(r.doc.locations).toEqual([{ line: 1 }, undefined, { line: 6 }]);
  });

  it('splits DOCX raw text into paragraphs only at blank lines, whatever the line ending', () => {
    // One CRLF is a line break inside a paragraph, not a blank line.
    expect(splitParagraphs('A\r\nB')).toEqual(['A\r\nB']);
    expect(splitParagraphs('A\rB')).toEqual(['A\rB']);
    expect(splitParagraphs('A\r\n\r\nB\n \nC\r\rD')).toEqual(['A', 'B', 'C', 'D']);
  });

  it('counts a lone CR (old Mac line ending) as a line break in TXT', async () => {
    const r = await proseText('txt', enc('A\rB\r\rC\r\nD'));
    expect(lines(r)).toEqual(['A', 'B', '', 'C', 'D']);
    if (r.ok) {
      expect(r.doc.locations).toEqual([
        { line: 1 },
        { line: 2 },
        undefined,
        { line: 4 },
        { line: 5 },
      ]);
    }
  });

  it('reads DOCX paragraphs', async () => {
    const r = await proseText('docx', minimalDocx(['Welcome', 'Terms apply']));
    expect(lines(r)).toEqual(['Welcome', '', 'Terms apply']);
    if (r.ok) expect(r.doc.locations).toEqual([{ paragraph: 1 }, undefined, { paragraph: 2 }]);
  });

  it('reads PDF pages with page and line locations', async () => {
    const r = await proseText('pdf', minimalPdf([['Weekly spins', '50 spins'], ['Terms']]));
    expect(lines(r)).toEqual(['Weekly spins', '50 spins', '', 'Terms']);
    if (!r.ok) return;
    expect(r.doc.locations).toEqual([
      { page: 1, line: 1 },
      { page: 1, line: 2 },
      undefined,
      { page: 2, line: 1 },
    ]);
    expect(r.pagesWithoutText).toEqual([]);
  });

  it('fails for an image-only PDF', async () => {
    expect(await proseText('pdf', minimalPdf([null]))).toEqual({
      ok: false,
      reason: 'This PDF holds only images, no text. Scanned documents are not supported.',
    });
  });

  it('reports pages without text and reads the rest', async () => {
    const r = await proseText('pdf', minimalPdf([['A'], null]));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pagesWithoutText).toEqual([2]);
  });

  it('fails for a truncated PDF with the pdf.js message', async () => {
    const r = await proseText('pdf', minimalPdf([['A']]).slice(0, 40));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/^the PDF cannot be read: .+/);
  });

  it('fails for a password-protected PDF', async () => {
    expect(await proseText('pdf', minimalPdf([['A']], { encrypted: true }))).toEqual({
      ok: false,
      reason: 'the PDF is password-protected',
    });
  });

  it('fails for an empty TXT or DOCX', async () => {
    const empty = { ok: false, reason: 'the document has no text' };
    expect(await proseText('txt', enc('  \n\n '))).toEqual(empty);
    expect(await proseText('docx', minimalDocx([]))).toEqual(empty);
  });

  it('fails for TXT that is not valid text', async () => {
    const r = await proseText('txt', new Uint8Array([0xff, 0xfe, 0x00]));
    expect(r).toEqual({ ok: false, reason: 'the text file is not valid text' });
  });
});
