import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { cn } from '@/lib/cn.ts';
import { NAV_DIVIDER_BEFORE, NAV_ITEMS, type NavItem } from './nav.ts';

/**
 * Sidebar (design brief §6, light theme 2026-11-30): 260px on the page colour, collapsing to
 * 80px. Every item has a 30px icon tile. Active item: a white card with the soft shadow and a teal
 * tile; inactive: a white tile with a teal icon. Sections are divided by a 1px rule, not headings.
 * Collapsed items keep their accessible name.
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
      // adds the badge; collapsed (80px) has no room for a badge, so only the dimmed tile stays.
      const label = (
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-7.5 shrink-0 items-center justify-center rounded-icon bg-surface shadow-card"
          >
            <Icon className="size-3.5" />
          </span>
          {collapsed ? null : <span>{nav.label}</span>}
        </span>
      );
      return (
        <span
          key={nav.href}
          aria-label={nav.label}
          aria-disabled="true"
          title={collapsed ? `${nav.label} — not available yet` : undefined}
          className="mx-3 flex h-12 items-center rounded-md px-3 text-sm font-semibold text-tertiary"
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
          'mx-3 flex h-12 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors duration-150 ease-out',
          active
            ? 'bg-surface text-primary shadow-card'
            : 'text-tertiary hover:bg-surface hover:text-primary',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'flex size-7.5 shrink-0 items-center justify-center rounded-icon',
            active ? 'bg-accent text-on-accent' : 'bg-surface text-accent-text shadow-card',
          )}
        >
          <Icon className="size-3.5" />
        </span>
        {collapsed ? null : <span>{nav.label}</span>}
      </Link>
    );
  };

  return (
    <nav
      id="main-nav"
      aria-label="Main"
      className={cn(
        'flex shrink-0 flex-col gap-1 bg-canvas py-4 transition-[width] duration-200 ease-out',
        collapsed ? 'w-20' : 'w-[260px]',
      )}
    >
      {NAV_ITEMS.slice(0, NAV_DIVIDER_BEFORE).map(item)}
      <div className="mx-6 my-3 border-t border-default" />
      {NAV_ITEMS.slice(NAV_DIVIDER_BEFORE).map(item)}
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        aria-controls="main-nav"
        className="mx-3 mt-auto flex h-10 items-center rounded-md px-3 text-tertiary transition-colors duration-150 ease-out hover:bg-surface hover:text-primary"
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
