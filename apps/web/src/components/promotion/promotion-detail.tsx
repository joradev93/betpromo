import type { Component, ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import { fieldLabel, valueText } from '@/components/promotion/logic-words.ts';
import { ExternalLinkIcon } from 'lucide-react';
import { InfoTip } from '@/components/ui/info-tip.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { webUrl } from '@/data/promotion-source.ts';
import type { OrderedField } from './field-order.ts';
import { componentFieldsOf, levelFieldsOf, offerFieldsOf } from './field-order.ts';
import {
  BOX_CLASS,
  ROWS_CLASS,
  WHOLE_OFFER,
  componentsTitle,
  levelTitle,
} from './promotion-layout.tsx';
import { LOGIC_INFO } from './logic-info.ts';
import { MoneySummary } from './money-summary.tsx';
import type { Whose } from './money-text.ts';
import { SourceText } from './source-text.tsx';

export const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';
const linkClass =
  'inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent-text hover:underline';

/** A row of terms; no value is a key term the promotion does not state. */
interface Row {
  readonly field: string;
  readonly label: string;
  readonly value?: string;
}

/** Plain words where a key term is missing: the page does not say it (CLAUDE.md rule 2). */
export const NOT_STATED = 'not stated';

const rowOfField = (f: OrderedField, currency: string | undefined): Row =>
  'value' in f
    ? { field: f.field, label: fieldLabel(f.field), value: valueText(f.field, f.value, currency) }
    : { field: f.field, label: fieldLabel(f.field) };

/** The logic answers of a component, then its values in the shared order (`field-order.ts`). */
function componentRows(component: Component, currency: string | undefined): Row[] {
  const logic = Object.entries(component.logic).map(([question, answer]) => ({
    field: `logic.${question}`,
    label: fieldLabel(`logic.${question}`),
    value: valueText(`logic.${question}`, answer.value),
  }));
  return [...logic, ...componentFieldsOf(component).map((f) => rowOfField(f, currency))];
}

function FieldList({ rows }: { readonly rows: readonly Row[] }) {
  return (
    <dl className={ROWS_CLASS}>
      {rows.map((row) => (
        <div
          key={row.field}
          className="contents"
          {...(row.value === undefined ? { 'data-missing': 'true' } : {})}
        >
          <dt className="flex items-center gap-1 text-tertiary">
            {row.label}
            {LOGIC_INFO[row.field] === undefined ? null : (
              <InfoTip label={row.label} text={LOGIC_INFO[row.field]} />
            )}
          </dt>
          <dd className={row.value === undefined ? 'text-tertiary' : 'text-primary'}>
            {row.value ?? NOT_STATED}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The site a URL is on, as people name it: the host without a leading "www.". */
export function siteOf(url: string): string {
  const host = new URL(url).hostname;
  return host.startsWith('www.') ? host.slice('www.'.length) : host;
}

/**
 * "Open on <site>": the page a scan read the promotion from, in a new tab. Renders nothing for
 * anything but an absolute http(s) URL.
 */
export function SourceLink({ url }: { readonly url: string }) {
  const href = webUrl(url);
  if (href === undefined) return null;
  return (
    <a
      href={href}
      rel="noopener noreferrer"
      target="_blank"
      data-source-link=""
      className={linkClass}
    >
      {`Open on ${siteOf(href)}`}
      <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
    </a>
  );
}

/**
 * The terms of the whole offer, the fields of each component, each in the order every promotion view
 * shares (`field-order.ts`, owner request 2026-12-03), then the verbatim source text (folded when
 * long) and the terms link. A key term the promotion does not state says so. The source page link
 * ("Open on <site>") sits in the header.
 */
export function PromotionDetail({
  promotion,
  whose = 'yours',
}: {
  readonly promotion: ParsedPromotion;
  /** A competitor's promotion: its money line is their cost. */
  readonly whose?: Whose;
}) {
  const offer = offerFieldsOf(promotion).map((f) => rowOfField(f, promotion.currency));
  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h3 className={sectionLabel}>{WHOLE_OFFER}</h3>
        <div className="rounded-sm border border-subtle p-4">
          <FieldList rows={offer} />
        </div>
      </section>
      <section className="grid gap-3">
        <h3 className={sectionLabel}>{componentsTitle(promotion.components.length)}</h3>
        {promotion.components.map((component, i) => (
          <div key={`${component.vertical}-${String(i)}`} className={BOX_CLASS}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-primary">
                {`${String(i + 1)}. ${ROW_NAMES[rowOf(component.logic)]}`}
              </p>
              <VerticalBadge vertical={component.vertical} />
            </div>
            <FieldList rows={componentRows(component, promotion.currency)} />
            {(component.levels ?? []).map((level, l) => (
              <div key={level.condition} data-level={l} className="grid gap-1">
                <h4 className={sectionLabel}>{levelTitle(l, level.condition)}</h4>
                <FieldList
                  rows={levelFieldsOf(level as unknown as Readonly<Record<string, unknown>>).map(
                    (f) => rowOfField(f, promotion.currency),
                  )}
                />
              </div>
            ))}
          </div>
        ))}
      </section>
      <MoneySummary promotion={promotion} whose={whose} />
      <section className="grid gap-3">
        <h3 className={sectionLabel}>Source text</h3>
        <SourceText text={promotion.raw_text} />
        {promotion.terms_url === undefined ? null : (
          <a href={promotion.terms_url} rel="noreferrer" target="_blank" className={linkClass}>
            Terms
            <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
          </a>
        )}
      </section>
    </div>
  );
}
