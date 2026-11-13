import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { bookmarkletSource, bookmarkletUrl } from './bookmarklet.ts';
import { bundleSchema } from './bundle.ts';

/** Runs the bookmarklet against a minimal fake page and returns what it downloaded. */
function runOnFakePage(): { filename: string; bundle: unknown } {
  let downloaded: { filename: string; text: string } | undefined;
  const link = {
    href: '',
    download: '',
    click() {
      downloaded = { filename: this.download, text: blobText };
    },
    remove() {},
  };
  let blobText = '';
  const context = {
    location: { href: 'https://www.vbet.am/hy/promotions', hostname: 'www.vbet.am' },
    innerWidth: 1440,
    innerHeight: 900,
    document: {
      documentElement: { outerHTML: '<html><body><h1>Promos</h1></body></html>' },
      body: { appendChild() {} },
      createElement: () => link,
    },
    // Called with `new` by the bookmarklet; only records the text it was given.
    Blob: function FakeBlob(parts: string[]) {
      blobText = parts.join('');
    },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    setTimeout: () => 0,
    Date,
    JSON,
  };
  runInNewContext(bookmarkletSource(), context);
  if (downloaded === undefined) throw new Error('bookmarklet did not download anything');
  return { filename: downloaded.filename, bundle: JSON.parse(downloaded.text) };
}

describe('bookmarklet', () => {
  it('downloads a bundle the import step accepts', () => {
    const { filename, bundle } = runOnFakePage();
    expect(bundleSchema.safeParse(bundle).success).toBe(true);
    expect(filename).toMatch(/^capture-vbet\.am-\d{4}-\d{2}-\d{2}T[\d-]+Z\.json$/);
  });

  it('prefixes the doctype the DOM does not keep', () => {
    const { bundle } = runOnFakePage();
    expect((bundle as { html: string }).html).toBe(
      '<!doctype html>\n<html><body><h1>Promos</h1></body></html>',
    );
  });

  it('builds a javascript: URL that decodes back to the source', () => {
    const url = bookmarkletUrl();
    expect(url.startsWith('javascript:')).toBe(true);
    expect(decodeURIComponent(url.slice('javascript:'.length))).toContain('outerHTML');
  });
});
