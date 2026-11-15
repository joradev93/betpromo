import type { Vertical } from '@betpromo/domain';
import { VERTICAL_LABEL } from '@/design/semantics.ts';

/**
 * A competitor with no presence in one of the operator's verticals (design brief §7a "Absent ≠
 * not offered", decision 19): a small tertiary label such as "no casino" — never an empty circle,
 * which would claim "they don't offer this".
 */
export function AbsentVertical({ vertical }: { readonly vertical: Exclude<Vertical, 'multi'> }) {
  return (
    <span data-honesty="absent-vertical" className="text-xs text-tertiary">
      {`no ${VERTICAL_LABEL[vertical]}`}
    </span>
  );
}
