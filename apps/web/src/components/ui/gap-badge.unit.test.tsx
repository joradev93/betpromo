import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GapBadge } from './gap-badge.tsx';

/** The "gap" mark looks the same everywhere: light red fill, red border, red text. */
describe('GapBadge', () => {
  it('says "gap" with a light red fill and a red border, so it stands out', () => {
    const html = renderToStaticMarkup(<GapBadge />);
    expect(html).toMatch(/>gap<\/span>$/);
    expect(html).toContain('bg-danger/10');
    expect(html).toContain('border-danger/40');
    expect(html).toContain('text-danger');
    expect(html).toContain('data-gap-badge');
  });

  it('keeps its look next to other classes and words', () => {
    const html = renderToStaticMarkup(<GapBadge className="ml-2">fills a gap</GapBadge>);
    expect(html).toContain('ml-2');
    expect(html).toContain('bg-danger/10');
    expect(html).toContain('>fills a gap<');
  });
});
