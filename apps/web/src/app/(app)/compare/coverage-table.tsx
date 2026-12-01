'use client';

import { verticalLabel } from '@betpromo/alert/format';
import type { Cell, Line, CoverageTable as Table } from '@betpromo/compare';
import { summaryLine } from '@betpromo/compare';
import type { Vertical } from '@betpromo/domain';
import type { TargetLine } from '@betpromo/generation';
import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState, useTransition } from 'react';
import { AbsentVertical } from '@/components/honesty/absent-vertical.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import type { DrawerPromotion } from '@/components/promotion/promotion-drawer.tsx';
import { PromotionDrawer } from '@/components/promotion/promotion-drawer.tsx';
import { Button } from '@/components/ui/button.tsx';
import { GapBadge } from '@/components/ui/gap-badge.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import type { ComparePromotions } from '@/data/compare-view.ts';
import type { LineDraft } from '@/data/line-drafts.ts';
import type { GenerateLineResult } from './actions.ts';
import {
  DRAFT_COLUMN,
  GENERATE,
  GENERATE_LINE_FAILED,
  NO_DRAFT,
  draftLabel,
  generateFailed,
  generateLabel,
} from './copy.ts';
import { DraftDrawer } from './draft-drawer.tsx';

export interface Party {
  readonly id: string;
  readonly label: string;
}

/** At most this many promotion names under a check; the rest open from "+N more". */
export const NAMES_SHOWN = 3;

/**
 * The names of the promotions behind a check, under it (owner request, 2026-12-01): each opens that
 * promotion in the drawer. Past `NAMES_SHOWN`, "+N more" opens the whole list.
 */
function PromotionNames({
  behind,
  onOpen,
}: {
  readonly behind: readonly DrawerPromotion[];
  readonly onOpen: (trigger: HTMLElement, items: readonly DrawerPromotion[]) => void;
}) {
  const shown = behind.slice(0, NAMES_SHOWN);
  const more = behind.length - shown.length;
  return (
    <span className="grid justify-items-start gap-0.5">
      {shown.map((item) => (
        <button
          key={item.id}
          type="button"
          data-promotion-name={item.id}
          title={item.name}
          onClick={(e) => onOpen(e.currentTarget, [item])}
          className="max-w-44 cursor-pointer truncate text-left text-xs text-accent-text hover:underline"
        >
          {item.name}
        </button>
      ))}
      {more > 0 ? (
        <button
          type="button"
          data-promotion-more=""
          onClick={(e) => onOpen(e.currentTarget, behind)}
          className="cursor-pointer text-left text-xs text-tertiary hover:text-accent-text hover:underline"
        >
          {`+${String(more)} more`}
        </button>
      ) : null}
    </span>
  );
}

function CellView({
  cell,
  vertical,
  behind,
  openLabel,
  onOpen,
}: {
  readonly cell: Cell | undefined;
  readonly vertical: Vertical;
  /** The promotions behind a covered cell; a check with some opens them. */
  readonly behind: readonly DrawerPromotion[];
  /** Who offers what, for the check's name: "spinfield.example offers Deposit offer · bonus". */
  readonly openLabel: string;
  /** Opens the drawer on `items`: all of `behind` from the check, one from its name. */
  readonly onOpen: (trigger: HTMLElement, items: readonly DrawerPromotion[]) => void;
}) {
  switch (cell) {
    // A green check and a red cross (owner request, 2026-12-01; they replace the filled and
    // empty circles). The label carries the meaning; colour only repeats it.
    case 'covered':
      return behind.length > 0 ? (
        <span className="grid justify-items-start gap-1">
          <button
            type="button"
            aria-label={`${openLabel} — show ${
              behind.length === 1 ? 'promotion' : `${String(behind.length)} promotions`
            }`}
            data-cell="covered"
            onClick={(e) => onOpen(e.currentTarget, behind)}
            className="-m-1 inline-flex cursor-pointer rounded-sm p-1 text-success transition-colors duration-150 ease-out hover:bg-elevated"
          >
            <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
          </button>
          <PromotionNames behind={behind} onOpen={onOpen} />
        </span>
      ) : (
        <span
          role="img"
          aria-label="offers"
          data-cell="covered"
          className="inline-flex text-success"
        >
          <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
        </span>
      );
    case 'not_covered':
      return (
        <span
          role="img"
          aria-label="does not offer"
          data-cell="not_covered"
          className="inline-flex text-danger"
        >
          <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
        </span>
      );
    case 'absent':
      // A line of a multi-product table never has an absent column; `multi` is not a product.
      return vertical === 'multi' ? null : <AbsentVertical vertical={vertical} />;
    case 'not_placed':
      // Your promotions here could not be placed in a line: nothing is known, so no mark.
      return <span className="text-xs text-tertiary">not placed</span>;
    case 'not_scanned':
      return <span className="text-xs text-tertiary">not scanned yet</span>;
    default:
      return <span className="text-xs text-tertiary">not confirmed</span>;
  }
}

