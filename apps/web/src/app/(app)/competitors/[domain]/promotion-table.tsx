'use client';

import type { Component, ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { ChevronRightIcon, ExternalLinkIcon } from 'lucide-react';
import { useState } from 'react';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet.tsx';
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

const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';

/** Label and value for each field the component states, logic answers first. Nothing else. */
function statedFields(
  component: Component,
  currency: string | undefined,
): readonly (readonly [string, string])[] {
  const out: (readonly [string, string])[] = [];
  for (const [question, answer] of Object.entries(component.logic)) {
    out.push([fieldLabel(`logic.${question}`), valueText(`logic.${question}`, answer.value)]);
  }
  for (const [field, value] of Object.entries(component)) {
    if (field === 'vertical' || field === 'logic' || value === undefined) continue;
    out.push([fieldLabel(field), valueText(field, value, currency)]);
  }
  return out;
}

function statusOf(record: PromotionRecord) {
  return record.status === 'pending_removal'
    ? ({ label: 'Not seen in the last scan', dot: 'warning' } as const)
    : ({ label: 'Active', dot: 'success' } as const);
}

/** The fields each component states, then the verbatim source text and the terms link. */
export function PromotionDetail({ promotion }: { readonly promotion: ParsedPromotion }) {
  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h3 className={sectionLabel}>
          {promotion.components.length === 1
            ? 'Component'
            : `Components (${String(promotion.components.length)})`}
        </h3>
        {promotion.components.map((component, i) => (
          <div
            key={`${component.vertical}-${String(i)}`}
            className="grid gap-3 rounded-sm border border-subtle p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-primary">
                {`${String(i + 1)}. ${ROW_NAMES[rowOf(component.logic)]}`}
              </p>
              <VerticalBadge vertical={component.vertical} />
            </div>
            <dl className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              {statedFields(component, promotion.currency).map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-tertiary">{label}</dt>
                  <dd className="text-primary">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>
      <section className="grid gap-3">
        <h3 className={sectionLabel}>Source text</h3>
        <p className="whitespace-pre-wrap rounded-sm bg-canvas p-4 text-sm leading-relaxed text-secondary">
          {promotion.raw_text}
        </p>
        {promotion.terms_url === undefined ? null : (
          <a
            href={promotion.terms_url}
            rel="noreferrer"
            target="_blank"
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent-text hover:underline"
          >
            Terms
            <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
          </a>
        )}
      </section>
    </div>
  );
}

function RecordRow({
  record,
  listOnly,
  onOpen,
}: {
  readonly record: PromotionRecord;
  readonly listOnly: ListOnlyReason | undefined;
  readonly onOpen: (record: PromotionRecord) => void;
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
      onClick={openable ? () => onOpen(record) : undefined}
      className={`border-b border-subtle last:border-b-0 ${rowClass}`}
    >
      <td className={`${td} ${faded ? 'text-tertiary' : 'font-medium text-primary'}`}>
        {openable ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(record);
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
}: {
  readonly records: readonly PromotionRecord[];
  readonly listOnly?: Readonly<Record<string, ListOnlyReason>>;
}) {
  // The last opened record stays set while the drawer slides out, so it closes with its content.
  const [open, setOpen] = useState<PromotionRecord | undefined>(undefined);
  const [isOpen, setIsOpen] = useState(false);
  const show = (record: PromotionRecord) => {
    setOpen(record);
    setIsOpen(true);
  };
  if (records.length === 0)
    return (
      <div className="rounded-md bg-surface shadow-card p-5 text-center text-sm text-tertiary">
        No promotions read yet.
      </div>
    );
  const status = open === undefined ? undefined : statusOf(open);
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
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        {open?.promotion === undefined || status === undefined ? null : (
          <SheetContent>
            <SheetHeader>
              <SheetTitle>{open.name}</SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex flex-wrap items-center gap-2">
                    {open.promotion.verticals.map((v) => (
                      <VerticalBadge key={v} vertical={v} />
                    ))}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <StatusDot status={status.dot} />
                    <span>{status.label}</span>
                  </span>
                </div>
              </SheetDescription>
            </SheetHeader>
            <SheetBody>
              <PromotionDetail promotion={open.promotion} />
            </SheetBody>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
