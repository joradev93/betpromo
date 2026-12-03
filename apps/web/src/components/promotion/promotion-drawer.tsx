'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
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
import type { DrawerPromotion } from '@/data/promotion-source.ts';
import { PromotionDetail, SourceLink } from './promotion-detail.tsx';

export type { DrawerPromotion } from '@/data/promotion-source.ts';

function statusOf(status: NonNullable<DrawerPromotion['status']>) {
  return status === 'pending_removal'
    ? ({ label: 'Not seen in the last scan', dot: 'warning' } as const)
    : ({ label: 'Active', dot: 'success' } as const);
}

/** Verticals, then the record status when there is one. */
function Facts({ item }: { readonly item: DrawerPromotion }) {
  const status = item.status === undefined ? undefined : statusOf(item.status);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex flex-wrap items-center gap-2">
        {item.promotion.verticals.map((v) => (
          <VerticalBadge key={v} vertical={v} />
        ))}
      </span>
      {status === undefined ? null : (
        <span className="inline-flex items-center gap-2">
          <StatusDot status={status.dot} />
          <span>{status.label}</span>
        </span>
      )}
    </div>
  );
}

/**
 * What the drawer shows, without the sheet around it: one promotion's detail, or, for several,
 * their names first (`selectedId` unset) and then the chosen one with a way back. `title` names
 * what the list is (for example the comparison line and the party); one promotion is titled by
 * its own name.
 */
export function PromotionDrawerView({
  promotions,
  title,
  selectedId,
  onSelect,
}: {
  readonly promotions: readonly DrawerPromotion[];
  readonly title: string;
  readonly selectedId?: string | undefined;
  readonly onSelect: (id: string | undefined) => void;
}) {
  const many = promotions.length > 1;
  const item = many ? promotions.find((p) => p.id === selectedId) : promotions[0];
  if (item === undefined) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>{`${String(promotions.length)} promotions`}</SheetTitle>
          <SheetDescription>{title}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <ul className="grid gap-2">
            {promotions.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-promotion-choice={p.id}
                  onClick={() => onSelect(p.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm border border-subtle px-4 py-3 text-left transition-colors duration-150 ease-out hover:bg-elevated"
                >
                  <span className="grid gap-2">
                    <span className="text-sm font-medium text-primary">{p.name}</span>
                    <Facts item={p} />
                  </span>
                  <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-tertiary" />
                </button>
              </li>
            ))}
          </ul>
        </SheetBody>
      </>
    );
  }
  return (
    <>
      <SheetHeader>
        {many ? (
          <button
            type="button"
            data-promotion-back=""
            onClick={() => onSelect(undefined)}
            className="inline-flex w-fit cursor-pointer items-center gap-1 text-sm font-medium text-accent-text hover:underline"
          >
            <ChevronLeftIcon aria-hidden="true" className="size-4" />
            {`All ${String(promotions.length)} promotions`}
          </button>
        ) : null}
        <SheetTitle>{item.name}</SheetTitle>
        {/* The source page, at the top of the drawer (owner request, 2026-12-01). */}
        {item.sourceUrl === undefined ? null : <SourceLink url={item.sourceUrl} />}
        <SheetDescription asChild>
          <div>
            <Facts item={item} />
          </div>
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        <PromotionDetail
          promotion={item.promotion}
          whose={item.status === undefined ? 'yours' : 'theirs'}
        />
      </SheetBody>
    </>
  );
}

/**
 * The side drawer of a promotion, shared by /competitors/[domain] and /compare. Pass the
 * promotions behind what was clicked: one opens its detail directly; several are listed by name
 * first. Keep the last `promotions` set while `open` turns false, so the drawer closes with its
 * content. The chosen one resets whenever the drawer opens again. `returnFocus` is the control that
 * opened it: the drawer has no Radix trigger, so focus is sent back there on close.
 */
export function PromotionDrawer({
  open,
  onOpenChange,
  promotions,
  title,
  returnFocus,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly promotions: readonly DrawerPromotion[];
  readonly title: string;
  readonly returnFocus?: HTMLElement | null | undefined;
}) {
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [shown, setShown] = useState({ open, promotions });
  if (shown.open !== open || shown.promotions !== promotions) {
    // Opening again, or another list, starts at the names; closing keeps the view as it slides out.
    if ((open && !shown.open) || shown.promotions !== promotions) setSelectedId(undefined);
    setShown({ open, promotions });
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {promotions.length === 0 ? null : (
        <SheetContent
          onCloseAutoFocus={(event) => {
            if (returnFocus === undefined || returnFocus === null || !returnFocus.isConnected)
              return;
            event.preventDefault();
            returnFocus.focus();
          }}
        >
          <PromotionDrawerView
            promotions={promotions}
            title={title}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </SheetContent>
      )}
    </Sheet>
  );
}
