import type { Component, ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { ExternalLinkIcon } from 'lucide-react';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { webUrl } from '@/data/promotion-source.ts';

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
 * The fields each component states, then the verbatim source text, the source page (`sourceUrl`,
 * when known) and the terms link.
 */
export function PromotionDetail({
  promotion,
  sourceUrl,
}: {
  readonly promotion: ParsedPromotion;
  readonly sourceUrl?: string | undefined;
}) {
  return (
    <div className="grid gap-8">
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
            <dl className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              {statedFields(component, promotion.currency).map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-tertiary">{label}</dt>
                  <dd className="text-primary">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>
      <section className="grid gap-3">
        <h3 className={sectionLabel}>Source text</h3>
        <p className="whitespace-pre-wrap rounded-sm bg-canvas p-4 text-sm leading-relaxed text-secondary">
          {promotion.raw_text}
        </p>
        {sourceUrl === undefined && promotion.terms_url === undefined ? null : (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {sourceUrl === undefined ? null : <SourceLink url={sourceUrl} />}
            {promotion.terms_url === undefined ? null : (
              <a href={promotion.terms_url} rel="noreferrer" target="_blank" className={linkClass}>
                Terms
                <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
