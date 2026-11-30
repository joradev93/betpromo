/**
 * Loads the document fixtures (S11): fixtures/documents/<operator>-<what>-<YYYY-MM-DD>/
 *   document.<pdf|docx|txt|csv|xlsx>  the uploaded file, unchanged
 *   meta.json                         filename, capture date, active products, optional vertical, notes
 *   expected.json                     ground truth in the item-page format (written by a person)
 *
 * Same rule as the page corpus: one bad fixture never stops the others. It becomes a problem naming
 * the fixture and why. A missing fixtures/documents/ folder is zero fixtures, not an error.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DocumentFile, DocumentFormat, MappingOverride } from '@betpromo/documents';
import { detectFormat, previewDocument } from '@betpromo/documents';
import type { ParsedPromotion } from '@betpromo/domain';
import { PRODUCTS, VERTICALS, parsePromotion } from '@betpromo/domain';
import { z } from 'zod';
import type { Expected } from '../eval/fixtures.ts';
import { expectedFileSchema } from '../eval/fixtures.ts';

export const DOCUMENT_FIXTURES_ROOT = fileURLToPath(
  new URL('../../fixtures/documents', import.meta.url),
);

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)+-\d{4}-\d{2}-\d{2}$/;
const EXTENSIONS: readonly DocumentFormat[] = ['pdf', 'docx', 'txt', 'csv', 'xlsx'];

/** meta.json. `vertical` is what a person would state when a spreadsheet has no product column. */
export const documentMetaSchema = z.strictObject({
  filename: z.string().min(1),
  captured_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD'),
  products: z.array(z.enum(PRODUCTS)).min(1),
  vertical: z.enum(VERTICALS).exactOptional(),
  notes: z.string(),
});
export type DocumentMeta = z.infer<typeof documentMetaSchema>;

/** A document fixture always holds full promotions (page: 'item'). */
export type ItemExpected = Extract<Expected, { readonly page: 'item' }>;

export interface DocumentFixture {
  readonly id: string;
  readonly dir: string;
  readonly file: DocumentFile;
  readonly format: DocumentFormat;
  readonly meta: DocumentMeta;
  readonly expected: ItemExpected;
}

export interface DocumentFixtureProblem {
  readonly id: string;
  readonly reason: string;
}

class FixtureError extends Error {}

