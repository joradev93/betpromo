import type { Vertical } from '@betpromo/domain';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import type { SourceRow } from '@/data/sources.ts';
import {
  KIND_LABEL,
  NO_SOURCES,
  NOT_COUNTED,
  NOT_READ_YET,
  STATUS_LABEL,
  promotionsCount,
} from './copy.ts';

export function SourcesEmpty() {
  return (
    <p className="text-small text-tertiary" data-testid="sources-empty">
      {NO_SOURCES}
    </p>
  );
}

/** One count pill: the vertical's name with its count, or a dash and why there is none. */
function CountPill({ vertical, row }: { readonly vertical: Vertical; readonly row: SourceRow }) {
  const count = row.counts?.by_vertical[vertical];
  return (
    <span className="inline-flex items-start gap-1.5" data-testid="source-count">
      <VerticalBadge vertical={vertical} />
      <HistoricValue
        value={
          count === undefined
            ? { kind: 'none', reason: row.status === 'read' ? NOT_COUNTED : NOT_READ_YET }
            : { kind: 'value', value: count }
        }
      />
    </span>
  );
}

/**
 * One row per source. A competitor shows its latest count per active vertical; an own source shows
 * the promotions stored from it once read (its promotions are not split by vertical here).
 */
export function SourcesList({
  rows,
  verticals,
}: {
  readonly rows: readonly SourceRow[];
  readonly verticals: readonly Vertical[];
}) {
  return (
    <ul className="grid rounded-md bg-surface shadow-card px-4">
      {rows.map((row) => (
        <li
          key={`${row.kind}:${row.name}`}
          data-testid="source-row"
          data-status={row.status}
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-subtle py-3 last:border-b-0"
        >
          <StatusDot status={row.status === 'read' ? 'success' : 'neutral'} />
          <span className="grid min-w-0 flex-1">
            <span className="truncate text-small">{row.name}</span>
            <span className="text-xs text-tertiary">{KIND_LABEL[row.kind]}</span>
          </span>
          <span className="rounded-sm border border-subtle px-1.5 py-0.5 text-xs text-secondary">
            {STATUS_LABEL[row.status]}
          </span>
          {row.kind === 'competitor' ? (
            <span className="flex flex-wrap gap-3">
              {verticals.map((vertical) => (
                <CountPill key={vertical} vertical={vertical} row={row} />
              ))}
            </span>
          ) : (
            <span data-testid="source-count">
              <HistoricValue
                value={
                  row.promotions === undefined
                    ? { kind: 'none', reason: NOT_READ_YET }
                    : { kind: 'value', value: row.promotions }
                }
                format={promotionsCount}
              />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
