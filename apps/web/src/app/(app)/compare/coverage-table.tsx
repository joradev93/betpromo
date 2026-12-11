'use client';

import { verticalLabel } from '@betpromo/alert/format';
import type { Cell, Line, CoverageTable as Table } from '@betpromo/compare';
import { summaryLine } from '@betpromo/compare';
import type { Vertical } from '@betpromo/domain';
import type { TargetLine } from '@betpromo/generation';
import type { ReactNode } from 'react';
import { useState, useTransition } from 'react';
import { AbsentVertical } from '@/components/honesty/absent-vertical.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import Link from 'next/link';
import type { DrawerPromotion } from '@/components/promotion/promotion-drawer.tsx';
import { PromotionDrawer } from '@/components/promotion/promotion-drawer.tsx';
import { Button } from '@/components/ui/button.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import type { LineStatus } from '@/components/ui/line-badge.tsx';
import { LineBadge } from '@/components/ui/line-badge.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import type { ComparePromotions } from '@/data/compare-view.ts';
import type { LineDraft } from '@/data/line-drafts.ts';
import { lineHref, onlyAsOption } from '@/data/line-view.ts';
import { cn } from '@/lib/cn.ts';
import type { GenerateLineResult } from './actions.ts';
import {
  DRAFT_COLUMN,
  GENERATE,
  GENERATE_LINE_FAILED,
  NO_DRAFT,
  draftLabel,
  generateFailed,
  generateLabel,
  NO_OFFER,
  OFFERED,
  ONE_OPTION,
  OPTION_TAG,
  offerCount,
  STATUS_COLUMN,
} from './copy.ts';

export interface Party {
  readonly id: string;
  readonly label: string;
}

/** One promotion name shows in a cell; the rest open from "+N" (owner request, 2026-12-08). */
export const NAMES_SHOWN = 1;

/**
 * A cell's mark (owner requests, 2026-12-08; it replaces the green check and red cross): a badge
 * with a status dot and words, green "2 offers" (how many promotions are behind the cell) or red
 * "no offer". The words carry the meaning; the dot only repeats them (design brief §10).
 */
const DOT_BADGE =
  'inline-flex shrink-0 items-center gap-1 rounded-sm border border-default bg-surface px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-secondary';

/** `count` is the number of promotions behind a covered cell; undefined when they are not known. */
function DotBadge({ covered, count }: { readonly covered: boolean; readonly count?: number }) {
  return (
    <>
      <StatusDot status={covered ? 'success' : 'danger'} />
      {covered ? (count === undefined ? OFFERED : offerCount(count)) : NO_OFFER}
    </>
  );
}

/**
 * The promotions behind a covered cell, after its badge on the same line (owner request,
 * 2026-12-08, option B): the first name, cut with an ellipsis (the full name on hover), then "+N"
 * for the rest. Each opens the party's tab of the line page (S10h).
 */
function PromotionNames({
  behind,
  href,
}: {
  readonly behind: readonly DrawerPromotion[];
  readonly href: string;
}) {
  const shown = behind.slice(0, NAMES_SHOWN);
  const more = behind.length - shown.length;
  return (
    <>
      {shown.map((item) => (
        <Link
          key={item.id}
          href={href}
          data-promotion-name={item.id}
          title={item.name}
          className="max-w-40 truncate text-small text-accent-text hover:underline"
        >
          {item.name}
        </Link>
      ))}
      {more > 0 ? (
        <Link
          href={href}
          data-promotion-more=""
          aria-label={`${String(more)} more ${more === 1 ? 'promotion' : 'promotions'}`}
          title={behind
            .slice(NAMES_SHOWN)
            .map((p) => p.name)
            .join(', ')}
          className="text-xs text-tertiary hover:text-accent-text hover:underline"
        >
          {`+${String(more)}`}
        </Link>
      ) : null}
    </>
  );
}

