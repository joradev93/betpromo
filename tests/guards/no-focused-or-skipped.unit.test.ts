import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, isTestFile, sourceFiles } from './source-files.ts';

/**
 * AGENTS.md rule 3: never focus, skip or comment out a test to get a green run.
 * ESLint catches the call forms; this text scan also catches what a parser does not see.
 */
const RUNNERS = '(?:it|test|describe|suite|bench|context)';
const MODIFIERS = '(?:only|skip|skipIf|runIf|todo)';
const FOCUSED_OR_SKIPPED = new RegExp(
  [
    `\\b${RUNNERS}\\s*\\.\\s*${MODIFIERS}\\b`,
    `\\b(?:fit|fdescribe|xit|xtest|xdescribe)\\s*\\(`,
  ].join('|'),
  'g',
);

function findViolations(text: string): string[] {
  return text.match(FOCUSED_OR_SKIPPED) ?? [];
}

describe('focused and skipped test guard', () => {
  it('detects focused and skipped tests (the pattern is not vacuous)', () => {
    const dot = '.';
    const samples = [
      `it${dot}only('x', () => {})`,
      `describe${dot}skip('x', () => {})`,
      `test ${dot} skipIf(true)('x', () => {})`,
      `it${dot}todo('x')`,
      `x${'it'}('x', () => {})`,
    ];
    for (const s of samples) expect(findViolations(s), s).not.toEqual([]);

    expect(findViolations(`it('only runs once', () => {})`)).toEqual([]);
    expect(findViolations(`const skip = 1; split('x')`)).toEqual([]);
  });

  it('finds test files to check', () => {
    expect(sourceFiles().filter(isTestFile).length).toBeGreaterThan(0);
  });

  it('no test file focuses or skips a test', () => {
    const offenders = sourceFiles()
      .filter(isTestFile)
      .flatMap((f) =>
        findViolations(readFileSync(join(REPO_ROOT, f), 'utf8')).map((v) => `${f}: ${v}`),
      );

    expect(offenders).toEqual([]);
  });
});
