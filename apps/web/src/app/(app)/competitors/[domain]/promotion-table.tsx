import type { Component, ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';

const th =
  'h-10 bg-surface px-4 text-left text-xs font-medium uppercase tracking-wider text-tertiary';
const td = 'px-4 py-3 align-middle';

/** Label and value for each field the component states, logic answers first. Nothing else. */
function statedFields(
  component: Component,
  currency: string | undefined,
): readonly (readonly [string, string])[] {
  const out: (readonly [string, string])[] = [];
  for (const [question, answer] of Object.entries(component.logic)) {
    out.push([fieldLabel(`logic.${question}`), valueText(`logic.${question}`, answer.value)]);
  }
  for (const [field, value] of Object.entries(component)) {
    if (field === 'vertical' || field === 'logic' || value === undefined) continue;
    out.push([fieldLabel(field), valueText(field, value, currency)]);
  }
  return out;
}

function Detail({ promotion }: { readonly promotion: ParsedPromotion }) {
  return (
    <div className="grid grid-cols-2 gap-6 px-4 py-4">
      <div className="grid content-start gap-4">
        {promotion.components.map((component, i) => (
          <div key={`${component.vertical}-${String(i)}`} className="grid gap-1 text-sm">
            <p className="text-xs font-medium uppercase tracking-wider text-tertiary">
              {`Component ${String(i + 1)}`}
            </p>
            {statedFields(component, promotion.currency).map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <span className="text-secondary">{`${label}:`}</span>
                <span className="text-primary">{value}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="grid content-start gap-2">
        <p className="text-xs font-medium uppercase tracking-wider text-tertiary">Source text</p>
        <p className="whitespace-pre-wrap text-sm text-secondary">{promotion.raw_text}</p>
        {promotion.terms_url === undefined ? null : (
          <a
            href={promotion.terms_url}
            rel="noreferrer"
            target="_blank"
            className="text-sm text-accent"
          >
            Terms
          </a>
        )}
      </div>
    </div>
  );
}

function RecordRow({ record }: { readonly record: PromotionRecord }) {
  const { promotion } = record;
  const pending = record.status === 'pending_removal';
  const summary = (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,2fr)_minmax(0,1.5fr)] items-center">
      <span className={`${td} font-medium text-primary`}>{record.name}</span>
      <span className={`${td} flex flex-wrap gap-2`}>
        {promotion === undefined
          ? null
          : promotion.verticals.map((v) => <VerticalBadge key={v} vertical={v} />)}
      </span>
      <span className={`${td} text-secondary`}>
        {promotion === undefined
          ? 'Own page not read yet'
          : promotion.components.map((c) => ROW_NAMES[rowOf(c.logic)]).join(', ')}
      </span>
      <span className={`${td} text-secondary`}>
        {pending ? 'Not seen in the last scan' : 'Active'}
      </span>
    </div>
  );
  if (promotion === undefined)
    return (
      <li data-record={record.id} className="border-b border-subtle last:border-b-0">
        {summary}
      </li>
    );
  return (
    <li data-record={record.id} className="border-b border-subtle last:border-b-0">
      <details>
        <summary className="cursor-pointer hover:bg-elevated">{summary}</summary>
        <Detail promotion={promotion} />
      </details>
    </li>
  );
}

/**
 * One competitor's promotions, one row per stored record. A read promotion expands to the fields
 * its source states and the verbatim text; a list-only one says its own page is not read yet.
 */
export function PromotionTable({ records }: { readonly records: readonly PromotionRecord[] }) {
  if (records.length === 0)
    return (
      <div className="rounded-md border border-subtle bg-surface p-5 text-center text-sm text-tertiary">
        No promotions read yet.
      </div>
    );
  return (
    <div className="overflow-hidden rounded-md border border-subtle bg-surface">
      <div
        className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,2fr)_minmax(0,1.5fr)] border-b border-subtle"
        role="presentation"
      >
        {['Promotion', 'Verticals', 'Row', 'Status'].map((h) => (
          <span key={h} className={th}>
            {h}
          </span>
        ))}
      </div>
      <ul>
        {records.map((record) => (
          <RecordRow key={record.id} record={record} />
        ))}
      </ul>
    </div>
  );
}
