import { verticalLabel } from '@betpromo/alert/format';
import type { Cell, CoverageTable as Table } from '@betpromo/compare';
import { summaryLine } from '@betpromo/compare';
import type { Vertical } from '@betpromo/domain';
import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { AbsentVertical } from '@/components/honesty/absent-vertical.tsx';

export interface Party {
  readonly id: string;
  readonly label: string;
}

function CellView({
  cell,
  vertical,
}: {
  readonly cell: Cell | undefined;
  readonly vertical: Vertical;
}) {
  switch (cell) {
    // A green check and a red cross (owner request, 2026-12-01; they replace the filled and
    // empty circles). The label carries the meaning; colour only repeats it.
    case 'covered':
      return (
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

/** One vertical's coverage grid: lines down, You and each competitor across. */
export function CoverageTable({
  table,
  competitors,
  youAdded = true,
  notice,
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
}) {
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
            {columns.map((c) => (
              <th key={c.id} scope="col" className="px-3 py-2 font-medium">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.lines.map((line) => (
            <tr key={line.key} className="border-t border-subtle">
              <th scope="row" className="py-2 pr-4 font-normal">
                {line.label}
                {gaps.has(line.key) ? (
                  <span className="ml-2 rounded-sm border border-subtle px-1.5 py-0.5 text-xs text-warning">
                    gap
                  </span>
                ) : null}
              </th>
              {columns.map((c) => (
                <td key={c.id} data-party={c.id} className="px-3 py-2">
                  {c.id === 'you' && !youAdded ? (
                    <span className="text-xs text-tertiary">not added yet</span>
                  ) : (
                    <CellView cell={line.cells[c.id]} vertical={table.vertical} />
                  )}
                </td>
              ))}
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
    </section>
  );
}
