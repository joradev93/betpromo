import type { Component, ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { ExternalLinkIcon } from 'lucide-react';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { webUrl } from '@/data/promotion-source.ts';
import { SourceText } from './source-text.tsx';

export const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';
const linkClass =
  'inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent-text hover:underline';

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

/**
 * Terms of the whole offer, in this order: dates, who can take it, where. Only what the
 * promotion states (CLAUDE.md rule 2); the terms link shows apart, under the source text.
 */
const OFFER_FIELDS = [
  'starts_on',
  'ends_on',
  'new_customers_only',
  'min_deposit',
  'country_restrictions',
] as const;

function offerFields(promotion: ParsedPromotion): readonly (readonly [string, string])[] {
  return OFFER_FIELDS.flatMap((field) => {
    const value = promotion[field];
    return value === undefined
      ? []
      : [[fieldLabel(field), valueText(field, value, promotion.currency)] as const];
  });
}

function FieldList({ fields }: { readonly fields: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {fields.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-tertiary">{label}</dt>
          <dd className="text-primary">{value}</dd>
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
 * The terms of the whole offer it states, the fields each component states, then the verbatim
 * source text (folded when long) and the terms link. The source page link ("Open on <site>") sits
 * in the drawer header.
 */
export function PromotionDetail({ promotion }: { readonly promotion: ParsedPromotion }) {
  const offer = offerFields(promotion);
  return (
    <div className="grid gap-8">
      {offer.length === 0 ? null : (
        <section className="grid gap-3">
          <h3 className={sectionLabel}>Whole offer</h3>
          <div className="rounded-sm border border-subtle p-4">
            <FieldList fields={offer} />
          </div>
        </section>
      )}
      <section className="grid gap-3">
        <h3 className={sectionLabel}>
          {promotion.components.length === 1
            ? 'Component'
            : `Components (${String(promotion.components.length)})`}
        </h3>
        {promotion.components.map((component, i) => (
          <div
            key={`${component.vertical}-${String(i)}`}
            className="grid gap-3 rounded-sm border border-subtle p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-primary">
                {`${String(i + 1)}. ${ROW_NAMES[rowOf(component.logic)]}`}
              </p>
              <VerticalBadge vertical={component.vertical} />
            </div>
            <FieldList fields={statedFields(component, promotion.currency)} />
          </div>
        ))}
      </section>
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
