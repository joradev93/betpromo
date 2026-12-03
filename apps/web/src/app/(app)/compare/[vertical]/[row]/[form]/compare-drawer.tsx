'use client';

import { useState } from 'react';
import { WHOLE_OFFER, WHY_ON_LINE } from '@/components/promotion/promotion-layout.tsx';
import { Button } from '@/components/ui/button.tsx';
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
} from './copy.ts';

const SECTION_TITLE: Readonly<Record<Exclude<CompareRow['section'], 'level'>, string>> = {
  why: WHY_ON_LINE,
  offer: WHOLE_OFFER,
  component: COMPARE_VALUES,
};

/**
 * The table scrolls inside its own box, both ways: the header row stays at the top and the term
 * column at the left (owner request, 2026-12-03). Cells carry the rule lines, since a sticky row's
 * own border would scroll away.
 */
const STICKY = 'sticky left-0 z-10 bg-overlay';
const HEAD = 'sticky top-0 z-20 border-b border-default bg-overlay';
const CELL = 'border-b border-subtle';

/**
 * The table itself: terms down the first column, one column per promotion (the draft first, then
 * yours, then each competitor's). An empty cell says the term is not set (draft) or not stated.
 */
export function CompareTable({ columns }: { readonly columns: readonly CompareColumn[] }) {
  const ordered = orderColumns(columns);
  const rows = compareRows(ordered);
  // A section's title goes before its first row (levels follow the values, under no title).
  const opens = (i: number): boolean =>
    rows[i]?.section !== 'level' && (i === 0 || rows[i - 1]?.section !== rows[i]?.section);
  return (
    <div data-testid="compare-scroll" className="min-h-0 flex-1 overflow-auto">
      <table
        data-testid="compare-table"
        className="w-max min-w-full border-separate border-spacing-0 text-sm"
      >
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(
                HEAD,
                'left-0 z-30 min-w-48 py-2 pr-4 text-left font-medium text-tertiary',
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
              <tr key={row.key} data-row={row.key}>
                <th
                  scope="row"
                  className={cn(
                    STICKY,
                    CELL,
                    'py-2 pr-4 text-left align-top',
                    row.heading
                      ? 'bg-canvas font-semibold text-primary'
                      : 'font-normal text-tertiary',
                  )}
                >
                  {row.label}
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
                          {draft ? COMPARE_NOT_SET : COMPARE_NOT_STATED}
                        </span>
                      ) : (
                        <span className="text-primary">{cell}</span>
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
        <SheetContent className="w-[min(1440px,calc(100vw-80px))]">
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
