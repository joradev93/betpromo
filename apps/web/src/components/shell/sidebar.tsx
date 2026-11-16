import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { cn } from '@/lib/cn.ts';
import { NAV_DIVIDER_BEFORE, NAV_ITEMS, type NavItem } from './nav.ts';

/**
 * Sidebar (design brief §6): 240px, collapsing to 56px. Active item: 2px left accent border on
 * bg-elevated. Sections are divided by a 1px rule, not headings. Collapsed items keep their
 * accessible name.
 */
export function Sidebar({
  collapsed,
  activeHref,
  onToggle,
}: {
  readonly collapsed: boolean;
  readonly activeHref: string;
  readonly onToggle: () => void;
}) {
  const item = (nav: NavItem) => {
    const active = activeHref === nav.href || activeHref.startsWith(`${nav.href}/`);
    const Icon = nav.icon;
    if (nav.soon) {
      // Not available yet (design brief §7a): in place, not a link. Expanded, SoonBadge dims it and
      // adds the badge; collapsed (56px) has no room for a badge, so only the dimmed icon stays.
      const label = (
        <span className="flex items-center gap-2.5">
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          {collapsed ? null : <span>{nav.label}</span>}
        </span>
      );
      return (
        <span
          key={nav.href}
          aria-label={nav.label}
          aria-disabled="true"
          title={collapsed ? `${nav.label} — not available yet` : undefined}
          className="flex h-8 items-center border-l-2 border-transparent px-3 text-sm font-medium text-secondary"
        >
          {collapsed ? (
            <span inert className="cursor-not-allowed opacity-40">
              {label}
            </span>
          ) : (
            <SoonBadge>{label}</SoonBadge>
          )}
        </span>
      );
    }
    return (
      <Link
        key={nav.href}
        href={nav.href}
        aria-label={nav.label}
        title={collapsed ? nav.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex h-8 items-center gap-2.5 border-l-2 px-3 text-sm font-medium transition-colors duration-150 ease-out',
          active
            ? 'border-accent bg-elevated text-primary'
            : 'border-transparent text-secondary hover:bg-elevated hover:text-primary',
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        {collapsed ? null : <span>{nav.label}</span>}
      </Link>
    );
  };

  return (
    <nav
      id="main-nav"
      aria-label="Main"
      className={cn(
        'flex shrink-0 flex-col border-r border-subtle bg-surface py-2 transition-[width] duration-200 ease-out',
        collapsed ? 'w-14' : 'w-60',
      )}
    >
      {NAV_ITEMS.slice(0, NAV_DIVIDER_BEFORE).map(item)}
      <div className="my-2 border-t border-subtle" />
      {NAV_ITEMS.slice(NAV_DIVIDER_BEFORE).map(item)}
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        aria-controls="main-nav"
        className="mt-auto flex h-8 items-center px-3.5 text-tertiary transition-colors duration-150 ease-out hover:text-primary"
      >
        {collapsed ? (
          <PanelLeftOpen className="size-3.5" aria-hidden="true" />
        ) : (
          <PanelLeftClose className="size-3.5" aria-hidden="true" />
        )}
      </button>
    </nav>
  );
}
