import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundleSchema, fixtureDirName, importBundle, metaSchema } from './bundle.ts';

const BUNDLE = {
  version: 1,
  url: 'https://www.vbet.am/hy/promotions',
  captured_at: '2026-11-13T09:00:00.000Z',
  viewport: { width: 1440, height: 900 },
  html: '<!doctype html>\n<html><body><h1>Promotions</h1></body></html>',
};

describe('fixtureDirName', () => {
  it('names the directory domain-date, without www', () => {
    expect(fixtureDirName(BUNDLE.url, BUNDLE.captured_at, new Set())).toBe('vbet.am-2026-11-13');
  });

  it('keeps other subdomains and lowercases the host', () => {
    expect(fixtureDirName('https://Sport.Example.COM/x', BUNDLE.captured_at, new Set())).toBe(
      'sport.example.com-2026-11-13',
    );
  });

  it('adds -2, then -3, on collision (D4)', () => {
    expect(fixtureDirName(BUNDLE.url, BUNDLE.captured_at, new Set(['vbet.am-2026-11-13']))).toBe(
      'vbet.am-2026-11-13-2',
    );
    expect(
      fixtureDirName(
        BUNDLE.url,
        BUNDLE.captured_at,
        new Set(['vbet.am-2026-11-13', 'vbet.am-2026-11-13-2']),
      ),
    ).toBe('vbet.am-2026-11-13-3');
  });

  it('uses the UTC date', () => {
    expect(fixtureDirName(BUNDLE.url, '2026-11-13T23:30:00-05:00', new Set())).toBe(
      'vbet.am-2026-11-14',
    );
  });
});

describe('schemas', () => {
  it('accepts a bundle from the bookmarklet', () => {
    expect(bundleSchema.safeParse(BUNDLE).success).toBe(true);
  });

  it.each([
    ['missing html', { ...BUNDLE, html: undefined }],
    ['empty html', { ...BUNDLE, html: '   ' }],
    ['wrong version', { ...BUNDLE, version: 2 }],
    ['relative url', { ...BUNDLE, url: '/promotions' }],
    ['bad timestamp', { ...BUNDLE, captured_at: '13/11/2026' }],
    ['fractional viewport', { ...BUNDLE, viewport: { width: 1440.5, height: 900 } }],
    ['unknown key', { ...BUNDLE, cookies: 'x' }],
  ])('rejects a bundle with %s', (_label, bundle) => {
    expect(bundleSchema.safeParse(bundle).success).toBe(false);
  });

  it('rejects empty notes in meta.json', () => {
    const { html: _html, version: _version, ...meta } = BUNDLE;
    void _html;
    void _version;
    expect(metaSchema.safeParse(meta).success).toBe(true);
    expect(metaSchema.safeParse({ ...meta, notes: '' }).success).toBe(false);
  });
});

describe('importBundle', () => {
  let work: string;
  let root: string;

  const writeBundle = (bundle: unknown): string => {
    const file = join(work, 'capture.json');
    writeFileSync(file, JSON.stringify(bundle));
    return file;
  };

  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 'betpromo-capture-'));
    root = join(work, 'fixtures');
  });

  afterEach(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it('writes page.html and meta.json and no expected.json', () => {
    const dir = importBundle(writeBundle(BUNDLE), root, 'logged out, tab "All"');

    expect(dir).toBe(join(root, 'vbet.am-2026-11-13'));
    expect(readdirSync(dir).sort()).toEqual(['meta.json', 'page.html']);
    expect(readFileSync(join(dir, 'page.html'), 'utf8')).toBe(BUNDLE.html);
    expect(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))).toEqual({
      url: BUNDLE.url,
      captured_at: BUNDLE.captured_at,
      viewport: BUNDLE.viewport,
      notes: 'logged out, tab "All"',
    });
    expect(existsSync(join(dir, 'expected.json'))).toBe(false);
  });

  it('omits notes from meta.json when none are given', () => {
    const dir = importBundle(writeBundle(BUNDLE), root);
    expect(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))).not.toHaveProperty('notes');
  });

  it('refuses an invalid bundle and writes nothing', () => {
    const file = writeBundle({ ...BUNDLE, html: undefined });
    expect(() => importBundle(file, root)).toThrow(/bundle/i);
    expect(existsSync(root) ? readdirSync(root) : []).toEqual([]);
  });

  it('refuses a file that is not JSON', () => {
    const file = join(work, 'capture.json');
    writeFileSync(file, '<html>');
    expect(() => importBundle(file, root)).toThrow(/JSON/);
  });

  it('never overwrites an existing fixture directory', () => {
    const existing = join(root, 'vbet.am-2026-11-13');
    mkdirSync(existing, { recursive: true });
    writeFileSync(join(existing, 'expected.json'), '{"human_count":3}');

    const dir = importBundle(writeBundle(BUNDLE), root);

    expect(dir).toBe(join(root, 'vbet.am-2026-11-13-2'));
    expect(readdirSync(existing)).toEqual(['expected.json']);
    expect(readFileSync(join(existing, 'expected.json'), 'utf8')).toBe('{"human_count":3}');
  });
});
