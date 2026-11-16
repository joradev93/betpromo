/**
 * From one scan's diff items to the alert's change set (phase S05; spec stage 16). Only the
 * significant items stay (significance.ts). Nothing is returned on a competitor's first scan
 * (owner decision D2) or when no significant change is left: then no email is produced at all.
 */
import type { PromotionRecord, RowId, RowRule, Vertical } from '@betpromo/domain';
import { ROWS, rowOf } from '@betpromo/domain';
import type { CompetitorState, DiffItem, Scan, ScanResult } from '@betpromo/identity';
import { valueText } from './format.ts';
import type { SignificancePolicy } from './significance.ts';
import { DEFAULT_POLICY, isSignificant } from './significance.ts';

/** A component shown as a pill: its vertical and its comparison row (D4). */
export interface Pill {
  readonly vertical: Vertical;
  readonly row: RowId;
}

export type ChangeLine =
  | {
      readonly kind: 'field';
      readonly field: string;
      readonly component?: Pill & { readonly index: number };
      /** Omitted when that side does not state the value (D8). */
      readonly from?: unknown;
      readonly to?: unknown;
    }
  | {
      readonly kind: 'component_added';
      readonly component: Pill & { readonly index: number };
    }
  | {
      readonly kind: 'component_removed';
      /** `index` is the part's position in the earlier promotion. */
      readonly component: Pill & { readonly index: number };
    };

export type EntryStatus = 'new' | 'changed' | 'expired';

/** One key term of a promotion, exactly as its page states it. */
export interface Term {
  readonly field: string;
  readonly value: unknown;
}

export interface ChangeEntry {
  readonly promotion_id: string;
  readonly name: string;
  readonly status: EntryStatus;
  readonly pills: readonly Pill[];
  /** Seen only on a list page: its own page has not been read, so nothing is known about it. */
  readonly list_only: boolean;
  /** An ambiguous match, reported as "same, changed" (decision 40). */
  readonly provisional: boolean;
  /**
   * A provisional match's earlier name, when it differs: the reader must see both sides to
   * confirm or reject, and a rename alone is quiet (D1).
   */
  readonly matched_to?: string;
  /** The currency the record states now; formats the new side of a money value. */
  readonly currency?: string;
  /** The currency the earlier scan stated; formats the old side (never borrowed from now). */
  readonly currency_before?: string;
  /** How many components the promotion has; more than distinct pills means parts share a row. */
  readonly parts: number;
  /**
   * The promotion was known only from a list card, and its own page has now been read for the
   * first time: its parts are newly known, not newly added (final review I2).
   */
  readonly first_read?: true;
  /** 2–3 key terms of a new or first-read promotion, from its rows' columns (owner, 2026-11-16). */
  readonly terms?: readonly Term[];
  /** The changes of a `changed` entry; empty for `new` and `expired`. */
  readonly lines: readonly ChangeLine[];
}

export interface ChangeSet {
  readonly competitor: string;
  readonly scanned_at: string;
  /** False: the scan did not finish, so removals were not checked (D9). */
  readonly complete: boolean;
  readonly entries: readonly ChangeEntry[];
}

export interface AlertInput {
  readonly competitor: string;
  /** The stored state the scan was applied to. */
  readonly before: CompetitorState;
  readonly scan: Scan;
  readonly result: ScanResult;
  readonly policy?: SignificancePolicy;
}

const STATUS_ORDER: readonly EntryStatus[] = ['new', 'changed', 'expired'];

