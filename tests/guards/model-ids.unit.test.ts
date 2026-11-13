import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, sourceFiles } from './source-files.ts';

/** CLAUDE.md rule 9: model ids live in exactly one module. */
const MODELS_MODULE = 'packages/domain/src/models.ts';

/**
 * Model id shapes from the providers this project could plausibly call.
 * Built from parts so this file never contains a literal id and cannot match itself.
 */
const MODEL_ID = new RegExp(
  [
    'cl' + 'aude-(?:opus|sonnet|haiku|fable|instant|\\d)[\\w.-]*',
    'g' + 'pt-\\d[\\w.-]*',
    'gem' + 'ini-\\d[\\w.-]*',
  ].join('|'),
  'g',
);

function findModelIds(text: string): string[] {
  return text.match(MODEL_ID) ?? [];
}

describe('model id guard', () => {
  it('detects model ids in text (the pattern is not vacuous)', () => {
    const sample = `const m = '${'cl' + 'aude'}-sonnet-5-5'; const n = "${'g' + 'pt'}-4o";`;
    expect(findModelIds(sample)).toHaveLength(2);
    expect(findModelIds('no model here, just claude the name')).toEqual([]);
  });

  it('finds the models module itself', () => {
    const files = sourceFiles();
    expect(files).toContain(MODELS_MODULE);
    const ids = findModelIds(readFileSync(join(REPO_ROOT, MODELS_MODULE), 'utf8'));
    expect(ids.length).toBeGreaterThan(0);
  });

  it('allows model ids in no other source file', () => {
    const offenders = sourceFiles()
      .filter((f) => f !== MODELS_MODULE)
      .flatMap((f) =>
        findModelIds(readFileSync(join(REPO_ROOT, f), 'utf8')).map((id) => `${f}: ${id}`),
      );

    expect(offenders).toEqual([]);
  });
});
