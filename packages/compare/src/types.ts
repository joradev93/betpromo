import type { LogicValue, ParsedPromotion, RuleRowId, Vertical } from '@betpromo/domain';

/** The reward form of a component, or `not_stated` when its text does not say. */
export type Form = LogicValue<'reward_form'> | 'not_stated';

/** Whether a competitor has a product in a vertical, as far as the scans know. */
export type Presence = 'present' | 'absent' | 'unknown' | 'not_scanned';

/** Promotions read per vertical in one scan; stored in `scan_runs.report.verticals`. */
export interface VerticalCounts {
  readonly by_vertical: Readonly<Partial<Record<Vertical, number>>>;
  readonly unknown: number;
}

/**
 * `not_placed` is the operator's cell in a vertical where it has promotions but none could be
 * placed in a line: nothing is known about what it covers there.
 */
export type Cell = 'covered' | 'not_covered' | 'not_placed' | Exclude<Presence, 'present'>;

/**
 * The operator in one vertical: some component placed in a line, only unplaced components, or no
 * component at all.
 */
export type YouState = 'placed' | 'unplaced_only' | 'none';

export interface CompetitorParty {
  readonly id: string;
  readonly label: string;
  readonly promotions: readonly ParsedPromotion[];
  /**
   * The id of each promotion, in the order of `promotions` (a `PromotionRecord` id). Optional:
   * without it the lines name no promotion of this party (`Line.promotionIds`).
   */
  readonly promotionIds?: readonly string[];
  readonly presence: Readonly<Partial<Record<Vertical, Presence>>>;
}

export interface CompareInput {
  /** The operator's active verticals, without `multi`. */
  readonly verticals: readonly Vertical[];
  readonly own: readonly ParsedPromotion[];
  /** The id of each own promotion, in the order of `own`. Optional, as `promotionIds`. */
  readonly ownIds?: readonly string[];
  readonly competitors: readonly CompetitorParty[];
}

export interface Line {
  /** `${row}:${form}` */
  readonly key: string;
  readonly row: RuleRowId;
  readonly form: Form;
  readonly label: string;
  /** Keyed by `'you'` and each competitor id. */
  readonly cells: Readonly<Record<string, Cell>>;
  /**
   * The promotions behind each `covered` cell, keyed like `cells`: the ids of the party's
   * promotions with a component on this line, in input order, each once. A party has an entry only
   * when its cell is `covered` and the input gave its ids (`ownIds`, `promotionIds`).
   */
  readonly promotionIds: Readonly<Record<string, readonly string[]>>;
}

export interface CoverageTable {
  readonly vertical: Vertical;
  readonly lines: readonly Line[];
  readonly gaps: readonly string[];
  readonly excluded: readonly {
    readonly id: string;
    readonly label: string;
    readonly presence: Exclude<Presence, 'present'>;
  }[];
  readonly unplaced: Readonly<Record<string, number>>;
  /**
   * Party → the ids of its promotions with a component that has no line, each once; only parties
   * whose ids the input gave. Lets a screen name them (second user test, 2026-12-02).
   */
  readonly unplacedIds: Readonly<Record<string, readonly string[]>>;
  readonly youState: YouState;
}

export interface CompareResult {
  readonly status: 'compared' | 'nothing_to_compare';
  readonly tables: readonly CoverageTable[];
  /** Own promotions with at least one component in an active vertical that has no line. */
  readonly ownUnplaced: number;
}
