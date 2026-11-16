import {
  Columns3,
  LayoutDashboard,
  type LucideIcon,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';

export interface NavItem {
  readonly label: string;
  readonly href: string;
  readonly icon: LucideIcon;
  /**
   * Not available yet: shown in place, disabled, with a "soon" badge (design brief §7a,
   * decision 33). Compliance waits for S06, which the owner put on hold (2026-11-16).
   */
  readonly soon?: true;
}

/**
 * The sidebar sections (design brief §6). The pages arrive in S10b–S10d (plan ruling R7);
 * Settings sits after a 1px rule.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Competitors', href: '/competitors', icon: Users },
  { label: 'Compare', href: '/compare', icon: Columns3 },
  { label: 'Compliance', href: '/compliance', icon: ShieldCheck, soon: true },
  { label: 'Generate', href: '/generate', icon: Sparkles },
  { label: 'Settings', href: '/settings', icon: Settings },
];

/** Index of the first item after the divider. */
export const NAV_DIVIDER_BEFORE = NAV_ITEMS.findIndex((i) => i.href === '/settings');
