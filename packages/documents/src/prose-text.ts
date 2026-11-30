// Prose documents (PDF, DOCX, TXT) to one text plus a source map (S11). The text feeds the S03
// parser, so every line the model sees is also a line the source map can name.
//
// PDF and TXT keep every non-empty line of the source as its own text line, and a paragraph is a
// block of lines between blank lines. Joining the lines of a block would make one long line (a
// pdf.js page has no blank lines at all), and the parser, which picks raw_text as whole lines,
// would then quote whole blocks of unrelated terms. DOCX gives one line per paragraph, because
// mammoth returns real paragraphs. Normalisation changes no word: no hyphenated line end is
// joined and no header or footer is removed, because raw_text must stay verbatim (rule 3).
import { normaliseSpace } from '@betpromo/parser';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { decodeText } from './detect.ts';
import type { SourceLocation } from './types.ts';

export interface DocumentText {
  /** Text lines; paragraphs (PDF: also pages) separated by one blank line. */
  readonly text: string;
  /** locations[i] is where line i (0-based) came from; undefined for blank separator lines. */
  readonly locations: readonly (SourceLocation | undefined)[];
}

export type ProseRead =
  | { ok: true; doc: DocumentText; pagesWithoutText: readonly number[] }
  | { ok: false; reason: string };

const NO_TEXT = 'the document has no text';
const IMAGE_ONLY = 'This PDF holds only images, no text. Scanned documents are not supported.';

/** NFKC, soft hyphens (U+00AD) removed, whitespace collapsed. Never joins or drops words. */
export function normaliseLine(line: string): string {
  return normaliseSpace(line.normalize('NFKC').replace(/\u00AD/g, ''));
}

/**
 * A line break: CRLF, a lone CR (old Mac) or LF. A CR is a break on its own only when no LF
 * follows, so the regex cannot split one CRLF into two breaks (and so into a blank line).
 */
const LINE_BREAK = /\r\n|\r(?!\n)|\n/;
/** One or more blank lines: a line break, then (an empty or space-only line, a line break) repeated. */
const BLANK_LINES = new RegExp(`(?:${LINE_BREAK.source})(?:[ \\t]*(?:${LINE_BREAK.source}))+`);

/** Raw text split into paragraphs at blank lines (DOCX); one line break stays inside a paragraph. */
export function splitParagraphs(raw: string): string[] {
  return raw.split(BLANK_LINES);
}

interface Line {
  readonly text: string;
  readonly location: SourceLocation;
}

/**
 * The non-empty normalised lines of a raw text, in blocks split on blank lines. `at` gives the
 * location of a line from its 0-based physical index and its 1-based count among non-empty lines.
 */
function lineBlocks(
  raw: string,
  at: (index: number, nonEmpty: number) => SourceLocation,
): Line[][] {
  const blocks: Line[][] = [];
  let block: Line[] = [];
  let nonEmpty = 0;
  raw.split(LINE_BREAK).forEach((rawLine, index) => {
    const text = normaliseLine(rawLine);
    if (text === '') {
      if (block.length > 0) blocks.push(block);
      block = [];
      return;
    }
    nonEmpty++;
    block.push({ text, location: at(index, nonEmpty) });
  });
  if (block.length > 0) blocks.push(block);
  return blocks;
}

function assemble(blocks: readonly (readonly Line[])[]): DocumentText {
  const lines: string[] = [];
  const locations: (SourceLocation | undefined)[] = [];
  blocks.forEach((block, i) => {
    if (i > 0) {
      lines.push('');
      locations.push(undefined);
    }
    for (const line of block) {
      lines.push(line.text);
      locations.push(line.location);
    }
  });
  return { text: lines.join('\n'), locations };
}

function read(blocks: readonly (readonly Line[])[]): ProseRead {
  if (blocks.length === 0) return { ok: false, reason: NO_TEXT };
  return { ok: true, doc: assemble(blocks), pagesWithoutText: [] };
}

function txtText(raw: string): ProseRead {
  return read(lineBlocks(raw, (index) => ({ line: index + 1 })));
}

async function pdfText(bytes: Uint8Array): Promise<ProseRead> {
  let pages: string[];
  try {
    // pdf.js may take over the buffer, so give it a copy.
    const pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
    pages = (await extractText(pdf, { mergePages: false })).text;
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      return { ok: false, reason: 'the PDF is password-protected' };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `the PDF cannot be read: ${message}` };
  }
  const blocks: Line[][] = [];
  const pagesWithoutText: number[] = [];
  pages.forEach((pageText, i) => {
    const page = i + 1;
    const found = lineBlocks(pageText, (_index, line) => ({ page, line }));
    if (found.length === 0) pagesWithoutText.push(page);
    blocks.push(...found);
  });
  if (blocks.length === 0) return { ok: false, reason: pages.length === 0 ? NO_TEXT : IMAGE_ONLY };
  return { ok: true, doc: assemble(blocks), pagesWithoutText };
}

/** DOCX paragraphs: mammoth separates them by blank lines; a paragraph's lines join by a space. */
async function docxText(bytes: Uint8Array): Promise<ProseRead> {
  let raw: string;
  try {
    raw = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `the DOCX cannot be read: ${message}` };
  }
  const paragraphs = splitParagraphs(raw)
    .map(normaliseLine)
    .filter((p) => p !== '');
  return read(paragraphs.map((text, i) => [{ text, location: { paragraph: i + 1 } }]));
}

/** Reads a prose document into one text and its source map. */
export async function proseText(
  format: 'pdf' | 'docx' | 'txt',
  bytes: Uint8Array,
): Promise<ProseRead> {
  if (format === 'pdf') return pdfText(bytes);
  if (format === 'docx') return docxText(bytes);
  const decoded = decodeText(bytes);
  if (decoded === undefined) return { ok: false, reason: 'the text file is not valid text' };
  return txtText(decoded);
}
