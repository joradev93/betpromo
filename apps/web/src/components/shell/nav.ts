import {
  CalendarClock,
  Columns3,
  LayoutDashboard,
  type LucideIcon,
  ScanSearch,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';

export interface NavItem {
  readonly label: string;
  readonly href: string;
  readonly icon: LucideIcon;
  /**
   * Not available yet: shown in place, disabled, with a "soon" badge (design brief §7a,
   * decision 33). No item is unavailable at present.
   */
  readonly soon?: true;
  /**
   * A page that is not available yet but says what it will do: a link like any other, with a
   * "soon" badge beside its name (owner decision, 2026-12-07).
   */
  readonly comingSoon?: true;
}

/**
 * The sidebar sections (design brief §6). The pages arrive in S10b–S10d (plan ruling R7);
 * Settings sits after a 1px rule. Scan (the S10d capture screen) follows Competitors, so the
 * operator can return to it at any time (owner request, 2026-11-30). Schedule (scheduled scans and
 * alerts) is a coming-soon page for now.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Competitors', href: '/competitors', icon: Users },
  { label: 'Scan', href: '/scan', icon: ScanSearch },
  { label: 'Compare', href: '/compare', icon: Columns3 },
  {
    label: 'Compliance',
    href: '/compliance',
    icon: ShieldCheck,
    ...(COMPLIANCE_REVIEW ? {} : { comingSoon: true as const }),
  },
  { label: 'Schedule', href: '/schedule', icon: CalendarClock, comingSoon: true },
  { label: 'Settings', href: '/settings', icon: Settings },
];

/** Index of the first item after the divider. */
export const NAV_DIVIDER_BEFORE = NAV_ITEMS.findIndex((i) => i.href === '/settings');
