import type { Vertical } from '@betpromo/domain';
import { VERTICAL_CLASS, VERTICAL_LABEL } from '@/design/semantics.ts';

/** A vertical's colour with its name, always together (design brief §5, §10). */
export function VerticalBadge({ vertical }: { readonly vertical: Vertical }) {
  return (
    <span
      data-vertical={vertical}
      className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-xs font-medium ${VERTICAL_CLASS[vertical]}`}
    >
      {VERTICAL_LABEL[vertical]}
    </span>
  );
}
