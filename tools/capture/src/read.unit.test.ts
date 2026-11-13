import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectedFileSchema } from '../../../scripts/eval/fixtures.ts';
import { readingText, writeReadingFiles } from './read.ts';

describe('readingText', () => {
  it('drops script, style, noscript, svg and template content', () => {
    const html =
      '<html><head><title>T</title><style>.a{}</style></head><body>' +
      '<script>var token = 1;</script><noscript>enable js</noscript>' +
      '<svg><text>icon</text></svg><template><p>hidden tpl</p></template>' +
      '<p>Visible</p></body></html>';
    expect(readingText(html)).toBe('Visible');
  });

  it('does not show the doctype as text', () => {
    expect(readingText('<!doctype html>\n<html><body><p>Visible</p></body></html>')).toBe(
      'Visible',
    );
    expect(readingText('<!DOCTYPE html PUBLIC "x"><p>Visible</p>')).toBe('Visible');
  });

  it('puts block elements on their own lines and joins inline text', () => {
    const html = '<div><p>Get <b>10%</b> back</p><p>Max <span>€50</span></p></div>';
    expect(readingText(html)).toBe('Get 10% back\nMax €50');
  });

  it('marks headings and list items', () => {
    const html =
      '<h1>Welcome</h1><h3>How to qualify?</h3><ul><li>Sign up</li><li>Deposit £10</li></ul>';
    expect(readingText(html)).toBe('# Welcome\n\n### How to qualify?\n- Sign up\n- Deposit £10');
  });

  it('decodes HTML entities', () => {
    expect(readingText('<p>Terms &amp; conditions &euro;5 &lt;18&gt;</p>')).toBe(
      'Terms & conditions €5 <18>',
    );
  });

  it('shows images by alt text, or by file name when alt is empty', () => {
    const html =
      '<img src="/a/b/welcome-offer.webp?v=2" alt="Welcome offer"><img src="https://x.com/i/promo-1.png" alt="">';
    expect(readingText(html)).toBe('[image: Welcome offer]\n[image file: promo-1.png]');
  });

  it('turns <br> into a line break and collapses whitespace and blank lines', () => {
    const html = '<p>Line   one<br>Line\n\t two</p>\n\n\n<div></div><div>  </div><p>Three</p>';
    expect(readingText(html)).toBe('Line one\nLine two\nThree');
  });

  it('keeps table cells apart', () => {
    const html =
      '<table><tr><td>Legs</td><td>Boost</td></tr><tr><td>4</td><td>5%</td></tr></table>';
    expect(readingText(html)).toBe('Legs | Boost\n4 | 5%');
  });
});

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
