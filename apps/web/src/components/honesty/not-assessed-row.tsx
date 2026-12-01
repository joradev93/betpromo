import { StatusDot } from '@/components/ui/status-dot.tsx';

/**
 * An area that was not checked (design brief §7a "Not assessed ≠ passed", decision 30): an
 * uncovered jurisdiction or a rule a public page cannot reveal. A neutral row with a grey dot and
 * explicit wording — never a green tick, never left out. Without it a clean screen would also
 * silently mean "we didn't look".
 */
export function NotAssessedRow({
  subject,
  reason,
}: {
  readonly subject: string;
  readonly reason: string;
}) {
  return (
    <div
      data-honesty="not-assessed"
      className="flex items-center gap-2 border-b border-subtle px-4 py-3 text-sm"
    >
      <StatusDot status="neutral" />
      <span className="font-medium text-secondary">{subject}</span>
      <span className="text-tertiary">{reason}</span>
      <span className="ml-auto text-xs text-tertiary">Not assessed</span>
    </div>
  );
}

/**
 * The same convention at caption size, under a number such as the dashboard's Flags KPI: a count
 * of what was not assessed ("3 not assessed"), or why nothing was ("Not assessed — <reason>").
 * Grey dot, tertiary text: never a tick, never a colour that means success. It lives here so the
 * convention keeps one owner and one wording.
 */
export function NotAssessedNote({
  count,
  noun,
  reason,
}: {
  readonly count?: number;
  /** What is counted, for the count: "2 licences not assessed". */
  readonly noun?: (count: number) => string;
  readonly reason?: string;
}) {
  const words =
    count !== undefined
      ? `${String(count)}${noun === undefined ? '' : ` ${noun(count)}`} not assessed`
      : reason !== undefined
        ? `Not assessed — ${reason}`
        : 'Not assessed';
  return (
    <span
      data-honesty="not-assessed"
      className="inline-flex items-center gap-1.5 text-xs font-normal text-tertiary"
    >
      <StatusDot status="neutral" />
      <span>{words}</span>
    </span>
  );
}
