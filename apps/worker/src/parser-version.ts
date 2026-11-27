/**
 * The parser version in the D11 skip (S08): a page whose text did not change is still parsed
 * again when the parser that read it has changed. The version is a hash of the parser's source,
 * the domain model it reads into and the worker code that calls it, so no one has to remember
 * to raise a number; an edit to a comment also counts, which costs one extra AI call per page
 * once. Test files do not count.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Folders and single files whose code decides what the parser returns. */
export const PARSER_SOURCES: readonly string[] = [
  fileURLToPath(new URL('../../../packages/parser/src', import.meta.url)),
  fileURLToPath(new URL('../../../packages/domain/src', import.meta.url)),
  fileURLToPath(new URL('./live-parser.ts', import.meta.url)),
];

const isSource = (posix: string): boolean =>
  posix.endsWith('.ts') &&
  !posix.endsWith('.test.ts') &&
  !posix.split('/').includes('test-support');

/** The source files under `root` as [posix path relative to root, absolute path], sorted. */
function files(root: string): [string, string][] {
  if (statSync(root).isFile()) return [[basename(root), root]];
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((rel): [string, string] => [rel.split(sep).join('/'), join(root, rel)])
    .filter(([posix]) => isSource(posix))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function parserVersion(sources: readonly string[] = PARSER_SOURCES): string {
  const hash = createHash('sha256');
  for (const source of sources) {
    for (const [posix, path] of files(source)) {
      hash.update(`${posix}\n`);
      hash.update(readFileSync(path));
      hash.update('\n');
    }
  }
  return hash.digest('hex');
}
