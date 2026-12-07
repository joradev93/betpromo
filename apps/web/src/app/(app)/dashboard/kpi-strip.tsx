import { Activity, Eye, type LucideIcon, Megaphone, ShieldAlert, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HistoricNumber } from '@/components/honesty/historic-value.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import { NotAssessedNote } from '@/components/honesty/not-assessed-row.tsx';
import { CHANGES_WINDOW_DAYS } from '@/data/config.ts';
import { cn } from '@/lib/cn.ts';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';

/** One listed competitor under Tracked; no `count` while it has not been scanned. */
export interface TrackedCompetitor {
  readonly domain: string;
  readonly count?: number | undefined;
}

export interface KpiValues {
  /** The operator's own promotions. */
  readonly ownPromotions: number;
  /** Active records across the listed competitors. */
  readonly tracked: number;
  /** The same count per listed competitor, in the competitor table's order. */
  readonly trackedBy: readonly TrackedCompetitor[];
  /** Gaps summed over the coverage tables; undefined while there are no own promotions. */
  readonly gaps?: number | undefined;
  /** Own promotions with a component that could not be placed in a line (`ownUnplaced`). */
  readonly ownUnplaced: number;
  /** Breaches in current compliance results of own promotions. */
  readonly flags: number;
  /** Own promotions not fully assessed (`loadCompliance().notAssessed`). */
  readonly notAssessed: number;
  /** False when the workspace holds no licence jurisdiction: nothing can be assessed. */
  readonly hasJurisdictions: boolean;
  /** `changesKpi`: no `value` while no competitor has history. */
  readonly changes: {
    readonly value?: number | undefined;
    readonly withHistory: number;
    readonly total: number;
  };
}

/**
 * One KPI: label and value left, a decorative 44px icon tile right (light theme). The tile is
 * teal; an `alert` KPI (something the operator should act on) has a light red card, a red value
 * and a red tile instead.
 */
function Kpi({
  id,
  label,
  icon: Icon,
  tone = 'normal',
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly tone?: 'normal' | 'alert';
  readonly children: ReactNode;
}) {
  const alert = tone === 'alert';
  return (
    <div
      data-kpi={id}
      data-tone={alert ? 'alert' : undefined}
      className={cn(
        'flex items-start justify-between gap-3 rounded-md p-4 shadow-card',
        alert ? 'border border-danger bg-danger-subtle' : 'bg-surface',
      )}
    >
      <div className="grid gap-1">
        <dt className="text-xs font-semibold text-tertiary">{label}</dt>
        <dd className={cn('text-lg font-bold', alert ? 'text-danger' : 'text-primary')}>
          {children}
        </dd>
      </div>
      <span
        aria-hidden="true"
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-icon',
          alert ? 'bg-danger text-on-accent' : 'bg-accent text-on-accent',
        )}
      >
        <Icon className="size-5" />
      </span>
    </div>
  );
}

const count = (n: number) => <span className="font-mono tabular-nums">{n}</span>;

/**
 * The dashboard's KPI strip (spec stage 09), in its order. Values that do not depend on history
 * work on day one. Flags shows only while the compliance review is on (lib/features.ts); it carries a not-assessed note whenever something was not checked, so a
 * zero is never read as passed (CLAUDE.md rule 7). Changes 7d depends on history: with none it
 * is an em-dash and "first scan", and with partial history it counts only the competitors that
 * have it and says how many (spec S10b "History rule").
 */
export function KpiStrip({
  ownPromotions,
  tracked,
  trackedBy,
  gaps,
  ownUnplaced,
  flags,
  notAssessed,
  hasJurisdictions,
  changes,
  complianceReview = COMPLIANCE_REVIEW,
}: KpiValues & {
  /** The compliance review is on (lib/features.ts); off, there is no Flags card (owner, 2026-12-07). */
  readonly complianceReview?: boolean;
}) {
  const historic: HistoricNumber =
    changes.value === undefined
      ? { kind: 'none', reason: 'first scan' }
      : { kind: 'value', value: changes.value };
  const partial = changes.value !== undefined && changes.withHistory < changes.total;
  return (
    <dl className={cn('grid gap-5', complianceReview ? 'grid-cols-5' : 'grid-cols-4')}>
      <Kpi id="promos" label="Your promos" icon={Megaphone}>
        {count(ownPromotions)}
      </Kpi>
      <Kpi id="tracked" label="Tracked" icon={Eye}>
        <span className="flex flex-col items-start gap-1">
          {count(tracked)}
          {trackedBy.length === 0 ? null : (
            <ul className="grid gap-0.5 text-xs font-normal text-secondary">
              {trackedBy.map((c) => (
                <li key={c.domain} data-tracked-competitor={c.domain} className="flex gap-2">
                  <span className="truncate">{c.domain}</span>
                  {/* Not scanned yet: a dash, never a zero that claims "no promotions". */}
                  {c.count === undefined ? (
                    <span className="text-tertiary">— not scanned</span>
                  ) : (
                    <span className="font-mono tabular-nums text-primary">{c.count}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </span>
      </Kpi>
      <Kpi
        id="gaps"
        label="Your gaps"
        icon={Target}
        tone={gaps !== undefined && gaps > 0 ? 'alert' : 'normal'}
      >
        {gaps === undefined ? (
          <span className="block text-sm font-normal text-tertiary">
            Add your promotions to see gaps
          </span>
        ) : (
          <span className="flex flex-col items-start gap-1">
            {count(gaps)}
            {/* An unplaced promotion is not compared: the gap count does not cover it. */}
            {ownUnplaced > 0 ? (
              <span className="text-xs font-normal text-secondary">
                {`${String(ownUnplaced)} of your promotions not placed`}
              </span>
            ) : null}
          </span>
        )}
      </Kpi>
      {/* The review is switched off (lib/features.ts): no card, so nothing reads as passed. */}
      {!complianceReview ? null : (
        <Kpi id="flags" label="Flags" icon={ShieldAlert}>
          {/* Nothing to check: an empty state, never a zero that reads as passed. */}
          {ownPromotions === 0 ? (
            <span className="block text-sm font-normal text-tertiary">No promotions to check</span>
          ) : (
            <span className="flex flex-col items-start gap-1">
              {count(flags)}
              {/* A zero never reads as passed while something was not checked (CLAUDE.md rule 7). */}
              {!hasJurisdictions ? (
                <NotAssessedNote reason="no licence jurisdictions set" />
              ) : notAssessed > 0 ? (
                <NotAssessedNote count={notAssessed} />
              ) : null}
            </span>
          )}
        </Kpi>
      )}
      <Kpi id="changes" label={`Changes ${String(CHANGES_WINDOW_DAYS)}d`} icon={Activity}>
        <span className="flex flex-col items-start gap-1">
          <HistoricValue value={historic} />
          {partial ? (
            <span className="text-xs font-normal text-tertiary">
              {`${String(changes.withHistory)} of ${String(changes.total)} competitors`}
            </span>
          ) : null}
        </span>
      </Kpi>
    </dl>
  );
}
