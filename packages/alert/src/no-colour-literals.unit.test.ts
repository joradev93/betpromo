import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Phase S05 "Tests owed": vertical colours in the email come from the design tokens, never
// hardcoded. No colour literal may live in this package's source (D5).
const SRC = fileURLToPath(new URL('.', import.meta.url));
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/;

describe('packages/alert source', () => {
  const files = readdirSync(SRC).filter(
    (f) => /\.[cm]?[jt]sx?$|\.json$/.test(f) && !/\.test\./.test(f),
  );

  it('has source files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)('%s holds no colour literal', (file) => {
    expect(readFileSync(join(SRC, file), 'utf8')).not.toMatch(COLOUR_LITERAL);
  });
});
