import { cn } from '@/lib/cn.ts';
import { GAP_LOOK } from './gap-badge.tsx';

/**
 * Where you stand on a comparison line (owner request, 2026-12-03): `gap` (competitors offer it, you
 * do not), `only_you` (you offer it, no competitor does) or `matched` (you and a competitor both
 * offer it). The word carries the meaning; colour only repeats it, like the row's tint.
 */
export type LineStatus = 'gap' | 'only_you' | 'matched';

const WORDS: Readonly<Record<LineStatus, string>> = {
  gap: 'gap',
  only_you: 'only you',
  matched: 'matched',
};

const LOOK: Readonly<Record<LineStatus, string>> = {
  gap: GAP_LOOK,
  only_you: 'border-success/40 bg-success/10 text-success',
  matched: 'border-default bg-canvas text-secondary',
};

export function LineBadge({
  status,
  className,
}: {
  readonly status: LineStatus;
  readonly className?: string;
}) {
  return (
    <span
      data-line-badge={status}
      {...(status === 'gap' ? { 'data-gap-badge': '' } : {})}
      className={cn(
        'inline-flex items-center rounded-sm border px-1.5 py-0.5 text-xs font-medium',
        LOOK[status],
        className,
      )}
    >
      {WORDS[status]}
    </span>
  );
}
