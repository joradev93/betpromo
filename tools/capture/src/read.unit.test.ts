import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectedFileSchema } from '../../../scripts/eval/fixtures.ts';
import { writeReadingFiles } from './read.ts';

describe('writeReadingFiles', () => {
  let dir: string;

  const META = {
    url: 'https://stake.com/promotions/promotion/x',
    captured_at: '2026-11-13T12:00:00.000Z',
    viewport: { width: 1512, height: 742 },
    notes: 'Item page, logged out',
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'betpromo-read-'));
    writeFileSync(
      join(dir, 'page.html'),
      '<html><head><title>Promo X</title></head><body><h1>Promo X</h1><p>Get 10% back</p></body></html>',
    );
    writeFileSync(join(dir, 'meta.json'), JSON.stringify(META));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes reading.md with the source details and the page text', () => {
    writeReadingFiles(dir);
    const md = readFileSync(join(dir, 'reading.md'), 'utf8');
    expect(md).toContain(META.url);
    expect(md).toContain(META.captured_at);
    expect(md).toContain(META.notes);
    expect(md).toContain('Page title: Promo X');
    expect(md).toContain('# Promo X\nGet 10% back');
    expect(md).toMatch(/not ground truth/i);
  });

  it('writes an expected.draft.json that fails validation until a human fills it in', () => {
    writeReadingFiles(dir);
    const draft: unknown = JSON.parse(readFileSync(join(dir, 'expected.draft.json'), 'utf8'));
    expect(expectedFileSchema.safeParse(draft).success).toBe(false);
    expect(JSON.stringify(draft)).toContain('TODO');
  });

  it('never creates expected.json', () => {
    writeReadingFiles(dir);
    expect(existsSync(join(dir, 'expected.json'))).toBe(false);
  });

  it('never overwrites an existing draft', () => {
    writeFileSync(join(dir, 'expected.draft.json'), '{"my":"work"}');
    writeReadingFiles(dir);
    expect(readFileSync(join(dir, 'expected.draft.json'), 'utf8')).toBe('{"my":"work"}');
  });

  it('writes no draft when expected.json already exists, and leaves it untouched', () => {
    writeFileSync(join(dir, 'expected.json'), '{"human_count":1}');
    writeReadingFiles(dir);
    expect(existsSync(join(dir, 'expected.draft.json'))).toBe(false);
    expect(readFileSync(join(dir, 'expected.json'), 'utf8')).toBe('{"human_count":1}');
  });

  it('regenerates reading.md on a second run', () => {
    writeReadingFiles(dir);
    writeFileSync(join(dir, 'reading.md'), 'stale');
    writeReadingFiles(dir);
    expect(readFileSync(join(dir, 'reading.md'), 'utf8')).toContain('Get 10% back');
  });

  it('refuses a directory without page.html', () => {
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    expect(() => writeReadingFiles(empty)).toThrow(/page\.html/);
  });
});
