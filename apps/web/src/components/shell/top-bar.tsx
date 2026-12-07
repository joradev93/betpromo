import { Bell, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { logOutAction } from '@/app/(auth)/actions.ts';
import { Badge } from '@/components/ui/badge.tsx';
import { shortcutLabel } from './shortcut.ts';

const noSubscription = (): (() => void) => () => undefined;

/**
 * Top bar (design brief §6, light theme 2026-11-30): 64px on the page colour, no border; project
 * name left as the wordmark (clickable) with a "Beta" badge (owner, 2026-12-07), then on the right the ⌘K search box (~260px), the bell
 * with unread alerts as an accent dot (not a red badge), and the avatar.
 */
export function TopBar({
  projectName,
  avatarInitials,
  unread,
  onOpenPalette,
}: {
  readonly projectName: string;
  readonly avatarInitials: string;
  readonly unread: boolean;
  readonly onOpenPalette: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  // The server cannot know the platform: it renders ⌘K, and the client corrects it after hydration.
  const shortcut = useSyncExternalStore(
    noSubscription,
    () => shortcutLabel(navigator.userAgent),
    () => '⌘K',
  );
  return (
    <header className="flex h-16 shrink-0 items-center gap-6 bg-canvas px-6">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href="/dashboard"
          className="truncate rounded-sm text-sm font-bold tracking-wide text-primary uppercase transition-colors duration-150 ease-out hover:text-secondary"
        >
          {projectName}
        </Link>
        <Badge variant="accent" className="shrink-0">
          <span data-beta-badge="">Beta</span>
        </Badge>
      </div>
      <button
        type="button"
        onClick={onOpenPalette}
        className="ml-auto flex h-9 w-[260px] items-center gap-2 rounded-md border border-default bg-surface px-3 text-small text-tertiary transition-colors duration-150 ease-out hover:border-accent"
      >
        <Search className="size-3.5" aria-hidden="true" />
        <span>Search</span>
        <kbd className="ml-auto font-mono text-xs text-tertiary">{shortcut}</kbd>
      </button>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={unread ? 'Alerts, unread' : 'Alerts'}
          className="relative inline-flex size-7 items-center justify-center rounded-sm text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-primary"
        >
          <Bell className="size-3.5" aria-hidden="true" />
          {unread ? (
            <span
              data-unread-dot=""
              className="absolute right-1.5 top-1.5 size-1.5 rounded-[3px] bg-accent"
            />
          ) : null}
        </button>
        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-label="Account"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="account-menu"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex size-7 items-center justify-center rounded-sm border border-default bg-elevated text-xs font-medium text-secondary transition-colors duration-150 ease-out hover:border-strong hover:text-primary"
          >
            {avatarInitials}
          </button>
          {/* Always in the markup, hidden until opened: the item exists without script. */}
          <div
            id="account-menu"
            role="menu"
            hidden={!menuOpen}
            className="absolute right-0 top-full z-40 mt-1 w-40 rounded-md bg-overlay p-1 shadow-card"
          >
            <form action={logOutAction}>
              <button
                type="submit"
                role="menuitem"
                className="flex h-7 w-full items-center rounded-sm px-2 text-left text-small text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-primary"
              >
                Log out
              </button>
            </form>
          </div>
        </div>
      </div>
    </header>
  );
}
