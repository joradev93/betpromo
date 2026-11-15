import { cn } from '@/lib/cn.ts';

/**
 * A pulsing block in the shape of the content to come (design brief §7 "Skeletons"). Page loads
 * always show skeletons, never a spinner.
 */
export function Skeleton({ className }: { readonly className?: string }) {
  return (
    <div
      data-skeleton=""
      aria-hidden="true"
      className={cn('animate-pulse rounded-sm bg-elevated', className)}
    />
  );
}
