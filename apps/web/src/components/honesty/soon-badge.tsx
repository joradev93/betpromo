import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge.tsx';

/**
 * A feature that is not available yet (design brief §7a "Unavailable features are visible, not
 * hidden", decision 33): the option stays in position at 40% opacity, disabled, with a "soon"
 * badge. Direction without a date. The wrapper is `inert`, so a wrapped button cannot be focused
 * or clicked — it only looks disabled if it truly is.
 */
export function SoonBadge({ children }: { readonly children: ReactNode }) {
  return (
    <span
      data-honesty="soon"
      aria-disabled="true"
      inert
      className="inline-flex cursor-not-allowed items-center gap-2 opacity-40"
    >
      {children}
      <Badge>soon</Badge>
    </span>
  );
}
