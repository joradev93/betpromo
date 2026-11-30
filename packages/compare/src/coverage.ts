/**
 * Coverage and gaps (S10b). Pure: parsed promotions in, a table per vertical out.
 *
 * A line is one comparison row paired with one reward form. A party covers a line when one of its
 * components computes to that row and states that form. Rows come from `rowOf`; names are never
 * evidence. A line is a gap when a competitor with the product covers it and the operator does not.
 * Where the operator has promotions in a vertical but none could be placed in a line, its cells
 * are `not_placed` and no gap is claimed: an unknown is not an absence.
 */
import type { ParsedPromotion, RuleRowId, Vertical } from '@betpromo/domain';
import { ROWS, ROW_NAMES, VERTICALS, rowOf } from '@betpromo/domain';
import type {
  Cell,
  CompareInput,
  CompareResult,
  CoverageTable,
  Form,
  Line,
  Presence,
  YouState,
} from './types.ts';

const YOU = 'you';

const FORMS: readonly Form[] = [
  'cash',
  'bonus',
  'free_bet',
  'free_spins',
  'tickets',
  'prize',
  'points',
  'mixed',
  'not_stated',
];

const FORM_LABELS: Readonly<Record<Form, string>> = {
  cash: 'cash',
  bonus: 'bonus',
  free_bet: 'free bet',
  free_spins: 'free spins',
  tickets: 'tickets',
  prize: 'prize',
  points: 'points',
  mixed: 'mixed',
  not_stated: 'not stated',
};

const RULE_ROW_IDS: ReadonlySet<string> = new Set(ROWS.map((row) => row.id));

interface Coverage {
  readonly keys: Set<string>;
  unplaced: number;
}

function coverageOf(promotions: readonly ParsedPromotion[], vertical: Vertical): Coverage {
  const coverage: Coverage = { keys: new Set(), unplaced: 0 };
  for (const promotion of promotions) {
    for (const component of promotion.components) {
      if (component.vertical !== vertical && component.vertical !== 'multi') continue;
      const row = rowOf(component.logic);
      if (!RULE_ROW_IDS.has(row)) {
        coverage.unplaced += 1;
        continue;
      }
      const form: Form = component.logic.reward_form?.value ?? 'not_stated';
      coverage.keys.add(`${row}:${form}`);
    }
  }
  return coverage;
}

function splitKey(key: string): { row: RuleRowId; form: Form } {
  const at = key.indexOf(':');
  return { row: key.slice(0, at) as RuleRowId, form: key.slice(at + 1) as Form };
}

const ROW_ORDER: ReadonlyMap<string, number> = new Map(ROWS.map((row, i) => [row.id, i]));

function byRowThenForm(a: string, b: string): number {
  const x = splitKey(a);
  const y = splitKey(b);
  return (
    (ROW_ORDER.get(x.row) ?? 0) - (ROW_ORDER.get(y.row) ?? 0) ||
    FORMS.indexOf(x.form) - FORMS.indexOf(y.form)
  );
}

function tableFor(input: CompareInput, vertical: Vertical, hasOwn: boolean): CoverageTable {
  const own = coverageOf(input.own, vertical);
  const unplaced: Record<string, number> = {};
  if (own.unplaced > 0) unplaced[YOU] = own.unplaced;
  const youState: YouState =
    own.keys.size > 0 ? 'placed' : own.unplaced > 0 ? 'unplaced_only' : 'none';
  const youMiss: Cell = youState === 'unplaced_only' ? 'not_placed' : 'not_covered';

  // A competitor whose presence is not stated is "unknown": nothing is assumed about it.
  const parties = input.competitors.map((party) => ({
    party,
    presence: party.presence[vertical] ?? ('unknown' as Presence),
  }));
  const compared = parties.flatMap(({ party, presence }) => {
    if (presence !== 'present') return [];
    const coverage = coverageOf(party.promotions, vertical);
    if (coverage.unplaced > 0) unplaced[party.id] = coverage.unplaced;
    return [{ id: party.id, keys: coverage.keys }];
  });

  const keys = new Set<string>(own.keys);
  for (const { keys: theirs } of compared) for (const key of theirs) keys.add(key);

  const lines: Line[] = [...keys].sort(byRowThenForm).map((key) => {
    const { row, form } = splitKey(key);
    const cells: Record<string, Cell> = { [YOU]: own.keys.has(key) ? 'covered' : youMiss };
    for (const { party, presence } of parties) {
      const theirs = compared.find((c) => c.id === party.id);
      cells[party.id] =
        presence === 'present' ? (theirs?.keys.has(key) ? 'covered' : 'not_covered') : presence;
    }
    return { key, row, form, label: `${ROW_NAMES[row]} · ${FORM_LABELS[form]}`, cells };
  });

  const gaps = hasOwn
    ? lines
        .filter(
          (line) =>
            line.form !== 'not_stated' &&
            line.cells[YOU] === 'not_covered' &&
            compared.some((c) => line.cells[c.id] === 'covered'),
        )
        .map((line) => line.key)
    : [];

  const excluded = parties.flatMap(({ party, presence }) =>
    presence === 'present' ? [] : [{ id: party.id, label: party.label, presence }],
  );

  return { vertical, lines, gaps, excluded, unplaced, youState };
}

/** Own promotions with a component in an active vertical that computes to no line. */
function countUnplaced(promotions: readonly ParsedPromotion[], verticals: readonly Vertical[]) {
  return promotions.filter((promotion) =>
    promotion.components.some(
      (component) =>
        (component.vertical === 'multi' || verticals.includes(component.vertical)) &&
        !RULE_ROW_IDS.has(rowOf(component.logic)),
    ),
  ).length;
}

export function compare(input: CompareInput): CompareResult {
  const hasOwn = input.own.length > 0;
  const tables = VERTICALS.filter((v) => input.verticals.includes(v)).map((v) =>
    tableFor(input, v, hasOwn),
  );
  return {
    status: hasOwn ? 'compared' : 'nothing_to_compare',
    tables,
    ownUnplaced: countUnplaced(input.own, input.verticals),
  };
}

function exclusionReason(vertical: Vertical, presence: Exclude<Presence, 'present'>): string {
  const name = vertical.replace('_', ' ');
  if (presence === 'absent') return `no ${name} product`;
  if (presence === 'unknown') return `${name} not confirmed`;
  return `not scanned for ${name} yet`;
}

export function summaryLine(table: CoverageTable): string {
  const n = table.gaps.length;
  const head =
    table.youState === 'unplaced_only'
      ? 'Gaps not counted: your promotions here could not be placed in a line.'
      : n === 0
        ? 'No gaps.'
        : `${n} real ${n === 1 ? 'gap' : 'gaps'}.`;
  const rest = table.excluded.map(
    (e) => `${e.label} excluded, ${exclusionReason(table.vertical, e.presence)}.`,
  );
  return [head, ...rest].join(' ');
}
