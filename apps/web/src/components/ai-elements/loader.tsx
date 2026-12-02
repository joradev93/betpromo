import { LoaderCircle } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn.ts';

export type LoaderProps = ComponentProps<'span'>;

/**
 * AI Elements loader, restyled to BetPromo: the same turning `LoaderCircle` the scan run log shows
 * on the step being read. It marks a chat step that is running now (owner decision C5,
 * 2026-12-01); a page or a whole component that is loading shows a skeleton instead. Decorative:
 * the step label beside it says what is running. 14px, like the icons in buttons and the run log.
 */
export function Loader({ className, ...props }: LoaderProps) {
  return (
    <span
      data-slot="loader"
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center justify-center text-info', className)}
      {...props}
    >
      <LoaderCircle className="size-3.5 animate-spin" />
    </span>
  );
}
