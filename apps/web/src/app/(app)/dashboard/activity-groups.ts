// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { pillText } from '@betpromo/alert/format';
import type { Form } from '@betpromo/compare';
import type { ParsedPromotion, RuleRowId, Vertical } from '@betpromo/domain';
import { ROWS, rowOf } from '@betpromo/domain';
import type { DiffItem } from '@betpromo/identity';
import { relativeTime } from '@/components/data/competitor-table.tsx';
import { fieldLabel, valueText } from '@/components/promotion/logic-words.ts';
import { LIST_ONLY_TEXT } from '@/components/promotion/list-only-text.ts';
import type { ActivityItem } from '@/data/changes.ts';
import type { ListOnlyReason } from '@/data/competitors.ts';
import { ACTIVITY_LIMIT } from '@/data/config.ts';
import { lineHref } from '@/data/line-view.ts';

/** What happened to a promotion in the window, as the panel labels it. */
export type ActivityKind = 'new' | 'changed' | 'ended';

/** One line under a promotion: a change in words, with its provisional match when it has one. */
export interface ActivityChange {
  /** The change log row id; a provisional change is answered by it. */
  readonly id: number;
  readonly text: string;
  readonly provisional: boolean;
  readonly decision?: 'confirmed' | 'rejected' | undefined;
}

/** One promotion in the panel: plain data, so the client component gets it as it is. */
export interface ActivityGroup {
  /** The promotion id. */
  readonly key: string;
  readonly kind: ActivityKind;
  readonly domain: string;
  readonly name: string;
  /** The newest change, relative to the page's `now` ("2 days ago"). */
  readonly when: string;
  /** A new promotion's parts ("Casino · Deposit offer"); only what the parse states. */
  readonly summary?: string | undefined;
  /**
   * Why a new promotion has no detail (seen only by its name on a list), in the competitor page's
   * words: "Own page not read yet", "No promotion found on its page".
   */
  readonly noDetail?: string | undefined;
  /** Field-level changes, each once. Empty for a promotion that only appeared or ended. */
  readonly changes: readonly ActivityChange[];
  readonly openHref: string;
  /** The generator on the promotion's comparison line; none for an ended or unparsed one. */
  readonly counterHref?: string | undefined;
}

/**
 * One change in words, as the alert email words it: the field by its human label, each side by
 * its kind. A side the page does not state says so; it is never filled in (CLAUDE.md rule 2).
 * `withPart` names the part of the offer, for a promotion whose changes touch more than one.
 */
export function changeText(diff: DiffItem, withPart = true): string {
  switch (diff.kind) {
    case 'new':
      return 'New promotion';
    case 'expired':
      return 'Expired';
    case 'component_added':
      return `Added: ${pillText(diff.component)}`;
    case 'component_removed':
      return `Removed: ${pillText(diff.component)}`;
    case 'changed': {
      const where =
        !withPart || diff.component === undefined ? '' : ` (${pillText(diff.component)})`;
      const from = diff.from === undefined ? 'not stated before' : valueText(diff.field, diff.from);
      const to = diff.to === undefined ? 'no longer stated' : valueText(diff.field, diff.to);
      return `${fieldLabel(diff.field)}${where}: ${from} → ${to}`;
    }
  }
}

const COMPARISON_ROWS: ReadonlySet<string> = new Set(ROWS.map((r) => r.id));

/** The parts of the promotion in the operator's verticals (`multi` counts on every vertical). */
function partsInScope(promotion: ParsedPromotion, verticals: readonly Vertical[]) {
  return promotion.components.filter(
    (c) => c.vertical === 'multi' || verticals.includes(c.vertical),
  );
}

function summaryOf(promotion: ParsedPromotion, verticals: readonly Vertical[]): string | undefined {
  const pills = partsInScope(promotion, verticals).map((c) =>
    pillText({ row: rowOf(c.logic), vertical: c.vertical }),
  );
  return pills.length === 0 ? undefined : [...new Set(pills)].join(', ');
}

