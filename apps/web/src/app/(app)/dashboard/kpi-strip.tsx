import { Activity, Eye, type LucideIcon, Megaphone, ShieldAlert, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HistoricNumber } from '@/components/honesty/historic-value.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import { NotAssessedNote } from '@/components/honesty/not-assessed-row.tsx';
import { CHANGES_WINDOW_DAYS } from '@/data/config.ts';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';

export interface KpiValues {
  /** The operator's own promotions. */
  readonly ownPromotions: number;
  /** Active records across the listed competitors. */
  readonly tracked: number;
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

/** One KPI: label and value left, a decorative 44px teal icon tile right (light theme). */
function Kpi({
  id,
  label,
  icon: Icon,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly children: ReactNode;
}) {
  return (
    <div
      data-kpi={id}
      className="flex items-start justify-between gap-3 rounded-md bg-surface p-4 shadow-card"
    >
      <div className="grid gap-1">
        <dt className="text-xs font-semibold text-tertiary">{label}</dt>
        <dd className="text-lg font-bold text-primary">{children}</dd>
      </div>
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-icon bg-accent text-on-accent"
      >
        <Icon className="size-5" />
      </span>
    </div>
  );
}

const count = (n: number) => <span className="font-mono tabular-nums">{n}</span>;

/**
 * The dashboard's KPI strip (spec stage 09), in its order. Values that do not depend on history
 * work on day one. Flags carries a not-assessed note whenever something was not checked, so a
 * zero is never read as passed (CLAUDE.md rule 7). Changes 7d depends on history: with none it
 * is an em-dash and "first scan", and with partial history it counts only the competitors that
 * have it and says how many (spec S10b "History rule").
 */
export function KpiStrip({
  ownPromotions,
  tracked,
  gaps,
  ownUnplaced,
  flags,
  notAssessed,
  hasJurisdictions,
  changes,
  complianceReview = COMPLIANCE_REVIEW,
}: KpiValues & {
  /** The compliance review is on (lib/features.ts); off, Flags says it is coming soon. */
  readonly complianceReview?: boolean;
}) {
  const historic: HistoricNumber =
    changes.value === undefined
      ? { kind: 'none', reason: 'first scan' }
      : { kind: 'value', value: changes.value };
  const partial = changes.value !== undefined && changes.withHistory < changes.total;
  return (
    <dl className="grid grid-cols-5 gap-5">
      <Kpi id="promos" label="Your promos" icon={Megaphone}>
        {count(ownPromotions)}
      </Kpi>
      <Kpi id="tracked" label="Tracked" icon={Eye}>
        {count(tracked)}
      </Kpi>
      <Kpi id="gaps" label="Your gaps" icon={Target}>
        {gaps === undefined ? (
          <span className="block text-sm font-normal text-tertiary">
            Add your promotions to see gaps
          </span>
        ) : (
          <span className="flex flex-col items-start gap-1">
            {count(gaps)}
            {/* An unplaced promotion is not compared: the gap count does not cover it. */}
            {ownUnplaced > 0 ? (
              <span className="text-xs font-normal text-tertiary">
                {`${String(ownUnplaced)} of your promotions not placed`}
              </span>
            ) : null}
          </span>
        )}
      </Kpi>
      <Kpi id="flags" label="Flags" icon={ShieldAlert}>
        {/* The review is switched off (lib/features.ts): no number, so nothing reads as passed. */}
        {!complianceReview ? (
          <span className="block text-sm font-normal text-tertiary">Coming soon</span>
        ) : /* Nothing to check: an empty state, never a zero that reads as passed. */
        ownPromotions === 0 ? (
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
