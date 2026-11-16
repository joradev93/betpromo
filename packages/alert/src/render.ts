/**
 * The alert email (spec stage 16; design brief §8 screen 19): new / changed / expired, pills in
 * the vertical's colour, a suggested-response block. Email-safe HTML: tables, inline styles, no
 * images, no web fonts, dark like the app (owner decisions D4–D9). Every colour is a design token
 * (tokens.ts); every piece of competitor text is escaped.
 */
import type { ChangeEntry, ChangeLine, ChangeSet, EntryStatus, Pill } from './changes.ts';
import { stillHasRow } from './changes.ts';
import type { Recommendation } from './recommendations.ts';
import { fieldLabel, pillText, scanTimeText, sideText, valueText } from './format.ts';
import type { Palette } from './tokens.ts';
import { verticalColour, withAlpha } from './tokens.ts';

export interface RenderOptions {
  readonly palette: Palette;
  /** Base of the confirm / reject links (D7). Default: the local app. */
  readonly appUrl?: string;
}

export interface RenderedAlert {
  readonly subject: string;
  readonly html: string;
}

const FONT = "Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const DEFAULT_APP_URL = 'http://localhost:3000';

const SECTION_TITLE: Readonly<Record<EntryStatus, string>> = {
  new: 'New',
  changed: 'Changed',
  expired: 'Expired',
};

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const style = (rules: Readonly<Record<string, string>>): string =>
  Object.entries(rules)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');

