'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button.tsx';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import type { LineDraft } from '@/data/line-drafts.ts';
import { ComplianceResults } from '../generate/[id]/compliance-panel.tsx';
import { PromotionFields } from '../generate/[id]/promotion-card.tsx';
import { ComplianceCell } from '../generate/compliance-cell.tsx';
import { complianceState } from '../generate/compliance-state.ts';
import { COMPLIANCE_SUB, COMPLIANCE_TITLE, originLine } from '../generate/copy.ts';
import { OPEN_IN_GENERATOR, draftOf } from './copy.ts';

const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';

/**
 * One draft as the /compare drawer shows it (backlog item 8), without the sheet around it: its
 * values with the reason behind each (the generator's own rendering, `PromotionFields`), its
 * compliance result rule by rule (`ComplianceResults`: not assessed is never shown as passed), and
 * a link to the draft in the generator for chat and export.
 */
export function DraftDrawerView({
  draft,
  line,
  jurisdictions,
}: {
  readonly draft: LineDraft;
  /** The comparison line, as /compare names it. */
  readonly line: string;
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
}) {
  const { promotion, origin } = draft;
  return (
    <>
      <SheetHeader>
        <SheetTitle>{promotion.name}</SheetTitle>
        <SheetDescription asChild>
          <div className="grid gap-2">
            <span className="flex flex-wrap items-center gap-2">
              {promotion.verticals.map((v) => (
                <VerticalBadge key={v} vertical={v} />
              ))}
              <span>{draftOf(line)}</span>
            </span>
            <span className="text-small text-tertiary">{originLine(origin)}</span>
          </div>
        </SheetDescription>
        <Button asChild size="sm" variant="secondary" className="w-fit">
          <Link
            href={`/compare/${draft.origin.vertical}/${draft.origin.row}/${draft.origin.form}?tab=draft`}
            data-open-generator=""
          >
            {OPEN_IN_GENERATOR}
          </Link>
        </Button>
      </SheetHeader>
      <SheetBody className="grid content-start gap-8">
        <div data-testid="draft-values" className="grid gap-5">
          <PromotionFields promotion={promotion} reasons={draft.reasons} />
        </div>
        <section
          data-testid="draft-compliance"
          data-state={complianceState(draft.report, jurisdictions).kind}
          className="grid gap-4"
        >
          <div className="grid gap-1">
            <div className="flex items-center justify-between gap-4">
              <h3 className={sectionLabel}>{COMPLIANCE_TITLE}</h3>
              <ComplianceCell report={draft.report} jurisdictions={jurisdictions} />
            </div>
            <p className="text-small text-tertiary">{COMPLIANCE_SUB}</p>
          </div>
          <ComplianceResults report={draft.report} jurisdictions={jurisdictions} />
        </section>
      </SheetBody>
    </>
  );
}

/**
 * The side drawer of a line's draft on /compare. Keep the last `draft` set while `open` turns
 * false, so the drawer closes with its content. `returnFocus` is the control focus goes back to
 * on close (the drawer has no Radix trigger): the draft's button that opened it, or, after
 * Generate (which is gone once the line has a draft), a function that finds the new draft's button
 * at close time.
 */
export function DraftDrawer({
  open,
  onOpenChange,
  draft,
  line,
  jurisdictions,
  returnFocus,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly draft: LineDraft | undefined;
  readonly line: string;
  readonly jurisdictions: readonly string[];
  readonly returnFocus?: HTMLElement | (() => HTMLElement | null | undefined) | null | undefined;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {draft === undefined ? null : (
        <SheetContent
          data-testid="draft-drawer"
          onCloseAutoFocus={(event) => {
            const target = typeof returnFocus === 'function' ? returnFocus() : returnFocus;
            if (target === undefined || target === null || !target.isConnected) return;
            event.preventDefault();
            target.focus();
          }}
        >
          <DraftDrawerView draft={draft} line={line} jurisdictions={jurisdictions} />
        </SheetContent>
      )}
    </Sheet>
  );
}
