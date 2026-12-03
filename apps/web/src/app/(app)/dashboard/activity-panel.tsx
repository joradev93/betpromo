// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { pillText } from '@betpromo/alert/format';
import { fieldLabel, valueText } from '@/components/promotion/logic-words.ts';
import type { DiffItem } from '@betpromo/identity';
import type { ActivityItem } from '@/data/changes.ts';
import { CHANGES_WINDOW_DAYS } from '@/data/config.ts';
import { ProvisionalChange } from './provisional-change.tsx';

/**
 * One change in words, as the alert email words it: the field by its human label, each side by
 * its kind. A side the page does not state says so; it is never filled in (CLAUDE.md rule 2).
 */
export function changeText(diff: DiffItem): string {
  switch (diff.kind) {
    case 'new':
      return 'New promotion';
    case 'expired':
      return 'Expired';
    case 'component_added':
      return `Added: ${pillText(diff.component)}`;
    case 'component_removed':
      return `Removed: ${pillText(diff.component)}`;
    case 'changed': {
      const where = diff.component === undefined ? '' : ` (${pillText(diff.component)})`;
      const from = diff.from === undefined ? 'not stated before' : valueText(diff.field, diff.from);
      const to = diff.to === undefined ? 'no longer stated' : valueText(diff.field, diff.to);
      return `${fieldLabel(diff.field)}${where}: ${from} → ${to}`;
    }
  }
}

function Line({ item }: { readonly item: ActivityItem }) {
  const change = changeText(item.diff);
  return (
    <li
      data-activity-item={item.id}
      className="grid grid-cols-[240px_minmax(0,1fr)] items-center gap-4 px-4 py-3"
    >
      <span className="grid gap-0.5">
        <span className="text-xs font-medium text-secondary">{item.domain}</span>
        <span className="truncate text-sm text-primary">{item.name}</span>
      </span>
      {item.provisional === undefined ? (
        <span className="text-sm text-primary">{change}</span>
      ) : (
        <ProvisionalChange changeId={item.id} decision={item.decision}>
          {change}
        </ProvisionalChange>
      )}
    </li>
  );
}

/**
 * The dashboard's activity panel: the shown changes (significant or provisional) of the listed
 * competitors with history, newest first. It follows the history rule: with no second scan it
 * waits, never shows an empty feed as "nothing changed" (spec stage 09). A provisional match
 * carries confirm and reject inline on the change itself (design brief §7a, decision 40).
 */
export function ActivityPanel({
  hasHistory,
  items,
}: {
  readonly hasHistory: boolean;
  readonly items: readonly ActivityItem[];
}) {
  return (
    <section aria-labelledby="activity-heading" className="rounded-md bg-surface shadow-card">
      <h2
        id="activity-heading"
        className="border-b border-subtle px-4 py-3 text-xs font-medium uppercase tracking-wider text-tertiary"
      >
        Activity
      </h2>
      {!hasHistory ? (
        <p className="px-4 py-5 text-sm text-tertiary">Activity appears after the next scan.</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-5 text-sm text-tertiary">
          {`No changes in the last ${String(CHANGES_WINDOW_DAYS)} days.`}
        </p>
      ) : (
        <ul className="divide-y divide-subtle">
          {items.map((item) => (
            <Line key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
