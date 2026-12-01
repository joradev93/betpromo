import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, isTestFile, sourceFiles } from './source-files.ts';

/**
 * The e2e scan worker (apps/worker/src/test/serve-fake.ts, S10f) is a test-only entry: a scripted
 * model in place of the Claude API. No product file may import it (spec §9: no test hook reachable
 * in a production build); only tests and the Playwright config start it. And it never loads `.env`
 * or builds the real model client.
 */
const FAKE_WORKER = 'apps/worker/src/test/serve-fake.ts';
/** An import of it (static or dynamic); a mention in a comment or a command line is not one. */
const REFERENCE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"][^'"]*serve-fake[^'"]*['"]/;

describe('e2e scan worker isolation', () => {
  it('detects a reference to the fake worker (the pattern is not vacuous)', () => {
    expect(REFERENCE.test(`import { x } from './test/${'serve-fake'}.ts';`)).toBe(true);
    expect(REFERENCE.test(`await import('../src/test/${'serve-fake'}.ts');`)).toBe(true);
    expect(REFERENCE.test(`import './test/${'serve-fake'}.ts';`)).toBe(true);
    expect(REFERENCE.test(`import { serveLoop } from './serve.ts';`)).toBe(false);
    expect(REFERENCE.test(`// the e2e worker (test/${'serve-fake'}.ts)`)).toBe(false);
  });

  it('finds the fake worker', () => {
    expect(sourceFiles()).toContain(FAKE_WORKER);
  });

  it('only tests import it (the Playwright config starts it as a command)', () => {
    const offenders = sourceFiles().filter(
      (f) =>
        f !== FAKE_WORKER &&
        !isTestFile(f) &&
        REFERENCE.test(readFileSync(join(REPO_ROOT, f), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('never loads .env and never builds the real model client', () => {
    const source = readFileSync(join(REPO_ROOT, FAKE_WORKER), 'utf8');
    expect(source).not.toMatch(/loadEnvFile|anthropicClient|from 'dotenv'/);
  });
});
