import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from './repo-root.ts';
import { loadRootEnv, rootEnvPath } from './root-env.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function envFile(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'betpromo-root-env-'));
  dirs.push(dir);
  const path = join(dir, '.env');
  writeFileSync(path, text);
  return path;
}

describe('loadRootEnv (the web app reads the BETPROMO_ settings of the repo-root .env)', () => {
  it('loads only BETPROMO_ keys and the API key: never any other variable', () => {
    const path = envFile(
      [
        'DATABASE_URL=postgres://elsewhere',
        'ANTHROPIC_API_KEY=sk-test-not-real',
        'BETPROMO_SCAN_RUN_LIMIT_USD=2.5',
        'BETPROMO_SCAN_MONTH_LIMIT_USD=7',
        '# BETPROMO_SCAN_MAX_MODEL_CALLS=40',
        'XBETPROMO_OTHER=1',
      ].join('\n'),
    );
    const env: Record<string, string | undefined> = {};
    loadRootEnv(path, env);
    expect(env).toEqual({
      ANTHROPIC_API_KEY: 'sk-test-not-real',
      BETPROMO_SCAN_RUN_LIMIT_USD: '2.5',
      BETPROMO_SCAN_MONTH_LIMIT_USD: '7',
    });
  });

  it('copies ANTHROPIC_API_KEY and no other non-BETPROMO key', () => {
    const path = envFile('ANTHROPIC_API_KEY=k\nOTHER=x\nBETPROMO_A=1\n');
    const env: Record<string, string | undefined> = {};
    loadRootEnv(path, env);
    expect(env).toEqual({ ANTHROPIC_API_KEY: 'k', BETPROMO_A: '1' });
    expect(env).not.toHaveProperty('OTHER');
  });

  it('does not overwrite an ANTHROPIC_API_KEY that is already set', () => {
    const path = envFile('ANTHROPIC_API_KEY=from-file\n');
    const env: Record<string, string | undefined> = { ANTHROPIC_API_KEY: 'from-shell' };
    loadRootEnv(path, env);
    expect(env).toEqual({ ANTHROPIC_API_KEY: 'from-shell' });
  });

  it('never overrides a variable already set (the shell, the e2e servers)', () => {
    const path = envFile('BETPROMO_SCAN_RUN_LIMIT_USD=2.5\nBETPROMO_UPLOADS_DIR=/data/up\n');
    const env: Record<string, string | undefined> = { BETPROMO_SCAN_RUN_LIMIT_USD: '9' };
    loadRootEnv(path, env);
    expect(env).toEqual({ BETPROMO_SCAN_RUN_LIMIT_USD: '9', BETPROMO_UPLOADS_DIR: '/data/up' });
  });

  it('a missing file changes nothing', () => {
    const env: Record<string, string | undefined> = { A: '1' };
    loadRootEnv(join(tmpdir(), 'betpromo-no-such-dir', '.env'), env);
    expect(env).toEqual({ A: '1' });
  });

  it('reads the .env next to pnpm-workspace.yaml (where the worker reads it)', () => {
    expect(readFileSync(join(repoRoot(), 'pnpm-workspace.yaml'), 'utf8')).toContain('packages');
    expect(rootEnvPath()).toBe(join(repoRoot(), '.env'));
  });

  it('next.config.ts loads it at server start', () => {
    const config = readFileSync(join(repoRoot(), 'apps', 'web', 'next.config.ts'), 'utf8');
    expect(config).toMatch(/import \{ loadRootEnv \} from '\.\/src\/lib\/root-env\.ts';/);
    expect(config).toMatch(/^loadRootEnv\(\);$/m);
  });
});
