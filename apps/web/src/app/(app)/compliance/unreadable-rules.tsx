import Link from 'next/link';
import { Button } from '@/components/ui/button.tsx';

/** "One of your rules could not be read." / "2 of your rules could not be read." */
export const unreadableRulesLine = (n: number): string =>
  n === 1
    ? 'One of your rules could not be read.'
    : `${String(n)} of your rules could not be read.`;

/**
 * Own rules stored but unreadable are left out of every check. Never silent (CLAUDE.md rule 7):
 * the page says how many, that promotions are not checked against them, and where to fix it.
 */
export function UnreadableRules({ count }: { readonly count: number }) {
  if (count === 0) return null;
  return (
    <div
      role="alert"
      data-testid="unreadable-rules"
      className="flex items-center justify-between gap-6 rounded-md bg-surface p-5 shadow-card"
    >
      <div className="grid gap-1">
        <p className="text-sm font-medium text-danger">{unreadableRulesLine(count)}</p>
        <p className="text-small text-tertiary">
          Your promotions are not checked against {count === 1 ? 'it' : 'them'}. Delete{' '}
          {count === 1 ? 'it' : 'them'} in Settings and add {count === 1 ? 'it' : 'them'} again.
        </p>
      </div>
      <Button asChild size="sm" variant="secondary">
        <Link href="/settings#own-rules">Open your rules</Link>
      </Button>
    </div>
  );
}
