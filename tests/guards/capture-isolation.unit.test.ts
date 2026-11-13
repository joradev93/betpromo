import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, sourceFiles } from './source-files.ts';

/**
 * tools/capture is dev-only and never bundled into the product (S01 phase file).
 * Nothing under apps/ may import it or depend on it.
 */
const CAPTURE_REFERENCE = /@betpromo\/capture|tools\/capture/;

function appFiles(): string[] {
  return sourceFiles().filter((f) => f.startsWith('apps/'));
}

describe('capture tool isolation', () => {
  it('detects a reference to the capture tool (the pattern is not vacuous)', () => {
    expect(CAPTURE_REFERENCE.test(`import { x } from '@betpromo/${'capture'}';`)).toBe(true);
    expect(CAPTURE_REFERENCE.test(`import y from '../../tools/${'capture'}/src/cli';`)).toBe(true);
    expect(CAPTURE_REFERENCE.test(`import { z } from '@betpromo/domain';`)).toBe(false);
  });

  it('finds the app sources and manifests to check', () => {
    const files = appFiles();
    expect(files).toContain('apps/web/package.json');
    expect(files).toContain('apps/worker/package.json');
    expect(files).toContain('apps/extension/package.json');
  });

  it('no file under apps/ references the capture tool', () => {
    const offenders = appFiles().filter((f) =>
      CAPTURE_REFERENCE.test(readFileSync(join(REPO_ROOT, f), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