function readJson(dir: string, file: string): unknown {
  try {
    return JSON.parse(readFileSync(join(dir, file), 'utf8'));
  } catch (error) {
    throw new FixtureError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
}

function validate<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new FixtureError(`${file} is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

function loadOne(id: string, dir: string): DocumentFixture {
  if (!NAME.test(id)) {
    throw new FixtureError('directory name must be <operator>-<what>-<YYYY-MM-DD>');
  }
  const documents = readdirSync(dir).filter((f) => f.startsWith('document.'));
  const missing = ['meta.json', 'expected.json'].filter((f) => !existsSync(join(dir, f)));
  if (documents.length === 0) missing.unshift(`document.<${EXTENSIONS.join('|')}>`);
  if (missing.length > 0) throw new FixtureError(`missing ${missing.join(', ')}`);
  if (documents.length > 1)
    throw new FixtureError(`more than one document file: ${documents.join(', ')}`);
  const documentName = documents[0] as string;
  const extension = documentName.slice('document.'.length);
  if (!EXTENSIONS.includes(extension as DocumentFormat)) {
    throw new FixtureError(
      `${documentName}: the extension must be one of ${EXTENSIONS.join(', ')}`,
    );
  }

  const meta = validate(documentMetaSchema, readJson(dir, 'meta.json'), 'meta.json');
  const parsed = validate(expectedFileSchema, readJson(dir, 'expected.json'), 'expected.json');
  if (parsed.page !== 'item') {
    throw new FixtureError('expected.json: page must be "item" for a document fixture');
  }
  const expected: ItemExpected = {
    ...parsed,
    promotions: parsed.promotions.map((p) => parsePromotion(p)),
  };

  const file: DocumentFile = {
    bytes: new Uint8Array(readFileSync(join(dir, documentName))),
    filename: meta.filename,
  };
  const detected = detectFormat(file);
  if (!detected.ok) throw new FixtureError(`${documentName}: ${detected.reason}`);
  if (detected.format !== extension) {
    throw new FixtureError(`${documentName} holds ${detected.format}, not ${extension}`);
  }
  return { id, dir, file, format: detected.format, meta, expected };
}

export async function loadDocumentFixtures(root: string = DOCUMENT_FIXTURES_ROOT): Promise<{
  fixtures: DocumentFixture[];
  problems: DocumentFixtureProblem[];
}> {
  const fixtures: DocumentFixture[] = [];
  const problems: DocumentFixtureProblem[] = [];
  if (!existsSync(root)) return { fixtures, problems };

  const ids = readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  for (const id of ids) {
    try {
      const fixture = loadOne(id, join(root, id));
      // A vertical in meta.json is applied through the spreadsheet preview, so the file must have one.
      if (fixture.meta.vertical !== undefined) {
        const preview = await previewDocument(fixture.file);
        if (preview.status !== 'preview') {
          throw new FixtureError(
            `meta.vertical is set but the file cannot be previewed: ${preview.reason}`,
          );
        }
      }
      fixtures.push(fixture);
    } catch (error) {
      if (!(error instanceof FixtureError)) throw error;
      problems.push({ id, reason: error.message });
    }
  }
  return { fixtures, problems };
}

/**
 * The mapping that states the fixture's vertical for every sheet, or undefined when meta.json states
 * none. A CSV file has one sheet keyed ''; an XLSX file is keyed by its sheet names.
 */
export async function verticalMapping(
  fixture: DocumentFixture,
): Promise<MappingOverride | undefined> {
  const { vertical } = fixture.meta;
  if (vertical === undefined) return undefined;
  const preview = await previewDocument(fixture.file);
  // The loader refuses a fixture whose preview fails, so this is a broken invariant.
  if (preview.status !== 'preview') {
    throw new Error(`${fixture.id}: the loader let through a vertical it cannot apply`);
  }
  return Object.fromEntries(preview.sheets.map((s) => [s.sheet ?? '', { vertical }]));
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const show = (v: unknown): string => (v === undefined ? '(absent)' : JSON.stringify(v));

/** Appends one line per difference between two values, at `path`. raw_text is never compared. */
function diff(actual: unknown, expected: unknown, path: string, out: string[]): void {
  if (Array.isArray(actual) && Array.isArray(expected)) {
    if (actual.length !== expected.length) {
      out.push(`${path}: ${actual.length} ≠ ${expected.length} items`);
    }
    const n = Math.min(actual.length, expected.length);
    for (let i = 0; i < n; i++) diff(actual[i], expected[i], `${path}[${i}]`, out);
    return;
  }
  if (isRecord(actual) && isRecord(expected)) {
    const keys = new Set([...Object.keys(actual), ...Object.keys(expected)]);
    for (const key of [...keys].sort()) {
      if (key === 'raw_text') continue;
      diff(actual[key], expected[key], path === '' ? key : `${path}.${key}`, out);
    }
    return;
  }
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    out.push(`${path}: ${show(actual)} ≠ ${show(expected)}`);
  }
}

/**
 * Differences between the promotions read from a spreadsheet and the person's expected ones, as
 * "actual ≠ expected" lines (owner decision G7: exact match, raw_text excepted because code builds
 * it). Promotions are matched by order. An empty list means equal.
 */
export function compareExact(
  actual: readonly ParsedPromotion[],
  expected: readonly ParsedPromotion[],
): string[] {
  const out: string[] = [];
  if (actual.length !== expected.length) {
    out.push(`${actual.length} ≠ ${expected.length} promotions`);
  }
  const n = Math.min(actual.length, expected.length);
  for (let i = 0; i < n; i++) {
    const lines: string[] = [];
    diff(actual[i], expected[i], '', lines);
    const label = `promotion ${i + 1} (${(expected[i] as ParsedPromotion).name})`;
    for (const line of lines) out.push(`${label}: ${line}`);
  }
  return out;
}
