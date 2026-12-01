import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RescanNote, productFor } from './rescan-note.tsx';

describe('productFor', () => {
  it('finds the added product of a vertical, never for multi', () => {
    expect(productFor('live_casino', ['live_casino'])).toBe('live_casino');
    expect(productFor('casino', ['live_casino'])).toBeUndefined();
    expect(productFor('multi', ['casino', 'live_casino'])).toBeUndefined();
    expect(productFor('casino', [])).toBeUndefined();
  });
});

describe('RescanNote', () => {
  it('names the product and links to the scan start', () => {
    const html = renderToStaticMarkup(<RescanNote product="live_casino" />);
    expect(html).toContain(
      'Your competitors haven&#x27;t been read for live casino promotions yet — this comparison is incomplete until they are.',
    );
    expect(html).toContain('href="/scan?start=1"');
  });
});