export function buildChangeSet(input: AlertInput): ChangeSet | undefined {
  // D2: the competitor's first scan (nothing stored yet) sends nothing.
  if (input.before.pages.length === 0) return undefined;
  const policy = input.policy ?? DEFAULT_POLICY;
  const items = input.result.diffs.filter((d) => isSignificant(d, policy));

  const provisional = new Set(input.result.provisional.map((p) => p.promotion_id));
  const entries = new Map<string, { status: EntryStatus; lines: ChangeLine[] }>();
  for (const item of items) {
    const status = statusOf(item);
    const entry = entries.get(item.promotion_id) ?? { status, lines: [] };
    const line = lineOf(item);
    if (line !== undefined) entry.lines.push(line);
    entries.set(item.promotion_id, entry);
  }
  // Decision 40: an ambiguous match is shown, never hidden — even when every diff is quiet.
  for (const id of provisional) {
    if (!entries.has(id)) entries.set(id, { status: 'changed', lines: [] });
  }
  if (entries.size === 0) return undefined;

  const built = [...entries].map(([id, { status, lines }]): ChangeEntry => {
    const record = findRecord(status === 'expired' ? input.before : input.result.state, id);
    const earlier = input.before.promotions.find((p) => p.id === id);
    const firstRead =
      status === 'changed' && earlier !== undefined && earlier.promotion === undefined;
    const currencyBefore = earlier?.promotion?.currency;
    return {
      promotion_id: id,
      name: record.name,
      status,
      pills: pillsOf(record),
      parts: (record.promotion?.components ?? []).length,
      list_only: record.promotion === undefined,
      provisional: provisional.has(id),
      ...matchedTo(record, provisional.has(id)),
      ...(record.promotion?.currency === undefined ? {} : { currency: record.promotion.currency }),
      ...(status === 'expired' || currencyBefore === undefined
        ? {}
        : { currency_before: currencyBefore }),
      ...(firstRead ? { first_read: true as const } : {}),
      ...termsOf(record, status === 'new' || firstRead),
      lines: firstRead ? lines.filter((l) => l.kind !== 'component_added') : lines,
    };
  });
  // A stable sort keeps the diff order inside each status.
  built.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));

  return {
    competitor: input.competitor,
    scanned_at: input.scan.scanned_at,
    complete: input.scan.complete,
    entries: built,
  };
}

function statusOf(item: DiffItem): EntryStatus {
  return item.kind === 'new' || item.kind === 'expired' ? item.kind : 'changed';
}

function lineOf(item: DiffItem): ChangeLine | undefined {
  switch (item.kind) {
    case 'new':
    case 'expired':
      return undefined;
    case 'component_added':
      return { kind: 'component_added', component: item.component };
    case 'component_removed':
      return { kind: 'component_removed', component: item.component };
    case 'changed':
      return {
        kind: 'field',
        field: item.field,
        ...(item.component === undefined ? {} : { component: item.component }),
        ...('from' in item ? { from: item.from } : {}),
        ...('to' in item ? { to: item.to } : {}),
      };
  }
}

function findRecord(state: CompetitorState, id: string): PromotionRecord {
  const record = state.promotions.find((p) => p.id === id);
  if (record === undefined) throw new Error(`promotion ${id} is not in the state`);
  return record;
}

/** Distinct (vertical, row) of the record's components, in component order. */
function pillsOf(record: PromotionRecord): Pill[] {
  const pills: Pill[] = [];
  for (const c of record.promotion?.components ?? []) {
    const pill = { vertical: c.vertical, row: rowOf(c.logic) };
    if (!pills.some((p) => p.vertical === pill.vertical && p.row === pill.row)) pills.push(pill);
  }
  return pills;
}

function matchedTo(record: PromotionRecord, provisional: boolean): { matched_to?: string } {
  const earlier = record.provisional?.previous.name;
  return provisional && earlier !== undefined && earlier !== record.name
    ? { matched_to: earlier }
    : {};
}

const MAX_TERMS = 3;
/** A longer term is skipped, never cut: long free text does not fit on the name line. */
const MAX_TERM_LENGTH = 40;

/**
 * Round the parts in component order: each part's first stated column of its row, then each
 * part's second, and so on — at most MAX_TERMS, one per field. Only values the page states.
 */
function termsOf(record: PromotionRecord, wanted: boolean): { terms?: readonly Term[] } {
  const promotion = record.promotion;
  if (!wanted || promotion === undefined) return {};
  const queues = promotion.components.map((c) => {
    const rule = (ROWS as readonly RowRule[]).find((r) => r.id === rowOf(c.logic));
    const stated = c as Readonly<Record<string, unknown>>;
    return (rule?.columns ?? [])
      .filter((f) => stated[f] !== undefined)
      .map((f) => ({ field: f as string, value: stated[f] }))
      .filter((t) => valueText(t.field, t.value, promotion.currency).length <= MAX_TERM_LENGTH);
  });
  const terms: Term[] = [];
  for (let depth = 0; terms.length < MAX_TERMS && queues.some((q) => q.length > depth); depth++) {
    for (const queue of queues) {
      const term = queue[depth];
      if (term === undefined || terms.length >= MAX_TERMS) continue;
      if (!terms.some((t) => t.field === term.field)) terms.push(term);
    }
  }
  return terms.length === 0 ? {} : { terms };
}

/** The promotion still has a part in this row: the removed one was one of several (review I3). */
export function stillHasRow(entry: ChangeEntry, p: Pill): boolean {
  return entry.pills.some((q) => q.vertical === p.vertical && q.row === p.row);
}
