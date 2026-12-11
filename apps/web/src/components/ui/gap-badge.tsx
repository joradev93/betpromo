import { cn } from '@/lib/cn.ts';

/** The gap mark's colours (the warning status colour), shared with the other line marks (`line-badge.tsx`). */
export const GAP_LOOK = 'border-warning/40 bg-warning/10 text-warning';

/**
 * The "gap" mark: a line competitors cover and the operator does not. One look everywhere it
 * shows (/compare and its line pages): the warning colour, a light fill, a border and full-colour text,
 * so it stands out (owner requests, 2026-12-01; yellow, not red, 2026-12-08, to match the gap rows). The word carries the meaning; colour only repeats it.
 */
export function GapBadge({
  className,
  children = 'gap',
}: {
  readonly className?: string;
  readonly children?: string;
}) {
  return (
    <span
      data-gap-badge=""
      className={cn(
        'inline-flex items-center rounded-sm border px-1.5 py-0.5 text-xs font-medium',
        GAP_LOOK,
        className,
      )}
    >
      {children}
    </span>
  );
}
