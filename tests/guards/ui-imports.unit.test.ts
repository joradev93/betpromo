import { describe, expect, it } from 'vitest';
import { uiSources } from './ui-source.ts';

/**
 * One import style in the web app, as in the rest of the repo: a local or `@/` import names its
 * file with the extension (`@/lib/cn.ts`, `./button.tsx`), never without it.
 */
const LOCAL_IMPORT =
  /\bfrom\s+['"]((?:\.{1,2}|@)\/[^'"]+)['"]|\bimport\s+['"]((?:\.{1,2}|@)\/[^'"]+)['"]/g;
const HAS_EXTENSION = /\.(?:tsx?|css)$/;

function extensionless(text: string): string[] {
  return [...text.matchAll(LOCAL_IMPORT)]
    .map((m) => m[1] ?? m[2] ?? '')
    .filter((spec) => !HAS_EXTENSION.test(spec));
}

describe('web import style', () => {
  it('detects an import without an extension (not vacuous)', () => {
    expect(extensionless("import { cn } from '@/lib/cn';")).toEqual(['@/lib/cn']);
    expect(extensionless("import { X } from './x.tsx';\nimport '@/styles/globals.css';")).toEqual(
      [],
    );
  });

  it('every local and @/ import names its file extension', () => {
    const offenders = uiSources().flatMap((s) =>
      extensionless(s.text).map((spec) => `${s.path}: ${spec}`),
    );
    expect(offenders).toEqual([]);
  });
});
