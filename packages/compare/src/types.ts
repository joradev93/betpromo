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
  readonly presence: Readonly<Partial<Record<Vertical, Presence>>>;
}

export interface CompareInput {
  /** The operator's active verticals, without `multi`. */
  readonly verticals: readonly Vertical[];
  readonly own: readonly ParsedPromotion[];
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
  readonly youState: YouState;
}

export interface CompareResult {
  readonly status: 'compared' | 'nothing_to_compare';
  readonly tables: readonly CoverageTable[];
  /** Own promotions with at least one component in an active vertical that has no line. */
  readonly ownUnplaced: number;
}
