'use client';

import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { CommandPalette } from './command-palette.tsx';
import { Sidebar, sidebarCookie } from './sidebar.tsx';
import { TopBar } from './top-bar.tsx';

/**
 * The app layout (design brief §6): top bar 64, the sub-header banner slot beneath it, the
 * sidebar 240 collapsing to 56, content max-width 1440. ⌘K (Ctrl+K off macOS) opens the command
 * palette; Esc closes any overlay (Radix). DOM order gives the tab order: top bar, banner,
 * sidebar, content.
 */
export function AppShell({
  projectName,
  avatarInitials,
  unread = false,
  banner,
  initialCollapsed = false,
  children,
}: {
  readonly projectName: string;
  readonly avatarInitials: string;
  readonly unread?: boolean;
  readonly banner?: ReactNode;
  /** The sidebar state the cookie remembers (S10h). */
  readonly initialCollapsed?: boolean;
  readonly children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex h-screen flex-col bg-canvas">
      <TopBar
        projectName={projectName}
        avatarInitials={avatarInitials}
        unread={unread}
        onOpenPalette={() => setPaletteOpen(true)}
      />
      {banner}
      <div className="flex min-h-0 flex-1">
        <Sidebar
          collapsed={collapsed}
          activeHref={pathname}
          onToggle={() => {
            const next = !collapsed;
            setCollapsed(next);
            document.cookie = sidebarCookie(next);
          }}
        />
        {/* relative: absolute children (sr-only labels) belong to the scrolling content; without
            it they are placed against the page and make the page itself scroll (two scrollbars).
            A size container: a screen can size a panel to the scrolling area with `cqh` units
            (the generated promotion's chat), which leaves out the top bar and any banner. */}
        <main className="relative min-w-0 flex-1 overflow-y-auto [container-type:size]">
          <div className="mx-auto max-w-[1440px] px-6 py-6">{children}</div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
