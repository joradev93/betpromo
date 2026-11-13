/**
 * Capture formats and the import step. Dev-only: never imported by anything under apps/.
 *
 * Flow (S01 plan, D5): the bookmarklet downloads capture-<host>-<timestamp>.json from the
 * page; `pnpm capture import <file>` turns it into fixtures/<domain>-<YYYY-MM-DD>/ with
 * page.html and meta.json. expected.json is never written here: a human writes it (gate G1).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fieldSchema } from '@betpromo/domain';
import { z } from 'zod';

const viewport = z.strictObject({
  width: fieldSchema('count'),
  height: fieldSchema('count'),
});

const capturedAt = z.iso.datetime({ offset: true });

/** What the bookmarklet downloads. */
export const bundleSchema = z.strictObject({
  version: z.literal(1),
  url: fieldSchema('url'),
  captured_at: capturedAt,
  viewport,
  // Verbatim page source: may start or end with whitespace, must not be blank.
  html: z.string().refine((s) => s.trim().length > 0, 'html must not be blank'),
});
export type Bundle = z.infer<typeof bundleSchema>;

/** fixtures/<id>/meta.json — written by the capture tool, never by hand. */
export const metaSchema = z.strictObject({
  url: fieldSchema('url'),
  captured_at: capturedAt,
  viewport,
  notes: fieldSchema('text').exactOptional(),
});
export type Meta = z.infer<typeof metaSchema>;

/**
 * <domain>-<YYYY-MM-DD>, the domain lowercased without a leading "www.", the date in UTC.
 * A second capture of the same domain on the same day gets -2, a third -3 (D4).
 */
export function fixtureDirName(
  url: string,
  capturedAtIso: string,
  existing: ReadonlySet<string>,
): string {
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  const date = new Date(capturedAtIso).toISOString().slice(0, 10);
  const base = `${host}-${date}`;
  if (!existing.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!existing.has(candidate)) return candidate;
  }
}

/**
 * Validates a downloaded bundle and writes a new fixture directory with page.html and
 * meta.json. Never overwrites: an existing directory gets the next -n suffix.
 * Returns the new directory.
 */
export function importBundle(file: string, fixturesRoot: string, notes?: string): string {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} is not a JSON capture bundle: ${(error as Error).message}`, {
      cause: error,
    });
  }

  const parsed = bundleSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid capture bundle ${file}:\n${z.prettifyError(parsed.error)}`);
  }
  const bundle = parsed.data;

  const meta = metaSchema.parse({
    url: bundle.url,
    captured_at: bundle.captured_at,
    viewport: bundle.viewport,
    ...(notes === undefined ? {} : { notes }),
  });

  mkdirSync(fixturesRoot, { recursive: true });
  const existing = new Set(existsSync(fixturesRoot) ? readdirSync(fixturesRoot) : []);
  const dir = join(fixturesRoot, fixtureDirName(bundle.url, bundle.captured_at, existing));

  // Non-recursive: fails with EEXIST rather than writing into an existing fixture.
  mkdirSync(dir);
  writeFileSync(join(dir, 'page.html'), bundle.html);
  writeFileSync(join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return dir;
}
