'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, type BadgeVariant } from '@/components/ui/badge.tsx';
import { buttonVariants } from '@/components/ui/button.tsx';
import { CHANGES_WINDOW_DAYS } from '@/data/config.ts';
import { cn } from '@/lib/cn.ts';
import type { ActivityChange, ActivityGroup, ActivityKind } from './activity-groups.ts';
import { ProvisionalChange } from './provisional-change.tsx';

/** At most this many changes under a promotion; the rest open from "+N more". */
export const CHANGES_SHOWN = 2;

const KIND: Readonly<
  Record<ActivityKind, { readonly label: string; readonly badge: BadgeVariant }>
> = {
  new: { label: 'New', badge: 'success' },
  changed: { label: 'Changed', badge: 'warning' },
  ended: { label: 'Ended', badge: 'neutral' },
};

type Filter = 'all' | ActivityKind;

const FILTERS: readonly { readonly id: Filter; readonly label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'changed', label: 'Changed' },
  { id: 'ended', label: 'Ended' },
];

function ChangeLine({ change }: { readonly change: ActivityChange }) {
  return (
    <li data-activity-item={change.id} className="min-w-0 text-sm text-primary">
      {change.provisional ? (
        <ProvisionalChange changeId={change.id} decision={change.decision}>
          {change.text}
        </ProvisionalChange>
      ) : (
        <span className="block truncate" title={change.text}>
          {change.text}
        </span>
      )}
    </li>
  );
}

function Group({ group }: { readonly group: ActivityGroup }) {
  const [expanded, setExpanded] = useState(false);
  // A change that waits for an answer is never hidden behind "+N more" (decision 40).
  const waiting = group.changes.some((c) => c.provisional && c.decision === undefined);
  const shown = expanded || waiting ? group.changes : group.changes.slice(0, CHANGES_SHOWN);
  const more = group.changes.length - shown.length;
  const kind = KIND[group.kind];
  return (
    <li
      data-activity-group={group.key}
      data-kind={group.kind}
      className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-start gap-4 px-4 py-3"
    >
      <Badge variant={kind.badge} className="justify-center">
        {kind.label}
      </Badge>
      <div className="grid min-w-0 gap-0.5">
        <span className="text-xs text-tertiary">{`${group.domain} · ${group.when}`}</span>
        <span className="truncate text-sm font-semibold text-primary" title={group.name}>
          {group.name}
        </span>
        {group.summary === undefined ? null : (
          <span className="text-sm text-secondary">{group.summary}</span>
        )}
        {group.noDetail === undefined ? null : (
          <span className="text-sm text-secondary">{group.noDetail}</span>
        )}
        {group.kind === 'ended' && group.changes.length === 0 ? (
          <span className="text-sm text-secondary">No longer on the page</span>
        ) : null}
        {shown.length === 0 ? null : (
          <ul className="grid gap-0.5">
            {shown.map((c) => (
              <ChangeLine key={c.id} change={c} />
            ))}
          </ul>
        )}
        {more > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="justify-self-start text-xs text-accent-text hover:underline"
          >
            {`+${String(more)} more ${more === 1 ? 'change' : 'changes'}`}
          </button>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Link href={group.openHref} className={buttonVariants({ variant: 'ghost', size: 'xs' })}>
          Open
        </Link>
        {group.counterHref === undefined ? null : (
          <Link
            href={group.counterHref}
            className={buttonVariants({ variant: 'secondary', size: 'xs' })}
          >
            Counter-offer
          </Link>
        )}
      </div>
    </li>
  );
}

/**
 * The dashboard's activity panel: what the listed competitors with history added, ended or changed
 * in the window, one row per promotion, newest first, with a filter by kind. It follows the history
 * rule: with no second scan it waits, never shows an empty feed as "nothing changed" (spec stage
 * 09). A provisional match carries confirm and reject inline on the change itself (design brief
 * §7a, decision 40).
 */
export function ActivityPanel({
  hasHistory,
  groups,
}: {
  readonly hasHistory: boolean;
  readonly groups: readonly ActivityGroup[];
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const count = (f: Filter) =>
    f === 'all' ? groups.length : groups.filter((g) => g.kind === f).length;
  const visible = filter === 'all' ? groups : groups.filter((g) => g.kind === filter);
  const days = String(CHANGES_WINDOW_DAYS);
  return (
    <section aria-labelledby="activity-heading" className="rounded-md bg-surface shadow-card">
      <div className="grid gap-1 border-b border-subtle px-4 py-3">
        <h2 id="activity-heading" className="text-sm font-semibold text-primary">
          {`Competitor changes · last ${days} days`}
        </h2>
        <p className="text-xs text-secondary">
          What your competitors added, ended or changed since the previous scan.
        </p>
        {!hasHistory || groups.length === 0 ? null : (
          <div role="group" aria-label="Show changes" className="mt-2 flex gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                data-filter={f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'h-7 rounded-sm border px-2.5 text-xs font-medium transition-colors duration-150 ease-out',
                  filter === f.id
                    ? 'border-accent bg-accent-muted text-accent-text'
                    : 'border-subtle text-secondary hover:text-primary',
                )}
              >
                {`${f.label} `}
                <span className="font-mono tabular-nums">{count(f.id)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {!hasHistory ? (
        <p className="px-4 py-5 text-sm text-tertiary">Activity appears after the next scan.</p>
      ) : groups.length === 0 ? (
        <p className="px-4 py-5 text-sm text-tertiary">{`No changes in the last ${days} days.`}</p>
      ) : visible.length === 0 ? (
        <p className="px-4 py-5 text-sm text-tertiary">Nothing of this kind in this period.</p>
      ) : (
        <ul className="divide-y divide-subtle">
          {visible.map((g) => (
            <Group key={g.key} group={g} />
          ))}
        </ul>
      )}
    </section>
  );
}