/** The known promotions behind one party's cell on a line, in the line's order. */
function behindCell(
  line: Line,
  party: string,
  promotions: ComparePromotions,
): readonly DrawerPromotion[] {
  const known = promotions[party] ?? {};
  return (line.promotionIds[party] ?? []).flatMap((id) => {
    const item = known[id];
    return item === undefined ? [] : [item];
  });
}

/** Makes one draft for a line ("Generate"): the server action `generateLineAction`. */
export type GenerateDraft = (line: TargetLine) => Promise<GenerateLineResult>;

/**
 * Runs the action for one line. A call that fails outright (network, a session that ended, a page
 * older than the server) becomes the plain failure message, never an error page.
 */
export async function generateSafely(
  generateDraft: GenerateDraft,
  line: TargetLine,
): Promise<GenerateLineResult> {
  try {
    return await generateDraft(line);
  } catch (error) {
    console.error('Generate failed', error);
    return { ok: false, message: GENERATE_LINE_FAILED };
  }
}

/** The newer of two drafts of one line: the later created, then the later stored (larger id). */
function newer(a: LineDraft | undefined, b: LineDraft | undefined): LineDraft | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? a : b;
  return BigInt(a.id) >= BigInt(b.id) ? a : b;
}

/** A line's draft cell: its newest draft (a button that opens it) or an em-dash, never a zero. */
function DraftView({
  draft,
  line,
  lineKey,
  onOpen,
}: {
  readonly draft: LineDraft | undefined;
  readonly line: string;
  readonly lineKey: string;
  readonly onOpen: (trigger: HTMLElement) => void;
}) {
  if (draft === undefined) {
    return (
      <span data-draft="none">
        <HistoricValue value={{ kind: 'none', reason: NO_DRAFT }} />
      </span>
    );
  }
  return (
    <button
      type="button"
      data-draft={draft.id}
      data-draft-line={lineKey}
      aria-label={draftLabel(draft.promotion.name, line)}
      title={draft.promotion.name}
      onClick={(e) => onOpen(e.currentTarget)}
      className="max-w-48 cursor-pointer truncate text-left font-medium text-accent-text hover:underline"
    >
      {draft.promotion.name}
    </button>
  );
}

/**
 * One vertical's coverage grid: lines down, You, each competitor, then your draft across. A check
 * with known promotions behind it opens them in the shared promotion drawer, and their names under
 * it open each one; a line's newest draft
 * opens in the draft drawer. A gap row with no draft yet offers Generate: one draft for that line,
 * which opens at once. Once a line has a draft, Generate is gone, so nothing is drafted twice
 * (owner request, 2026-12-01).
 */
