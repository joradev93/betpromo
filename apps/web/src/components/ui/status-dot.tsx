import { STATUS_DOT_CLASS, type Status } from '@/design/semantics.ts';

/**
 * A 6px status dot in a semantic colour (design brief §7 "Status dots"). The label is read by
 * screen readers; colour is never the only carrier of meaning (§10). Leave the label out only when
 * visible text next to the dot already says the same thing.
 */
export function StatusDot({
  status,
  label,
}: {
  readonly status: Status | 'neutral';
  readonly label?: string;
}) {
  return (
    <span className="inline-flex items-center" data-status={status}>
      <span aria-hidden="true" className={`size-1.5 rounded-[3px] ${STATUS_DOT_CLASS[status]}`} />
      {label === undefined ? null : <span className="sr-only">{label}</span>}
    </span>
  );
}
