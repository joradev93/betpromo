import { cn } from '@/lib/cn.ts';

/**
 * The "gap" mark: a line competitors cover and the operator does not. One look everywhere it
 * shows (/compare and its line pages): a light red fill, a red border and red text, so it stands out
 * (owner request, 2026-12-01). The word carries the meaning; colour only repeats it.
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
        'inline-flex items-center rounded-sm border border-danger/40 bg-danger/10 px-1.5 py-0.5 text-xs font-medium text-danger',
        className,
      )}
    >
      {children}
    </span>
  );
}
