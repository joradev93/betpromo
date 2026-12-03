'use client';

import { ArrowDown, ArrowUp, Equal } from 'lucide-react';
import { useState } from 'react';
import { MONEY_TITLE } from '@/components/promotion/money-text.ts';
import { LOGIC_INFO } from '@/components/promotion/logic-info.ts';
import type { Trend } from '@/components/promotion/money-text.ts';
import { WHOLE_OFFER, WHY_ON_LINE } from '@/components/promotion/promotion-layout.tsx';
import { Button } from '@/components/ui/button.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import { InfoTip } from '@/components/ui/info-tip.tsx';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet.tsx';
import { cn } from '@/lib/cn.ts';
import type { CompareColumn, CompareRow } from './compare-table.ts';
import { compareRows, orderColumns } from './compare-table.ts';
import {
  COMPARE,
  COMPARE_NOT_SET,
  COMPARE_NOT_STATED,
  COMPARE_SUB,
  COMPARE_TERM,
  COMPARE_TITLE,
  COMPARE_VALUES,
  COMPARE_DIFFERS,
} from './copy.ts';

const SECTION_TITLE: Readonly<Record<Exclude<CompareRow['section'], 'level'>, string>> = {
  why: WHY_ON_LINE,
  offer: WHOLE_OFFER,
  component: COMPARE_VALUES,
  money: MONEY_TITLE,
};

/**
 * The table scrolls inside its own box, both ways: the header row stays at the top and the term
 * column at the left (owner request, 2026-12-03). Cells carry the rule lines, since a sticky row's
 * own border would scroll away.
 */
const STICKY = 'sticky left-0 z-10 bg-overlay';
const HEAD = 'sticky top-0 z-20 border-b border-default bg-overlay';
const CELL = 'border-b border-subtle';
/** A money cell with nothing to say: the one dash implementation (design brief §7a). */
const NOTHING_TO_SHOW = 'nothing to show';

const TREND_ICON = { up: ArrowUp, down: ArrowDown, same: Equal } as const;

/**
 * A term row where at least two promotions state different values (user test 7: mark what
 * differs; user test 8: a value against "not stated" is not a difference worth the mark).
 */
const differs = (row: CompareRow): boolean =>
  row.section !== 'money' &&
  row.heading !== true &&
  new Set(row.cells.filter((c) => c !== undefined)).size > 1;

/**
 * How a money value compares with the first column's (owner decision, 2026-12-03): an arrow and
 * plain words in the one neutral accent colour, never red or green. More is dearer for you and
 * better for the player at once, so the table does not call it good or bad.
 */
function TrendNote({ trend }: { readonly trend: Trend | undefined }) {
  if (trend === undefined) return null;
  const Icon = TREND_ICON[trend.direction];
  return (
    <span
      data-trend={trend.direction}
      className="inline-flex items-center gap-1 text-xs font-medium text-accent-text"
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {trend.text}
    </span>
  );
}

/**
 * The table itself: terms down the first column, one column per promotion (the draft first, then
 * yours, then each competitor's). An empty cell says the term is not set (draft) or not stated.
 */
export function CompareTable({ columns }: { readonly columns: readonly CompareColumn[] }) {
  const ordered = orderColumns(columns);
  return <TermTable ordered={ordered} rows={compareRows(ordered)} />;
}

/**
 * The table both drawers draw: one row per term, one column per promotion (already in order). The
 * calculator passes its money rows; "Compare all" its terms.
 */
