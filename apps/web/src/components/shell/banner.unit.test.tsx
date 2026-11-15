import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { bannerCookieName } from './banner-cookie.ts';
import { SubHeaderBanner } from './sub-header-banner.tsx';

/**
 * Sub-header banner (design brief §6; spec stage 02): dismissible per session, it returns until
 * resolved. The dismissal is a session cookie, so the server renders the right state on the first
 * paint — a dismissed banner never flashes back on reload.
 */
const banner = (initiallyDismissed: boolean): string =>
  renderToStaticMarkup(
    <SubHeaderBanner
      id="product-mix-casino"
      tone="warning"
      initiallyDismissed={initiallyDismissed}
      action={<button type="button">Re-scan all</button>}
    >
      You added Casino.
    </SubHeaderBanner>,
  );

describe('SubHeaderBanner', () => {
  it('renders nothing when the session already dismissed it', () => {
    expect(banner(true)).toBe('');
  });

  it('renders the notice with its action and a close control when not dismissed', () => {
    const html = banner(false);
    expect(html).toContain('You added Casino.');
    expect(html).toContain('Re-scan all');
    expect(html).toMatch(/aria-label="Dismiss for this session"/);
    expect(html).toMatch(/border-l-warning/);
  });

  it('is a labelled region, not a live status that re-announces on every page', () => {
    const html = banner(false);
    expect(html).toMatch(
      /role="region"[^>]*aria-label="Notice"|aria-label="Notice"[^>]*role="region"/,
    );
    expect(html).not.toMatch(/role="status"/);
  });

  it('names its session cookie after the banner id', () => {
    expect(bannerCookieName('product-mix-casino')).toBe('banner-product-mix-casino');
  });
});
