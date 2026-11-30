import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DESKTOP_ONLY_MESSAGE, DesktopOnly } from './desktop-only.tsx';
import { NAV_ITEMS } from './nav.ts';
import { Sidebar } from './sidebar.tsx';
import { TopBar } from './top-bar.tsx';

const noop = (): void => undefined;
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Design brief §6 "Layout" and §8 (desktop only). */
describe('navigation', () => {
  it('has the brief’s sections in order, Settings last', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual([
      'Dashboard',
      'Competitors',
      'Compare',
      'Compliance',
      'Generate',
      'Settings',
    ]);
  });
});

describe('Sidebar', () => {
  const expanded = renderToStaticMarkup(
    <Sidebar collapsed={false} activeHref="/compare" onToggle={noop} />,
  );
  const collapsed = renderToStaticMarkup(
    <Sidebar collapsed activeHref="/compare" onToggle={noop} />,
  );

  it('is 240px wide, and 56px when collapsed', () => {
    expect(expanded).toMatch(/\bw-60\b/);
    expect(collapsed).toMatch(/\bw-14\b/);
  });

  it('keeps an accessible name on every item in both states', () => {
    for (const html of [expanded, collapsed]) {
      for (const item of NAV_ITEMS) expect(html).toContain(`aria-label="${item.label}"`);
    }
  });

  it('marks the active item with a 2px left accent border on bg-elevated', () => {
    const active = /<a[^>]*aria-current="page"[^>]*>/.exec(expanded)?.[0] ?? '';
    expect(active).toContain('aria-label="Compare"');
    expect(active).toMatch(/border-l-2/);
    expect(active).toMatch(/border-accent/);
    expect(active).toMatch(/bg-elevated/);
  });

  it('the toggle says whether the sidebar is expanded and which element it controls', () => {
    const toggle = (html: string): string =>
      /<button[^>]*aria-controls[^>]*>/.exec(html)?.[0] ?? '';
    expect(expanded).toMatch(/<nav[^>]*id="main-nav"/);
    expect(toggle(expanded)).toContain('aria-controls="main-nav"');
    expect(toggle(expanded)).toContain('aria-expanded="true"');
    expect(toggle(collapsed)).toContain('aria-expanded="false"');
  });

  it('opens Compliance as a normal link, with no soon badge', () => {
    for (const html of [expanded, collapsed]) {
      const item = /<a[^>]*aria-label="Compliance"[^>]*>/.exec(html)?.[0] ?? '';
      expect(item).toContain('href="/compliance"');
      expect(item).not.toContain('aria-disabled');
    }
    expect(expanded).not.toContain('data-honesty="soon"');
    expect(NAV_ITEMS.find((i) => i.label === 'Compliance')).not.toHaveProperty('soon');
  });

  it('divides Settings from the sections with a 1px rule, not a heading', () => {
    expect(expanded).toMatch(/border-t border-subtle/);
    expect(expanded).not.toMatch(/<h[1-6]/);
  });
});

describe('TopBar', () => {
  const html = renderToStaticMarkup(
    <TopBar projectName="Northbet" avatarInitials="JK" unread onOpenPalette={noop} />,
  );

  it('is 48px high with the project, the ⌘K search pill, the bell and the avatar', () => {
    expect(html).toMatch(/\bh-12\b/);
    expect(text(html)).toContain('Northbet');
    expect(text(html)).toContain('⌘K');
    expect(html).toMatch(/aria-label="Alerts, unread"/);
    expect(text(html)).toContain('JK');
  });

  it('shows unread alerts as an accent dot, not a red number badge', () => {
    expect(html).toMatch(/data-unread-dot[^>]*bg-accent|bg-accent[^>]*data-unread-dot/);
    expect(html).not.toMatch(/bg-danger/);
  });

  it('gives the project name and the account button a hover state (§9)', () => {
    expect(/<a[^>]*>Northbet<\/a>/.exec(html)?.[0]).toMatch(/hover:/);
    expect(/<button[^>]*aria-label="Account"[^>]*>/.exec(html)?.[0]).toMatch(/hover:/);
  });

  it('has no unread dot when nothing is unread', () => {
    const quiet = renderToStaticMarkup(
      <TopBar projectName="Northbet" avatarInitials="JK" unread={false} onOpenPalette={noop} />,
    );
    expect(quiet).not.toMatch(/data-unread-dot/);
    expect(quiet).toMatch(/aria-label="Alerts"/);
  });
});

describe('DesktopOnly', () => {
  it('shows the brief’s message below 1280px and the app from 1280px', () => {
    const html = renderToStaticMarkup(
      <DesktopOnly>
        <p>app</p>
      </DesktopOnly>,
    );
    expect(DESKTOP_ONLY_MESSAGE).toBe(
      'BetPromoAI is built for desktop. Open on a larger screen to continue.',
    );
    expect(text(html)).toContain(DESKTOP_ONLY_MESSAGE);
    expect(html).toMatch(/min-\[1280px\]:hidden/);
    expect(html).toMatch(/hidden min-\[1280px\]:block/);
  });
});

describe('TopBar account menu', () => {
  const html = renderToStaticMarkup(
    <TopBar projectName="Acme" avatarInitials="AC" unread={false} onOpenPalette={noop} />,
  );

  it('has a Log out item inside a form', () => {
    expect(text(html)).toContain('Log out');
    expect(html).toMatch(/<form[\s\S]*Log out[\s\S]*<\/form>/);
  });

  it('keeps the menu closed until the avatar is pressed', () => {
    const avatar = /<button[^>]*aria-label="Account"[^>]*>/.exec(html)?.[0] ?? '';
    expect(avatar).toContain('aria-expanded="false"');
  });
});