/**
 * The generator of the first part of the promotion that sits on a comparison line: a `multi` part
 * opens on the operator's first vertical, as /compare counts it on every vertical.
 */
function counterHrefOf(
  promotion: ParsedPromotion,
  verticals: readonly Vertical[],
): string | undefined {
  const first = verticals[0];
  for (const c of partsInScope(promotion, verticals)) {
    const row = rowOf(c.logic);
    if (!COMPARISON_ROWS.has(row)) continue;
    const vertical = c.vertical === 'multi' ? first : c.vertical;
    if (vertical === undefined) continue;
    const form: Form = c.logic.reward_form?.value ?? 'not_stated';
    return lineHref({ vertical, row: row as RuleRowId, form }, 'draft');
  }
  return undefined;
}

/** The part a field change is about, as a key: changes on two parts name the part. */
const partKey = (diff: DiffItem): string | undefined =>
  diff.kind === 'changed' && diff.component !== undefined
    ? `${diff.component.vertical}:${String(diff.component.index)}`
    : undefined;

/**
 * The activity items (newest first) as one group per promotion, at most `limit`: New when the
 * promotion appeared in the window, Ended when its newest change says it expired, otherwise
 * Changed. The same change recorded by two scans is shown once.
 */
export function groupActivity(
  items: readonly ActivityItem[],
  options: {
    readonly verticals: readonly Vertical[];
    readonly now: Date;
    readonly limit?: number;
    /** Why each list-only record has no detail (`promotionScope`); unknown reads "not read". */
    readonly listOnly?: Readonly<Record<string, ListOnlyReason>>;
  },
): ActivityGroup[] {
  const byPromotion = new Map<string, ActivityItem[]>();
  for (const it of items) {
    const list = byPromotion.get(it.promotionId);
    if (list === undefined) byPromotion.set(it.promotionId, [it]);
    else list.push(it);
  }
  const groups: ActivityGroup[] = [];
  for (const [key, list] of byPromotion) {
    if (groups.length >= (options.limit ?? ACTIVITY_LIMIT)) break;
    const newest = list[0];
    if (newest === undefined) continue;
    const ended = newest.diff.kind === 'expired';
    const isNew = !ended && list.some((i) => i.diff.kind === 'new');
    const kind: ActivityKind = ended ? 'ended' : isNew ? 'new' : 'changed';
    const fieldItems = list.filter((i) => i.diff.kind !== 'new' && i.diff.kind !== 'expired');
    const parts = new Set(fieldItems.map((i) => partKey(i.diff)).filter((k) => k !== undefined));
    const seen = new Set<string>();
    const changes: ActivityChange[] = [];
    for (const i of fieldItems) {
      const text = changeText(i.diff, parts.size > 1);
      // A provisional change is kept even when its text repeats: it carries its own answer.
      if (i.provisional === undefined && seen.has(text)) continue;
      seen.add(text);
      changes.push({
        id: i.id,
        text,
        provisional: i.provisional !== undefined,
        ...(i.decision === undefined ? {} : { decision: i.decision }),
      });
    }
    const current = list.find((i) => i.current !== undefined)?.current;
    const summary =
      kind === 'new' && current !== undefined ? summaryOf(current, options.verticals) : undefined;
    const counterHref =
      kind !== 'ended' && current !== undefined
        ? counterHrefOf(current, options.verticals)
        : undefined;
    groups.push({
      key,
      kind,
      domain: newest.domain,
      name: newest.name,
      when: relativeTime(newest.recordedAt, options.now),
      ...(summary === undefined ? {} : { summary }),
      ...(kind === 'new' && current === undefined
        ? { noDetail: LIST_ONLY_TEXT[options.listOnly?.[key] ?? 'not_read'] }
        : {}),
      changes,
      openHref: `/competitors/${encodeURIComponent(newest.domain)}`,
      ...(counterHref === undefined ? {} : { counterHref }),
    });
  }
  return groups;
}
