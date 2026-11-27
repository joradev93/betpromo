/**
 * The parser version in the D11 skip: any change to the parser's code (or to the domain model it
 * reads into) parses every page again; a change to a test file does not.
 */
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PARSER_SOURCES, parserVersion } from './parser-version.ts';

function tree(): string {
  const root = mkdtempSync(join(tmpdir(), 'parser-version-'));
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'rules.ts'), 'export const a = 1;\n');
  writeFileSync(join(root, 'sub', 'instructions.ts'), 'export const b = 2;\n');
  writeFileSync(join(root, 'rules.unit.test.ts'), 'it("x", () => {});\n');
  return root;
}

describe('parserVersion', () => {
  it('is the same for the same files', () => {
    const root = tree();
    expect(parserVersion([root])).toBe(parserVersion([root]));
    expect(parserVersion([root])).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when a source file changes, also in a sub-folder', () => {
    const root = tree();
    const before = parserVersion([root]);
    writeFileSync(join(root, 'sub', 'instructions.ts'), 'export const b = 3;\n');
    expect(parserVersion([root])).not.toBe(before);
  });

  it('changes when a source file is added', () => {
    const root = tree();
    const before = parserVersion([root]);
    writeFileSync(join(root, 'new-rule.ts'), 'export const c = 1;\n');
    expect(parserVersion([root])).not.toBe(before);
  });

  it('ignores test files and test support (Review Focus 5)', () => {
    const root = tree();
    const before = parserVersion([root]);
    writeFileSync(join(root, 'rules.unit.test.ts'), 'it("y", () => {});\n');
    writeFileSync(join(root, 'extra.integration.test.ts'), 'it("z", () => {});\n');
    mkdirSync(join(root, 'test-support'));
    writeFileSync(join(root, 'test-support', 'make.ts'), 'export const m = 1;\n');
    expect(parserVersion([root])).toBe(before);
  });

  it('the default roots (packages/parser and packages/domain) give a version', () => {
    expect(parserVersion()).toMatch(/^[0-9a-f]{64}$/);
  });

  it('a single file can be a source, and its change counts', () => {
    const root = tree();
    const file = join(root, 'rules.ts');
    const before = parserVersion([file]);
    writeFileSync(file, 'export const a = 2;\n');
    expect(parserVersion([file])).not.toBe(before);
  });

  it('the worker code that calls the model is part of the version (final review 7)', () => {
    expect(
      PARSER_SOURCES.some((p) => p.endsWith(join('apps', 'worker', 'src', 'live-parser.ts'))),
    ).toBe(true);
  });
});