export function TermTable({
  ordered,
  rows,
  testId = 'compare-table',
}: {
  readonly ordered: readonly CompareColumn[];
  readonly rows: readonly CompareRow[];
  readonly testId?: string;
}) {
  // A section's title goes before its first row (levels follow the values, under no title).
  const opens = (i: number): boolean =>
    rows[i]?.section !== 'level' && (i === 0 || rows[i - 1]?.section !== rows[i]?.section);
  return (
    <div data-testid="compare-scroll" className="min-h-0 flex-1 overflow-auto">
      <table
        data-testid={testId}
        className="w-max min-w-full border-separate border-spacing-0 text-sm"
      >
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(
                HEAD,
                'left-0 z-30 w-64 min-w-48 py-2 pr-4 text-left font-medium text-tertiary',
              )}
            >
              {COMPARE_TERM}
            </th>
            {ordered.map((c) => (
              <th
                key={c.id}
                scope="col"
                data-column={c.kind}
                className={cn(HEAD, 'min-w-56 max-w-72 p-0 text-left align-bottom')}
              >
                {/* The draft's tint is see-through: it sits on the header's solid background, so
                    rows scrolling under the header never show through. */}
                <div className={cn('px-3 py-2', c.kind === 'draft' && 'bg-accent-muted')}>
                  <span className="block text-xs font-medium text-tertiary">{c.party}</span>
                  <span className="block font-semibold text-primary">{c.promotion.name}</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.flatMap((row, index) => {
            const out = [];
            if (opens(index) && row.section !== 'level') {
              out.push(
                <tr key={`section-${row.section}`}>
                  <th
                    scope="colgroup"
                    colSpan={ordered.length + 1}
                    className="pt-5 pb-1 text-left text-xs font-medium uppercase tracking-wider text-tertiary"
                  >
                    {SECTION_TITLE[row.section]}
                  </th>
                </tr>,
              );
            }
            out.push(
              <tr
                key={row.key}
                data-row={row.key}
                {...(differs(row) ? { 'data-differs': '' } : {})}
              >
                <th
                  scope="row"
                  className={cn(
                    STICKY,
                    CELL,
                    // A long money label wraps instead of pushing the other columns off screen
                    // (user test 8).
                    'w-64 max-w-64 py-2 pr-4 text-left align-top',
                    row.heading
                      ? 'bg-canvas font-semibold text-primary'
                      : 'font-normal text-tertiary',
                  )}
                >
                  <span className="inline-flex items-center gap-1">
                    {row.label}
                    {differs(row) ? (
                      <span className="ml-1 text-xs font-medium text-accent-text">
                        {COMPARE_DIFFERS}
                      </span>
                    ) : null}
                    {LOGIC_INFO[row.key] === undefined ? null : (
                      <InfoTip label={row.label} text={LOGIC_INFO[row.key]} />
                    )}
                  </span>
                </th>
                {row.cells.map((cell, i) => {
                  const draft = ordered[i]?.kind === 'draft';
                  return (
                    <td
                      key={ordered[i]?.id ?? String(i)}
                      className={cn(
                        CELL,
                        'max-w-72 px-3 py-2 align-top',
                        row.heading && 'bg-canvas font-semibold',
                      )}
                    >
                      {cell === undefined ? (
                        <span className="text-tertiary">
                          {/* A money row with nothing to say is not a missing term: a dash. */}
                          {row.section === 'money' ? (
                            <HistoricValue value={{ kind: 'none', reason: NOTHING_TO_SHOW }} />
                          ) : draft ? (
                            COMPARE_NOT_SET
                          ) : (
                            COMPARE_NOT_STATED
                          )}
                        </span>
                      ) : (
                        <span className="grid gap-0.5">
                          <span className="text-primary">{cell}</span>
                          <TrendNote trend={row.trend?.[i]} />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>,
            );
            return out;
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "Compare all" beside the line's tabs, and the wide drawer with the table. */
export function CompareDrawer({ columns }: { readonly columns: readonly CompareColumn[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        data-testid="compare-all"
        onClick={() => setOpen(true)}
      >
        {COMPARE}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          className="w-[min(1440px,calc(100vw-80px))]"
          // Focus the drawer itself, not its first button: an info tip would open on its own.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>{COMPARE_TITLE}</SheetTitle>
            <SheetDescription>{COMPARE_SUB}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col overflow-hidden pt-0">
            <CompareTable columns={columns} />
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
