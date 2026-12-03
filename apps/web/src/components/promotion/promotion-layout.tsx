/**
 * The one layout of a promotion on the line page (owner request, 2026-12-03): your promotion, a
 * competitor's and the draft share the card, the header (name, product badges, one action on the
 * right) and the row grid, so switching tabs keeps every term in the same place.
 */
import type { Vertical } from '@betpromo/domain';
import type { ReactNode } from 'react';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';

export const CARD_CLASS = 'grid gap-6 rounded-md bg-surface p-5 shadow-card';
/** Label column and value column of every list of terms. */
export const ROWS_GRID = 'grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-x-4 text-sm';
/** The grid with space between plain rows (a row that pads itself uses `ROWS_GRID`). */
export const ROWS_CLASS = `${ROWS_GRID} gap-y-2`;
export const BOX_CLASS = 'grid gap-3 rounded-sm border border-subtle p-4';

/** The section titles every promotion view shares. */
export const WHY_ON_LINE = 'Why it is on this line';
export const WHOLE_OFFER = 'Whole offer';
export const GAMES = 'Games';
export const componentsTitle = (count: number): string =>
  count === 1 ? 'Component' : `Components (${String(count)})`;

/** "Level 2 · Second deposit". */
export const levelTitle = (i: number, condition: string): string =>
  `Level ${String(i + 1)} · ${condition}`;

/**
 * Name and product badges on the left, a line under them when given (where a draft came from), and
 * one action on the right: "Open on <site>" for a promotion, Export for the draft.
 */
export function PromotionHeader({
  id,
  name,
  verticals,
  subtitle,
  action,
}: {
  readonly id?: string;
  readonly name: string;
  readonly verticals: readonly Vertical[];
  readonly subtitle?: string;
  readonly action?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-6">
      <div className="grid gap-1.5">
        <h2 id={id} className="text-base font-bold">
          {name}
        </h2>
        <span className="flex flex-wrap gap-2">
          {verticals.map((v) => (
            <VerticalBadge key={v} vertical={v} />
          ))}
        </span>
        {subtitle === undefined ? null : <p className="text-small text-tertiary">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
