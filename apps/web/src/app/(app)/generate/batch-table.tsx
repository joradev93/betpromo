import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES } from '@betpromo/domain';
import type { Origin } from '@betpromo/generation';
import { ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import { GapBadge } from '@/components/ui/gap-badge.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { ComplianceCell } from './compliance-cell.tsx';
import { COLUMNS, NO_VALUES, ORIGIN_TEXT, coveredText } from './copy.ts';
import { keyValues } from './values.ts';

const th =
  'h-10 bg-surface px-4 text-left align-middle text-xs font-medium uppercase tracking-wider text-tertiary';
const td = 'px-4 py-3 align-middle';

export interface BatchRow {
  readonly id: string;
  readonly origin: Origin;
  readonly promotion: ParsedPromotion;
  /** Undefined when there is no current result: shown as not checked yet. */
  readonly report: ComplianceReport | undefined;
}

/** "Deposit offer · bonus": the comparison line as /compare names it. */
export const lineText = (origin: Origin): string =>
  `${ROW_NAMES[origin.row]} · ${origin.form.replace(/_/g, ' ')}`;

/**
 * One batch as a table, like every other list in the product (decision 31): name, product,
 * comparison line, key values and compliance. A row opens the promotion's own page with its chat.
 */
export function BatchTable({
  rows,
  jurisdictions,
}: {
  readonly rows: readonly BatchRow[];
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
}) {
  return (
    <div className="overflow-hidden rounded-md bg-surface shadow-card">
      <table data-testid="batch-table" className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[24%]" />
          <col className="w-[11%]" />
          <col className="w-[20%]" />
          <col className="w-[24%]" />
          <col />
          <col className="w-10" />
        </colgroup>
        <thead>
          <tr className="border-b border-subtle">
            {COLUMNS.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
            <th scope="col" className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const values = keyValues(row.promotion);
            const covered = coveredText(row.origin.covered_by);
            return (
              <tr
                key={row.id}
                data-generated={row.id}
                className="border-b border-subtle transition-colors duration-150 ease-out last:border-b-0 hover:bg-elevated"
              >
                <td className={`${td} font-medium text-primary`}>
                  <Link href={`/generate/${row.id}`} className="hover:underline">
                    {row.promotion.name}
                  </Link>
                </td>
                <td className={td}>
                  <span className="flex flex-wrap gap-2">
                    {row.promotion.verticals.map((v) => (
                      <VerticalBadge key={v} vertical={v} />
                    ))}
                  </span>
                </td>
                <td className={`${td} text-secondary`}>
                  <span className="grid gap-0.5">
                    <span>
                      {lineText(row.origin)}
                      {row.origin.kind === 'gap' ? (
                        <GapBadge className="ml-2">{ORIGIN_TEXT.gap}</GapBadge>
                      ) : (
                        <span className="ml-2 rounded-sm border border-subtle px-1.5 py-0.5 text-xs text-tertiary">
                          {ORIGIN_TEXT[row.origin.kind]}
                        </span>
                      )}
                    </span>
                    {covered === '' ? null : (
                      <span className="text-xs text-tertiary">{covered}</span>
                    )}
                  </span>
                </td>
                <td className={`${td} text-secondary`} data-testid="key-values">
                  {values.length === 0 ? (
                    <span className="text-tertiary">{NO_VALUES}</span>
                  ) : (
                    values.join(' · ')
                  )}
                </td>
                <td className={td}>
                  <ComplianceCell report={row.report} jurisdictions={jurisdictions} />
                </td>
                <td className={`${td} pl-0 text-right`}>
                  <ChevronRightIcon aria-hidden="true" className="ml-auto size-4 text-tertiary" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