export function CoverageTable({
  table,
  competitors,
  youAdded = true,
  notice,
  promotions = {},
  drafts,
  jurisdictions = [],
  generateDraft,
}: {
  readonly table: Table;
  /**
   * A warning shown under the heading: the re-scan notice for a vertical the operator added
   * after setup (spec stage 02), where the incomplete data actually misleads.
   */
  readonly notice?: ReactNode;
  /** False when the operator has added no promotions: the You column then claims nothing. */
  readonly youAdded?: boolean;
  readonly competitors: readonly Party[];
  /** The drawer's data for the promotions the lines name (`loadCompareView`). */
  readonly promotions?: ComparePromotions;
  /**
   * The newest draft of each line, by line key (`loadLineDrafts`). Given, the table shows the
   * "Your draft" column; a multi-product table never does (nothing is drafted for it).
   */
  readonly drafts?: Readonly<Record<string, LineDraft>>;
  /** The licences the operator holds, for a draft's compliance. */
  readonly jurisdictions?: readonly string[];
  /** Given, each gap row offers Generate. */
  readonly generateDraft?: GenerateDraft;
}) {
  // The last opened cell stays set while the drawer slides out, so it closes with its content.
  const [opened, setOpened] = useState<{
    readonly title: string;
    readonly items: readonly DrawerPromotion[];
    /** The check that opened it: focus returns there when the drawer closes. */
    readonly trigger?: HTMLElement;
  }>({ title: '', items: [] });
  const [isOpen, setIsOpen] = useState(false);
  // Drafts made here since the page loaded: shown at once, before the page data refreshes.
  const [made, setMade] = useState<Readonly<Record<string, LineDraft>>>({});
  const [pending, setPending] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const [, startTransition] = useTransition();
  const [draftOpened, setDraftOpened] = useState<{
    readonly draft: LineDraft | undefined;
    readonly line: string;
    /** Where focus goes on close: the draft's button, or a lookup of it after Generate. */
    readonly trigger?: HTMLElement | (() => HTMLElement | null);
  }>({ draft: undefined, line: '' });
  const [draftIsOpen, setDraftIsOpen] = useState(false);
  const drafting = drafts !== undefined && table.vertical !== 'multi';
  const draftOf = (line: Line): LineDraft | undefined => newer(drafts?.[line.key], made[line.key]);
  const openDraft = (
    draft: LineDraft,
    line: Line,
    trigger: HTMLElement | (() => HTMLElement | null),
  ) => {
    setDraftOpened({ draft, line: line.label, trigger });
    setDraftIsOpen(true);
  };
  const generate = (line: Line, button: HTMLElement) => {
    if (generateDraft === undefined || table.vertical === 'multi') return;
    const target: TargetLine = { vertical: table.vertical, row: line.row, form: line.form };
    setPending(line.key);
    setFailed(undefined);
    startTransition(async () => {
      try {
        const result = await generateSafely(generateDraft, target);
        if (result.ok) {
          setMade((was) => ({ ...was, [line.key]: result.draft }));
          // Generate is gone now that the line has a draft: focus returns to the draft's button.
          const row = button.closest('tr');
          openDraft(
            result.draft,
            line,
            () =>
              row?.querySelector<HTMLElement>(`[data-draft-line="${CSS.escape(line.key)}"]`) ??
              null,
          );
        } else {
          setFailed(generateFailed(line.label, result.message));
        }
      } finally {
        // Whatever happened, the Generate buttons work again.
        setPending(undefined);
      }
    });
  };
  const columns: readonly Party[] = [{ id: 'you', label: 'You' }, ...competitors];
  const gaps = new Set(table.gaps);
  const unplaced = columns.flatMap((c) => {
    const count = table.unplaced[c.id];
    return count !== undefined && count > 0 ? [{ label: c.label, id: c.id, count }] : [];
  });
  return (
    <section className="grid gap-3 rounded-md bg-surface shadow-card p-5">
      <h2 className="text-lg font-bold tracking-tight">{`${verticalLabel(table.vertical)} lines`}</h2>
      {notice}
      <table className="w-full text-left text-small">
        <thead className="text-tertiary">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">
              Line
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Vertical
            </th>
            {columns.map((c) => (
              <th key={c.id} scope="col" className="px-3 py-2 font-medium">
                {c.label}
              </th>
            ))}
            {/* The draft column comes last, after every competitor (owner request, 2026-12-01). */}
            {drafting ? (
              <th scope="col" className="px-3 py-2 font-medium">
                {DRAFT_COLUMN}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {table.lines.map((line) => (
            <tr key={line.key} className="border-t border-subtle">
              <th scope="row" className="py-2 pr-4 font-normal">
                {line.label}
                {gaps.has(line.key) ? <GapBadge className="ml-2" /> : null}
              </th>
              <td data-column="vertical" className="px-3 py-2">
                <VerticalBadge vertical={table.vertical} />
              </td>
              {columns.map((c) => (
                <td key={c.id} data-party={c.id} className="px-3 py-2">
                  {c.id === 'you' && !youAdded ? (
                    <span className="text-xs text-tertiary">not added yet</span>
                  ) : (
                    <CellView
                      cell={line.cells[c.id]}
                      vertical={table.vertical}
                      behind={behindCell(line, c.id, promotions)}
                      openLabel={
                        c.id === 'you'
                          ? `You offer ${line.label}`
                          : `${c.label} offers ${line.label}`
                      }
                      onOpen={(trigger, items) => {
                        setOpened({
                          title: `${line.label} · ${c.id === 'you' ? 'your promotions' : c.label}`,
                          items,
                          trigger,
                        });
                        setIsOpen(true);
                      }}
                    />
                  )}
                </td>
              ))}
              {drafting ? (
                <td data-column="draft" className="px-3 py-2">
                  <span className="flex items-center gap-3">
                    <DraftView
                      draft={draftOf(line)}
                      line={line.label}
                      lineKey={line.key}
                      onOpen={(trigger) => {
                        const draft = draftOf(line);
                        if (draft !== undefined) openDraft(draft, line, trigger);
                      }}
                    />
                    {generateDraft !== undefined &&
                    gaps.has(line.key) &&
                    draftOf(line) === undefined ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        aria-label={generateLabel(line.label)}
                        submitting={pending === line.key}
                        disabled={pending !== undefined}
                        onClick={(e) => generate(line, e.currentTarget)}
                      >
                        {GENERATE}
                      </Button>
                    ) : null}
                  </span>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Nothing was compared without your promotions: no "No gaps." (the page says why). */}
      {youAdded ? <p className="text-small text-secondary">{summaryLine(table)}</p> : null}
      {unplaced.map((c) => (
        <p key={c.id} className="text-small text-tertiary">
          {`${c.count} ${c.count === 1 ? 'promotion' : 'promotions'} of ${c.label} could not be placed in a line`}
        </p>
      ))}
      {failed === undefined ? null : (
        <p role="alert" className="text-small text-danger">
          {failed}
        </p>
      )}
      <PromotionDrawer
        open={isOpen}
        onOpenChange={setIsOpen}
        promotions={opened.items}
        title={opened.title}
        returnFocus={opened.trigger}
      />
      {drafting ? (
        <DraftDrawer
          open={draftIsOpen}
          onOpenChange={setDraftIsOpen}
          draft={draftOpened.draft}
          line={draftOpened.line}
          jurisdictions={jurisdictions}
          returnFocus={draftOpened.trigger}
        />
      ) : null}
    </section>
  );
}
