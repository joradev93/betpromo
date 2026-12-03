'use client';

import { Button } from '@/components/ui/button.tsx';
import { CompliancePanel } from '../../../../generate/[id]/compliance-panel.tsx';
import { ExportDialog } from '../../../../generate/[id]/export-dialog.tsx';
import { PromotionCard } from '../../../../generate/[id]/promotion-card.tsx';
import type { Highlight } from '../../../../generate/[id]/turn.ts';
import type { LineDraftScreen } from './actions.ts';
import { DISCUSS_FIRST, GENERATE, NO_DRAFT_TITLE } from './copy.ts';

/** The draft tab while the line has no draft: Generate on a gap line, and the chat on every line. */
export function NoDraft({
  gap,
  onGenerate,
  pending,
  error,
}: {
  readonly gap: boolean;
  readonly onGenerate: () => void;
  readonly pending: boolean;
  /** Why the last Generate failed, in plain words. */
  readonly error?: string;
}) {
  return (
    <div
      data-testid="no-draft"
      className="flex items-center justify-between gap-6 rounded-md bg-surface p-5 shadow-card"
    >
      <div className="grid gap-1">
        <p className="text-sm font-medium text-primary">{NO_DRAFT_TITLE}</p>
        <p className="text-small text-tertiary">{DISCUSS_FIRST}</p>
        {error === undefined ? null : (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
      {gap ? (
        <Button size="sm" onClick={onGenerate} disabled={pending}>
          {GENERATE}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The line's draft (what `/generate/[id]` showed on its left, S10h spec §7.1): values with their
 * reasons, how it works, the drafted terms, Export, and its live compliance. What the running chat
 * turn changed is set off on both.
 */
export function DraftTab({
  draft,
  highlight,
  jurisdictions,
}: {
  readonly draft: LineDraftScreen;
  readonly highlight: Highlight | undefined;
  readonly jurisdictions: readonly string[];
}) {
  return (
    <div className="grid gap-6">
      {/* Export sits in the card's header, where a promotion shows "Open on <site>", so the draft
          card starts where every other tab's card does (owner request, 2026-12-03). */}
      <PromotionCard
        promotion={draft.promotion}
        reasons={draft.reasons}
        origin={draft.origin}
        changed={new Set(highlight?.fields ?? [])}
        action={
          <ExportDialog
            promotion={draft.promotion}
            fileName={`generated-promotion-${draft.id === '' ? 'new' : draft.id}.json`}
          />
        }
      />
      <CompliancePanel
        report={draft.report}
        jurisdictions={jurisdictions}
        {...(highlight === undefined ? {} : { changed: highlight.rules })}
      />
    </div>
  );
}
