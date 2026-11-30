import {
  Columns3,
  LayoutDashboard,
  type LucideIcon,
  ScanSearch,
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
   * decision 33). No item is unavailable at present.
   */
  readonly soon?: true;
}

/**
 * The sidebar sections (design brief §6). The pages arrive in S10b–S10d (plan ruling R7);
 * Settings sits after a 1px rule. Scan (the S10d capture screen) follows Competitors, so the
 * operator can return to it at any time (owner request, 2026-11-30).
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Competitors', href: '/competitors', icon: Users },
  { label: 'Scan', href: '/scan', icon: ScanSearch },
  { label: 'Compare', href: '/compare', icon: Columns3 },
  { label: 'Compliance', href: '/compliance', icon: ShieldCheck },
  { label: 'Generate', href: '/generate', icon: Sparkles },
  { label: 'Settings', href: '/settings', icon: Settings },
];

/** Index of the first item after the divider. */
export const NAV_DIVIDER_BEFORE = NAV_ITEMS.findIndex((i) => i.href === '/settings');
