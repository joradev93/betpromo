'use client';

import type { PromotionRecord } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import { ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import type { DrawerPromotion } from '@/components/promotion/promotion-drawer.tsx';
import { PromotionDrawer } from '@/components/promotion/promotion-drawer.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import type { ListOnlyReason } from '@/data/competitors.ts';

const th =
  'h-10 bg-surface px-4 text-left align-middle text-xs font-medium uppercase tracking-wider text-tertiary';
const td = 'px-4 py-3 align-middle';
/** What a row without a parsed promotion says instead of its comparison rows. */
const LIST_ONLY_TEXT: Record<ListOnlyReason, string> = {
  other_product: 'Not in your products',
  nothing_found: 'No promotion found on its page',
  not_read: 'Own page not read yet',
};

function statusOf(record: PromotionRecord) {
  return record.status === 'pending_removal'
    ? ({ label: 'Not seen in the last scan', dot: 'warning' } as const)
    : ({ label: 'Active', dot: 'success' } as const);
}

function RecordRow({
  record,
  listOnly,
  onOpen,
}: {
  readonly record: PromotionRecord;
  readonly listOnly: ListOnlyReason | undefined;
  /** `trigger`: the row's name button, where focus returns when the drawer closes. */
  readonly onOpen: (record: PromotionRecord, trigger: HTMLElement | null) => void;
}) {
  const { promotion } = record;
  const status = statusOf(record);
  const openable = promotion !== undefined;
  // A row with nothing to open stays visible but is set back: grey row, lighter text.
  const faded = !openable;
  const rowClass = openable
    ? 'cursor-pointer transition-colors duration-150 ease-out hover:bg-elevated'
    : 'bg-canvas text-tertiary';
  return (
    <tr
      data-record={record.id}
      {...(listOnly === undefined ? {} : { 'data-list-only': listOnly })}
      onClick={
        openable ? (e) => onOpen(record, e.currentTarget.querySelector('button')) : undefined
      }
      className={`border-b border-subtle last:border-b-0 ${rowClass}`}
    >
      <td className={`${td} ${faded ? 'text-tertiary' : 'font-medium text-primary'}`}>
        {openable ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(record, e.currentTarget);
            }}
            className="cursor-pointer text-left"
          >
            {record.name}
          </button>
        ) : (
          record.name
        )}
      </td>
      <td className={td}>
        <span className="flex flex-wrap items-center gap-2">
          {promotion?.verticals.map((v) => (
            <VerticalBadge key={v} vertical={v} />
          ))}
        </span>
      </td>
      <td className={`${td} ${faded ? 'text-tertiary' : 'text-secondary'}`}>
        {promotion === undefined
          ? LIST_ONLY_TEXT[listOnly ?? 'not_read']
          : promotion.components.map((c) => ROW_NAMES[rowOf(c.logic)]).join(', ')}
      </td>
      <td className={`${td} ${faded ? 'text-tertiary' : 'text-secondary'}`}>
        <span className="inline-flex items-center gap-2">
          <StatusDot status={faded ? 'neutral' : status.dot} />
          <span>{status.label}</span>
        </span>
      </td>
      <td className={`${td} pl-0 text-right`}>
        {openable ? (
          <ChevronRightIcon aria-hidden="true" className="ml-auto size-4 text-tertiary" />
        ) : null}
      </td>
    </tr>
  );
}

/** Rows that open first, then list-only rows, then promotions of other products. */
function rankOf(record: PromotionRecord, listOnly: ListOnlyReason | undefined): number {
  if (record.promotion !== undefined) return 0;
  return listOnly === 'other_product' ? 2 : 1;
}

/**
 * One competitor's promotions, one row per stored record. A read promotion opens a drawer on the
 * right with the fields its source states and the verbatim text; a list-only one says why it has
 * none (`listOnly`), is set back and does not open. Order: rows that open, then list-only rows,
 * then promotions of products the operator does not run; the scan order is kept within each.
 */
export function PromotionTable({
  records,
  listOnly = {},
  sources = {},
}: {
  readonly records: readonly PromotionRecord[];
  readonly listOnly?: Readonly<Record<string, ListOnlyReason>>;
  /** The page each record was read from, by record id (`sourceUrlOf`); absent when unknown. */
  readonly sources?: Readonly<Record<string, string>>;
}) {
  // The last opened record stays set while the drawer slides out, so it closes with its content.
  const [open, setOpen] = useState<readonly DrawerPromotion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const show = (record: PromotionRecord, from: HTMLElement | null) => {
    if (record.promotion === undefined) return;
    const sourceUrl = sources[record.id];
    setOpen([
      {
        id: record.id,
        name: record.name,
        promotion: record.promotion,
        status: record.status,
        ...(sourceUrl === undefined ? {} : { sourceUrl }),
      },
    ]);
    setTrigger(from);
    setIsOpen(true);
  };
  if (records.length === 0)
    return (
      <div className="rounded-md bg-surface shadow-card p-5 text-center text-sm text-tertiary">
        No promotions read yet.
      </div>
    );
  return (
    <>
      <div className="overflow-hidden rounded-md bg-surface shadow-card">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[32%]" />
            <col className="w-[18%]" />
            <col className="w-[30%]" />
            <col />
            <col className="w-12" />
          </colgroup>
          <thead>
            <tr className="border-b border-subtle">
              {['Promotion', 'Verticals', 'Row', 'Status'].map((h) => (
                <th key={h} scope="col" className={th}>
                  {h}
                </th>
              ))}
              <th scope="col" className={th}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {records
              .map((record, i) => ({ record, i, rank: rankOf(record, listOnly[record.id]) }))
              .sort((a, b) => a.rank - b.rank || a.i - b.i)
              .map(({ record }) => (
                <RecordRow
                  key={record.id}
                  record={record}
                  listOnly={listOnly[record.id]}
                  onOpen={show}
                />
              ))}
          </tbody>
        </table>
      </div>
      <PromotionDrawer
        open={isOpen}
        onOpenChange={setIsOpen}
        returnFocus={trigger}
        promotions={open}
        title={open[0]?.name ?? ''}
      />
    </>
  );
}
