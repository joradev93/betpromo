import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from './config.ts';
import { loadMigrations } from './migrate.ts';

describe('loadMigrations', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'betpromo-load-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns files in numeric order regardless of creation order', () => {
    writeFileSync(join(dir, '0002_b.sql'), 'SELECT 2;');
    writeFileSync(join(dir, '0001_a.sql'), 'SELECT 1;');
    writeFileSync(join(dir, '0010_c.sql'), 'SELECT 10;');

    expect(loadMigrations(dir).map((m) => m.name)).toEqual([
      '0001_a.sql',
      '0002_b.sql',
      '0010_c.sql',
    ]);
  });

  it('rejects a badly named migration file', () => {
    writeFileSync(join(dir, 'init.sql'), 'SELECT 1;');
    expect(() => loadMigrations(dir)).toThrow(/NNNN_snake_case\.sql/);
  });

  it('rejects two migrations with the same number', () => {
    writeFileSync(join(dir, '0001_a.sql'), 'SELECT 1;');
    writeFileSync(join(dir, '0001_b.sql'), 'SELECT 1;');
    expect(() => loadMigrations(dir)).toThrow(/share the number 0001/);
  });

  it('accepts the repository migrations', () => {
    expect(loadMigrations(MIGRATIONS_DIR).length).toBeGreaterThan(0);
  });
});
