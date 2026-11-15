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