function CellView({
  cell,
  vertical,
  behind,
  openLabel,
  href,
  option = false,
}: {
  readonly cell: Cell | undefined;
  readonly vertical: Vertical;
  /** The promotions behind a covered cell; an "offers" badge with some opens them. */
  readonly behind: readonly DrawerPromotion[];
  /** Who offers what, for the badge's name: "spinfield.example offers Deposit offer · bonus". */
  readonly openLabel: string;
  /** The party's tab of the line page; absent where there is no line page (multi-product). */
  readonly href: string | undefined;
  /** Every promotion behind it is on the line only as one option the player picks. */
  readonly option?: boolean;
}) {
  switch (cell) {
    case 'covered':
      return behind.length > 0 && href !== undefined ? (
        // One line: the badge first, then the names and the option tag (owner, 2026-12-08). The
        // name's track may shrink to nothing, so a narrow table cuts the name, never the badge.
        <span className="grid grid-flow-col grid-cols-[auto_minmax(0,max-content)] auto-cols-max items-center justify-start gap-2">
          <Link
            href={href}
            aria-label={`${openLabel} — show ${
              behind.length === 1 ? 'promotion' : `${String(behind.length)} promotions`
            }`}
            data-cell="covered"
            className={cn(DOT_BADGE, 'transition-colors duration-150 ease-out hover:bg-elevated')}
          >
            <DotBadge covered count={behind.length} />
          </Link>
          <PromotionNames behind={behind} href={href} />
          {option ? (
            <span
              data-option=""
              title={ONE_OPTION}
              className="rounded-sm border border-default px-1 text-xs text-tertiary"
            >
              {OPTION_TAG}
            </span>
          ) : null}
        </span>
      ) : (
        <span role="img" aria-label="offers" data-cell="covered" className={DOT_BADGE}>
          <DotBadge covered />
        </span>
      );
    case 'not_covered':
      return (
        <span role="img" aria-label="does not offer" data-cell="not_covered" className={DOT_BADGE}>
          <DotBadge covered={false} />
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

/** A line's draft cell: its newest draft (a link to the line's draft tab) or an em-dash, never a zero. */
function DraftView({
  draft,
  line,
  lineKey,
  href,
}: {
  readonly draft: LineDraft | undefined;
  readonly line: string;
  readonly lineKey: string;
  readonly href: string;
}) {
  if (draft === undefined) {
    return (
      <span data-draft="none" className="whitespace-nowrap">
        <HistoricValue value={{ kind: 'none', reason: NO_DRAFT }} />
      </span>
    );
  }
  return (
    // The name's track may shrink to nothing, so a narrow table cuts the name, not the table.
    <span className="grid grid-cols-[minmax(0,max-content)]">
      <Link
        href={href}
        data-draft={draft.id}
        data-draft-line={lineKey}
        aria-label={draftLabel(draft.promotion.name, line)}
        title={draft.promotion.name}
        className="max-w-40 truncate text-left font-medium text-accent-text hover:underline"
      >
        {draft.promotion.name}
      </Link>
    </span>
  );
}

/**
 * Where you stand on a line (owner, 2026-12-03): a gap; a line only you cover; a line you and a
 * competitor both cover (matched). Undefined for a line you have not placed a promotion on and that
 * is not a gap (your promotions could not be placed, or you added none): nothing is claimed.
 */
export function lineStatus(line: Line, gap: boolean): LineStatus | undefined {
  if (gap) return 'gap';
  if (line.cells['you'] !== 'covered') return undefined;
  const shared = Object.entries(line.cells).some(
    ([id, cell]) => id !== 'you' && cell === 'covered',
  );
  return shared ? 'matched' : 'only_you';
}

/**
 * A row's tint: a gap light yellow (owner request, 2026-12-08; it was light red), a line only you
 * cover light green, a matched line none.
 */
const TINT: Readonly<Record<LineStatus, string | undefined>> = {
  gap: 'bg-warning-subtle',
  only_you: 'bg-success-subtle',
  matched: undefined,
};

export function tintOf(line: Line, gap: boolean): string | undefined {
  const status = lineStatus(line, gap);
  return status === undefined ? undefined : TINT[status];
}

/** "2 of your promotions could not be placed in a line", "1 promotion of rival.com ...". */
function unplacedText(id: string, label: string, count: number): string {
  return id === 'you'
    ? `${String(count)} of your promotions could not be placed in a line`
    : `${String(count)} ${count === 1 ? 'promotion' : 'promotions'} of ${label} could not be placed in a line`;
}

const RANK: Readonly<Record<LineStatus, number>> = { gap: 0, matched: 1, only_you: 2 };

/**
 * Gap lines first, then matched lines, then lines only you cover, then any other (owner requests,
 * 2026-12-03 and 2026-12-08: yellow, untinted, green); the comparison's order inside each group.
 */
export function orderLines(lines: readonly Line[], gaps: readonly string[]): Line[] {
  const gap = new Set(gaps);
  const rank = (l: Line) => {
    const status = lineStatus(l, gap.has(l.key));
    return status === undefined ? 3 : RANK[status];
  };
  return [...lines].sort((a, b) => rank(a) - rank(b));
}

/**
 * One vertical's coverage grid: lines down (gap lines first, tinted light yellow; then matched
 * lines, untinted; then lines only you cover, light green; each with its badge), You, each
 * competitor, then your draft across (S10h). The line's name, an "offers" badge, the names beside it
 * and the line's draft all open the line page, on the matching tab. A gap row with no
 * draft yet offers Generate: one draft for that line, which then opens on its line page. Once a
 * line has a draft, Generate is gone, so nothing is drafted twice (owner request, 2026-12-01).
 */
export function CoverageTable({
  table,
  competitors,
  youAdded = true,
  notice,
  promotions = {},
  drafts,
  generateDraft,
  onDrafted = (href: string) => {
    window.location.assign(href);
  },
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
  /** Given, each gap row offers Generate. */
  readonly generateDraft?: GenerateDraft;
  /** Where a new draft opens: its line page, by default by a full page load. */
  readonly onDrafted?: (href: string) => void;
}) {
  // Drafts made here since the page loaded: shown at once, before the page data refreshes.
  const [made, setMade] = useState<Readonly<Record<string, LineDraft>>>({});
  const [pending, setPending] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const [, startTransition] = useTransition();
  // An unplaced promotion opened from its name, and the name that opened it.
  const [shown, setShown] = useState<DrawerPromotion | undefined>(undefined);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const drafting = drafts !== undefined && table.vertical !== 'multi';
  const draftOf = (line: Line): LineDraft | undefined => newer(drafts?.[line.key], made[line.key]);
  /** The line page of a line (S10h); none for a multi-product table. */
  const hrefOf = (line: Line, tab?: string): string | undefined =>
    table.vertical === 'multi'
      ? undefined
      : lineHref({ vertical: table.vertical, row: line.row, form: line.form }, tab);
  const generate = (line: Line) => {
    if (generateDraft === undefined || table.vertical === 'multi') return;
    const target: TargetLine = { vertical: table.vertical, row: line.row, form: line.form };
    setPending(line.key);
    setFailed(undefined);
    startTransition(async () => {
      try {
        const result = await generateSafely(generateDraft, target);
        if (result.ok) {
          setMade((was) => ({ ...was, [line.key]: result.draft }));
          // The new draft opens on its line page, on the draft tab (S10h).
          onDrafted(lineHref(target, 'draft'));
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
    // The names of those promotions, where the page has them (second user test, 2026-12-02).
    const names = (table.unplacedIds?.[c.id] ?? []).flatMap((id) => {
      const promotion = promotions[c.id]?.[id];
      return promotion === undefined ? [] : [{ id, promotion }];
    });
    return count !== undefined && count > 0 ? [{ label: c.label, id: c.id, count, names }] : [];
  });
  return (
    // The look of the landing page's comparison table (owner request, 2026-12-08): the table runs
    // edge to edge in its card, a ruled header, roomy rows, and the line's status at the row's end.
    <section className="grid gap-4 overflow-hidden rounded-md bg-surface pb-5 shadow-card">
      <div className="grid gap-3 px-6 pt-5">
        <h2 className="text-lg font-bold tracking-tight">{`${verticalLabel(table.vertical)} lines`}</h2>
        {notice}
      </div>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-default text-small text-tertiary">
            <th scope="col" className="py-3 pr-3 pl-6 font-medium">
              Line
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Vertical
            </th>
            {columns.map((c) => (
              <th key={c.id} scope="col" className="px-3 py-3 font-medium">
                {c.label}
              </th>
            ))}
            {/* The draft column comes after every competitor (owner request, 2026-12-01). */}
            {drafting ? (
              <th scope="col" className="px-3 py-3 font-medium">
                {DRAFT_COLUMN}
              </th>
            ) : null}
            <th scope="col" className="py-3 pr-6 pl-3">
              <span className="sr-only">{STATUS_COLUMN}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {orderLines(table.lines, table.gaps).map((line) => (
            <tr
              key={line.key}
              data-line={line.key}
              className={cn(
                'border-b border-subtle last:border-0',
                tintOf(line, gaps.has(line.key)),
              )}
            >
              <th scope="row" className="py-4 pr-3 pl-6 font-medium text-primary">
                {/* Capped, so a wide table gives its room to the promotion names. */}
                <span className="block max-w-44">
                  {hrefOf(line) === undefined ? (
                    line.label
                  ) : (
                    <Link href={hrefOf(line) ?? ''} className="hover:underline">
                      {line.label}
                    </Link>
                  )}
                </span>
              </th>
              <td data-column="vertical" className="px-3 py-4">
                <VerticalBadge vertical={table.vertical} />
              </td>
              {columns.map((c) => (
                <td key={c.id} data-party={c.id} className="px-3 py-4">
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
                      href={hrefOf(line, c.id)}
                      option={
                        table.vertical !== 'multi' &&
                        behindCell(line, c.id, promotions).length > 0 &&
                        behindCell(line, c.id, promotions).every((p) =>
                          onlyAsOption(p.promotion, {
                            vertical: table.vertical as Exclude<Vertical, 'multi'>,
                            row: line.row,
                            form: line.form,
                          }),
                        )
                      }
                    />
                  )}
                </td>
              ))}
              {drafting ? (
                <td data-column="draft" className="px-3 py-4">
                  <span className="flex items-center gap-3">
                    <DraftView
                      draft={draftOf(line)}
                      line={line.label}
                      lineKey={line.key}
                      href={hrefOf(line, 'draft') ?? ''}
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
                        onClick={() => generate(line)}
                      >
                        {GENERATE}
                      </Button>
                    ) : null}
                  </span>
                </td>
              ) : null}
              <td data-column="status" className="py-4 pr-6 pl-3 text-right">
                {lineStatus(line, gaps.has(line.key)) === undefined ? null : (
                  <LineBadge status={lineStatus(line, gaps.has(line.key)) as LineStatus} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* Nothing was compared without your promotions: no "No gaps." (the page says why). */}
      {youAdded ? <p className="px-6 text-small text-secondary">{summaryLine(table)}</p> : null}
      {unplaced.map((c) => (
        <p key={c.id} className="px-6 text-small text-tertiary">
          {unplacedText(c.id, c.label, c.count)}
          {c.names.length === 0 ? null : ': '}
          {c.names.map((n, i) => (
            <span key={n.id}>
              {i === 0 ? null : ', '}
              {/* Opens the promotion, so the operator can see why it has no line (user test 3). */}
              <button
                type="button"
                data-unplaced={n.id}
                onClick={(e) => {
                  setTrigger(e.currentTarget);
                  setShown(n.promotion);
                }}
                className="text-accent-text hover:underline"
              >
                {n.promotion.name}
              </button>
            </span>
          ))}
        </p>
      ))}
      <PromotionDrawer
        open={shown !== undefined}
        onOpenChange={(open) => {
          if (!open) setShown(undefined);
        }}
        returnFocus={trigger}
        promotions={shown === undefined ? [] : [shown]}
        title={shown?.name ?? ''}
      />
      {failed === undefined ? null : (
        <p role="alert" className="px-6 text-small text-danger">
          {failed}
        </p>
      )}
    </section>
  );
}
