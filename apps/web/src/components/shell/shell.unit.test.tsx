import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DESKTOP_ONLY_MESSAGE, DesktopOnly } from './desktop-only.tsx';
import { NAV_ITEMS } from './nav.ts';
import { SIDEBAR_COOKIE, Sidebar, sidebarCookie } from './sidebar.tsx';
import { TopBar } from './top-bar.tsx';

const noop = (): void => undefined;
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Design brief §6 "Layout" and §8 (desktop only). */
describe('navigation', () => {
  it('has the brief’s sections in order, Settings last', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual([
      'Dashboard',
      'Competitors',
      'Scan',
      'Compare',
      'Compliance',
      'Schedule',
      'Settings',
    ]);
  });

  it('marks Schedule as a coming-soon page that is still a link', () => {
    const schedule = NAV_ITEMS.find((i) => i.href === '/schedule');
    expect(schedule?.comingSoon).toBe(true);
    expect(schedule?.soon).toBeUndefined();
  });
});

describe('Sidebar', () => {
  const expanded = renderToStaticMarkup(
    <Sidebar collapsed={false} activeHref="/compare" onToggle={noop} />,
  );
  const collapsed = renderToStaticMarkup(
    <Sidebar collapsed activeHref="/compare" onToggle={noop} />,
  );

  it('is 260px wide, and 80px when collapsed (light theme)', () => {
    expect(expanded).toMatch(/w-\[260px\]/);
    expect(collapsed).toMatch(/\bw-20\b/);
  });

  it('keeps an accessible name on every item in both states', () => {
    for (const html of [expanded, collapsed]) {
      for (const item of NAV_ITEMS) expect(html).toContain(`aria-label="${item.label}"`);
    }
  });

  it('marks the active item as a white card with a teal icon tile', () => {
    const active = /<a[^>]*aria-current="page"[^>]*>[\s\S]*?<\/a>/.exec(expanded)?.[0] ?? '';
    expect(active).toContain('aria-label="Compare"');
    expect(active).toMatch(/bg-surface/);
    expect(active).toMatch(/shadow-card/);
    expect(active).toMatch(/rounded-icon[^"]*bg-accent\b|bg-accent\b[^"]*rounded-icon/);
  });

  it('gives inactive items a white tile with a teal icon, not a teal tile', () => {
    const inactive = /<a[^>]*aria-label="Dashboard"[^>]*>[\s\S]*?<\/a>/.exec(expanded)?.[0] ?? '';
    expect(inactive).not.toMatch(/aria-current/);
    expect(inactive).toMatch(/rounded-icon[^"]*bg-surface|bg-surface[^"]*rounded-icon/);
    expect(inactive).toMatch(/text-accent-text/);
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
    expect(expanded).toMatch(/border-t border-default/);
    expect(expanded).not.toMatch(/<h[1-6]/);
  });
});

describe('TopBar', () => {
  const html = renderToStaticMarkup(
    <TopBar projectName="Northbet" avatarInitials="JK" unread onOpenPalette={noop} />,
  );

  it('is 64px high with the project, the ⌘K search box, the bell and the avatar', () => {
    expect(html).toMatch(/\bh-16\b/);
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

  it('marks the product as beta right after the project name, outside its link', () => {
    const badge = /<span[^>]*data-beta-badge[^>]*>Beta<\/span>/.exec(html)?.[0];
    expect(badge).toBeDefined();
    expect(text(html)).toMatch(/Northbet Beta/);
    expect(/<a[^>]*>Northbet<\/a>/.exec(html)).not.toBeNull();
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

describe('the sidebar toggle (S10h)', () => {
  const expanded = renderToStaticMarkup(
    <Sidebar collapsed={false} activeHref="/compare" onToggle={noop} />,
  );
  const collapsed = renderToStaticMarkup(
    <Sidebar collapsed activeHref="/compare" onToggle={noop} />,
  );

  it('is the first thing in the sidebar, before every section', () => {
    const inner = expanded.replace(/^<nav[^>]*>/, '');
    expect(inner.startsWith('<button')).toBe(true);
    expect(inner.indexOf('aria-label="Collapse sidebar"')).toBeLessThan(inner.indexOf('Dashboard'));
  });

  it('says Collapse in words when open, and keeps its name when collapsed', () => {
    expect(
      text(
        expanded.match(/<button[^>]*aria-label="Collapse sidebar"[^>]*>.*?<\/button>/)?.[0] ?? '',
      ),
    ).toContain('Collapse');
    expect(collapsed).toContain('aria-label="Expand sidebar"');
  });

  it('collapsed, names every item in a label shown on hover (second user test, 2026-12-02)', () => {
    const tips = [...collapsed.matchAll(/<span[^>]*data-nav-tip=""[^>]*>(.*?)<\/span>/g)].map((m) =>
      text(m[1] ?? '').trim(),
    );
    for (const item of NAV_ITEMS) {
      expect(tips.some((t) => t.startsWith(item.label))).toBe(true);
    }
    expect(collapsed).toMatch(/data-nav-tip=""[^>]*group-hover:opacity-100/);
    // The expand button too (third user test, 2026-12-02).
    expect(tips).toContain('Expand sidebar');
    expect(expanded).not.toContain('data-nav-tip');
  });

  it('is remembered in a cookie for a year', () => {
    expect(sidebarCookie(true)).toBe(
      `${SIDEBAR_COOKIE}=collapsed; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
    expect(sidebarCookie(false)).toBe(
      `${SIDEBAR_COOKIE}=expanded; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
  });
});
