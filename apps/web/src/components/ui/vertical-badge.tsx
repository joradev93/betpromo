import type { Vertical } from '@betpromo/domain';
import { VERTICAL_CLASS, VERTICAL_LABEL } from '@/design/semantics.ts';

/** What a multi-product offer is, on hover (second user test, 2026-12-02). */
export const MULTI_HINT = 'One offer that covers more than one product, such as casino and sports';

/**
 * A vertical's colour with its name, always together (design brief §5, §10). The multi-product
 * badge explains itself in a label shown at once on hover or focus: the browser's own title
 * tooltip came too late to be seen (third user test, 2026-12-02).
 */
export function VerticalBadge({ vertical }: { readonly vertical: Vertical }) {
  const multi = vertical === 'multi';
  return (
    <span
      data-vertical={vertical}
      {...(multi ? { tabIndex: 0 } : {})}
      className={`${multi ? 'group relative ' : ''}inline-flex items-center rounded-sm px-1.5 py-0.5 text-xs font-medium ${VERTICAL_CLASS[vertical]}`}
    >
      {VERTICAL_LABEL[vertical]}
      {multi ? (
        <span
          data-badge-tip=""
          role="tooltip"
          className="pointer-events-none absolute top-full left-0 z-20 mt-1 w-max max-w-64 rounded-sm bg-surface px-2 py-1 text-xs font-normal text-primary opacity-0 shadow-card transition-opacity duration-150 ease-out group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {MULTI_HINT}
        </span>
      ) : null}
    </span>
  );
}