export function renderAlert(
  set: ChangeSet,
  recommendations: readonly Recommendation[],
  options: RenderOptions,
): RenderedAlert {
  const token = (name: string): string => {
    const value = options.palette[name];
    if (value === undefined) throw new Error(`design token --${name} is missing`);
    return value;
  };
  const appUrl = (options.appUrl ?? DEFAULT_APP_URL).replace(/\/+$/, '');
  const subject = `Competitor update detected — ${set.competitor}`;

  const text = (size: number, colour: string, extra: Record<string, string> = {}): string =>
    style({
      margin: '0',
      'font-size': `${String(size)}px`,
      'line-height': `${String(Math.round(size * 1.5))}px`,
      color: token(colour),
      ...extra,
    });

  const pill = (p: Pill): string => {
    const colour = verticalColour(options.palette, p.vertical);
    const look =
      colour === undefined
        ? {
            color: token('text-secondary'),
            'background-color': token('bg-elevated'),
            border: `1px solid ${token('border-subtle')}`,
          }
        : { color: colour, 'background-color': withAlpha(colour, 0.12) };
    const css = style({
      display: 'inline-block',
      margin: '0 4px 4px 0',
      padding: '2px 6px',
      'border-radius': '4px',
      'font-size': '12px',
      'line-height': '16px',
      'font-weight': '500',
      ...look,
    });
    return `<span data-pill style="${css}">${escapeHtml(pillText(p))}</span>`;
  };

  const side = (
    line: Extract<ChangeLine, { kind: 'field' }>,
    which: 'from' | 'to',
    currency?: string,
  ) => {
    const s = sideText(line, which, currency);
    const caption =
      s.caption === undefined
        ? ''
        : ` <span style="${text(10, 'text-tertiary', { display: 'inline' })}">(${escapeHtml(s.caption)})</span>`;
    const colour = s.caption === undefined ? 'text-primary' : 'text-disabled';
    return `<span style="${style({ color: token(colour) })}">${escapeHtml(s.text)}</span>${caption}`;
  };

  const lineHtml = (entry: ChangeEntry, line: ChangeLine): string => {
    // Parts share a row when there are more components than distinct pills (review I3).
    const shared = entry.parts > entry.pills.length;
    const part = (index: number | undefined): string =>
      shared && index !== undefined
        ? `<span style="${style({ color: token('text-tertiary') })}">part ${String(index + 1)}</span> `
        : '';
    if (line.kind !== 'field') {
      const label =
        line.kind === 'component_added'
          ? 'Added'
          : stillHasRow(entry, line.component)
            ? 'Removed one part'
            : 'Removed';
      const where =
        line.kind === 'component_added'
          ? part(line.component.index)
          : shared || stillHasRow(entry, line.component)
            ? `<span style="${style({ color: token('text-tertiary') })}">was part ${String(line.component.index + 1)}</span>`
            : '';
      return `<p style="${text(14, 'text-secondary', { 'margin-top': '6px' })}">${label}: ${pill(line.component)}${where}</p>`;
    }
    const which =
      (entry.pills.length > 1 || shared) && line.component !== undefined
        ? `${pill(line.component)}${part(line.component.index)}`
        : '';
    return (
      `<p style="${text(14, 'text-secondary', { 'margin-top': '6px' })}">${which}` +
      `${escapeHtml(fieldLabel(line.field))}: ${side(line, 'from', entry.currency_before)} → ${side(line, 'to', entry.currency)}</p>`
    );
  };

  const link = (href: string, label: string): string =>
    `<a href="${escapeHtml(href)}" style="${style({ color: token('accent-primary'), 'text-decoration': 'underline' })}">${label}</a>`;

  const provisionalHtml = (entry: ChangeEntry): string => {
    const id = encodeURIComponent(entry.promotion_id);
    const box = style({
      margin: '8px 0 0 0',
      padding: '8px 10px',
      'border-radius': '4px',
      border: `1px solid ${token('border-default')}`,
      'background-color': token('bg-elevated'),
      'font-size': '13px',
      'line-height': '20px',
      color: token('text-secondary'),
    });
    return (
      `<p style="${box}"><span style="${style({ color: token('text-primary'), 'font-weight': '500' })}">Provisional match</span> — ` +
      `we think this is the same promotion, renamed or restructured. ` +
      (entry.matched_to === undefined ? '' : `Matched to: ${escapeHtml(entry.matched_to)}. `) +
      `${link(`${appUrl}/promotions/${id}?match=confirm`, 'Confirm')} · ${link(`${appUrl}/promotions/${id}?match=reject`, 'Reject')}</p>`
    );
  };

  const termsHtml = (entry: ChangeEntry): string => {
    if (entry.terms === undefined) return '';
    const list = entry.terms
      .map(
        (t) =>
          `${fieldLabel(t.field).toLowerCase()} ${valueText(t.field, t.value, entry.currency)}`,
      )
      .join(', ');
    return ` <span style="${style({ color: token('text-secondary'), 'font-weight': '400' })}">— ${escapeHtml(list)}</span>`;
  };

  /** One recommendation, right under the change it answers (owner, 2026-11-16). */
  const recommendationHtml = (r: Recommendation): string => {
    const box = style({
      margin: '6px 0 0 0',
      padding: '6px 10px',
      'border-left': `2px solid ${token('border-strong')}`,
      'background-color': token('bg-elevated'),
      'font-size': '13px',
      'line-height': '20px',
      color: token('text-secondary'),
    });
    return (
      `<p data-rec style="${box}">` +
      `<span style="${style({ color: token('text-primary'), 'font-weight': '500' })}">Recommendation:</span> ` +
      `<span data-rec-text>${escapeHtml(r.text)}</span> ` +
      `<span style="${style({ color: token('text-tertiary'), 'font-size': '12px' })}">Not checked for compliance.</span></p>`
    );
  };

  const recommendationsOf = (entry: ChangeEntry, line?: number): string =>
    recommendations
      .filter((r) => r.promotion_id === entry.promotion_id && r.line === line)
      .map(recommendationHtml)
      .join('');

  const entryHtml = (entry: ChangeEntry): string => {
    const box = style({
      padding: '12px 0',
      'border-top': `1px solid ${token('border-subtle')}`,
    });
    const pills =
      entry.pills.length === 0
        ? ''
        : `<p style="${text(12, 'text-secondary', { 'margin-top': '6px' })}">${entry.pills.map(pill).join('')}</p>`;
    const firstRead =
      entry.first_read === true
        ? `<p style="${text(12, 'text-tertiary', { 'margin-top': '4px' })}">Its own page was read for the first time — these are its terms as now stated.</p>`
        : '';
    const listOnly = entry.list_only
      ? `<p style="${text(12, 'text-tertiary', { 'margin-top': '4px' })}">Seen on the list page only — details not read yet.</p>`
      : '';
    return (
      `<div style="${box}"><p style="${text(15, 'text-primary', { 'font-weight': '500' })}">${escapeHtml(entry.name)}${termsHtml(entry)}</p>` +
      pills +
      listOnly +
      firstRead +
      (entry.provisional ? provisionalHtml(entry) : '') +
      recommendationsOf(entry) +
      entry.lines.map((l, i) => lineHtml(entry, l) + recommendationsOf(entry, i)).join('') +
      `</div>`
    );
  };

  const sectionHtml = (status: EntryStatus): string => {
    const entries = set.entries.filter((e) => e.status === status);
    if (entries.length === 0) return '';
    return (
      `<tr><td style="${style({ padding: '0 24px 16px 24px' })}">` +
      `<h2 style="${text(13, 'text-tertiary', { 'font-weight': '600', 'text-transform': 'uppercase', 'letter-spacing': '0.04em', 'margin-bottom': '4px' })}">${SECTION_TITLE[status]}</h2>` +
      entries.map(entryHtml).join('') +
      `</td></tr>`
    );
  };

  const incomplete = set.complete
    ? ''
    : `<p style="${text(13, 'warning', { 'margin-top': '8px' })}">Scan incomplete — removals not checked.</p>`;

  const html =
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(subject)}</title></head>\n` +
    `<body style="${style({ margin: '0', padding: '0', 'background-color': token('bg-base'), color: token('text-primary'), 'font-family': FONT })}">\n` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${style({ 'background-color': token('bg-base') })}"><tr><td align="center" style="${style({ padding: '24px 16px' })}">\n` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="${style({ width: '600px', 'max-width': '100%', 'background-color': token('bg-surface'), border: `1px solid ${token('border-subtle')}`, 'border-radius': '6px', 'font-family': FONT })}">\n` +
    `<tr><td style="${style({ padding: '24px 24px 16px 24px' })}">` +
    `<p style="${text(12, 'text-tertiary')}">BetPromoAI</p>` +
    `<h1 style="${text(18, 'text-primary', { 'font-weight': '600', 'margin-top': '4px' })}">${escapeHtml(subject)}</h1>` +
    `<p style="${text(13, 'text-secondary', { 'margin-top': '2px' })}">${escapeHtml(scanTimeText(set.scanned_at))}</p>` +
    incomplete +
    `</td></tr>\n` +
    (['new', 'changed', 'expired'] as const).map(sectionHtml).join('\n') +
    '\n' +
    `<tr><td style="${style({ padding: '12px 24px 24px 24px', 'border-top': `1px solid ${token('border-subtle')}` })}">` +
    `<p style="${text(12, 'text-tertiary')}">Only changes that pass your alert settings are listed. Values are as stated on the competitor's page.</p>` +
    `</td></tr>\n</table>\n</td></tr></table>\n</body></html>\n`;

  return { subject, html };
}
