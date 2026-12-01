import type { Vertical } from '@betpromo/domain';
import Link from 'next/link';
import { AbsentVertical } from '@/components/honesty/absent-vertical.tsx';
import { LinkRow } from '@/components/ui/link-row.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import type { CompetitorSummary } from '@/data/competitors.ts';

const STATUS: Record<
  CompetitorSummary['status'],
  { readonly label: string; readonly dot: 'success' | 'warning' | 'neutral' }
> = {
  active: { label: 'Active', dot: 'success' },
  stale: { label: 'Stale', dot: 'warning' },
  not_scanned: { label: 'Not scanned', dot: 'neutral' },
};

const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** "2 hours ago" for a scan time; a time in the future or under a minute reads "just now". */
export function relativeTime(iso: string, now: Date): string {
  const elapsed = now.getTime() - new Date(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
  for (const [unit, size] of UNITS) {
    if (elapsed >= size) return rtf.format(-Math.floor(elapsed / size), unit);
  }
  return 'just now';
}

const th =
  'h-10 bg-surface px-4 text-left text-xs font-medium uppercase tracking-wider text-tertiary';
const td = 'h-11 px-4 align-middle';

/**
 * Competitors with their presence per vertical, last scan and status (design brief §6 tables).
 * Absent is a tertiary label, never an empty circle (§7a); unknown reads "not confirmed" (as on
 * /compare) and not-scanned "not scanned yet".
 */
export function CompetitorTable({
  competitors,
  verticals,
  now = new Date(),
}: {
  readonly competitors: readonly CompetitorSummary[];
  readonly verticals: readonly Vertical[];
  readonly now?: Date;
}) {
  if (competitors.length === 0)
    return (
      <div className="rounded-md bg-surface shadow-card p-5 text-center text-sm text-tertiary">
        No competitors yet.
      </div>
    );
  return (
    <div className="overflow-hidden rounded-md bg-surface shadow-card">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-subtle">
            <th scope="col" className={th}>
              Domain
            </th>
            <th scope="col" className={th}>
              Verticals
            </th>
            <th scope="col" className={th}>
              Last scan
            </th>
            <th scope="col" className={th}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {competitors.map((c) => {
            const status = STATUS[c.status];
            const href = `/competitors/${encodeURIComponent(c.domain)}`;
            return (
              <LinkRow
                key={c.id}
                href={href}
                className="border-b border-subtle last:border-b-0 hover:bg-elevated"
              >
                <td className={td}>
                  <Link href={href} className="font-medium text-primary hover:text-accent-text">
                    {c.domain}
                  </Link>
                </td>
                <td className={td}>
                  <span className="flex flex-wrap items-center gap-2">
                    {verticals.map((v) => {
                      const presence = c.presence[v];
                      if (presence === 'present') return <VerticalBadge key={v} vertical={v} />;
                      if (presence === 'absent' && v !== 'multi')
                        return <AbsentVertical key={v} vertical={v} />;
                      // Same words as /compare: zero read, but items of unknown vertical remain.
                      if (presence === 'unknown')
                        return (
                          <span key={v} className="text-xs text-tertiary">
                            not confirmed
                          </span>
                        );
                      return (
                        <span key={v} className="text-xs text-tertiary">
                          not scanned yet
                        </span>
                      );
                    })}
                  </span>
                </td>
                <td className={`${td} text-secondary`}>
                  {c.lastScanAt === undefined ? 'not scanned yet' : relativeTime(c.lastScanAt, now)}
                </td>
                <td className={td}>
                  <span className="inline-flex items-center gap-2">
                    <StatusDot status={status.dot} />
                    <span>{status.label}</span>
                  </span>
                </td>
              </LinkRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
