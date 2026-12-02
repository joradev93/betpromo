/**
 * The multi-product badge says what it means (second user test, 2026-12-02: "multi" was not
 * explained).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VerticalBadge } from './vertical-badge.tsx';

describe('VerticalBadge', () => {
  it('names a multi-product offer in words and explains it on hover', () => {
    const html = renderToStaticMarkup(<VerticalBadge vertical="multi" />);
    expect(html).toContain('>multi-product<');
    // A label shown at once on hover: the browser's own title tooltip came too late (user test 3).
    expect(html).toMatch(
      /<span[^>]*data-badge-tip=""[^>]*group-hover:opacity-100[^>]*>One offer that covers more than one product, such as casino and sports<\/span>/,
    );
  });

  it('keeps a product badge as it is', () => {
    const html = renderToStaticMarkup(<VerticalBadge vertical="casino" />);
    expect(html).toContain('>casino<');
    expect(html).not.toContain('data-badge-tip');
  });
});
