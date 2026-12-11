import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GapBadge } from './gap-badge.tsx';

/** The "gap" mark looks the same everywhere: warning fill, border and text (yellow, owner 2026-12-08). */
describe('GapBadge', () => {
  it('says "gap" with the warning fill and border, so it stands out', () => {
    const html = renderToStaticMarkup(<GapBadge />);
    expect(html).toMatch(/>gap<\/span>$/);
    expect(html).toContain('bg-warning/10');
    expect(html).toContain('border-warning/40');
    expect(html).toContain('text-warning');
    expect(html).toContain('data-gap-badge');
  });

  it('keeps its look next to other classes and words', () => {
    const html = renderToStaticMarkup(<GapBadge className="ml-2">fills a gap</GapBadge>);
    expect(html).toContain('ml-2');
    expect(html).toContain('bg-warning/10');
    expect(html).toContain('>fills a gap<');
  });
});
