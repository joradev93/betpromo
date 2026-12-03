/**
 * The draft as a printable document (owner request after user test 8, 2026-12-03: export was JSON
 * only). The browser's print window saves it as PDF, which keeps the Armenian text in the
 * system's own fonts; no PDF library could do that without bundling a font. The terms are in the
 * screen's words and order; a key term the draft does not set says so.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import type { OrderedField } from '@/components/promotion/field-order.ts';
import {
  componentFieldsOf,
  levelFieldsOf,
  offerFieldsOf,
} from '@/components/promotion/field-order.ts';
import { fieldLabel, valueText } from '@/components/promotion/logic-words.ts';
import { levelTitle } from '@/components/promotion/promotion-layout.tsx';
import { DRAFTED_TERMS, NOT_SET } from '../copy.ts';

const escape = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function rows(fields: readonly OrderedField[], currency: string | undefined): string {
  return fields
    .map((f) => {
      const value = 'value' in f ? valueText(f.field, f.value, currency) : NOT_SET;
      return `<tr><th>${escape(fieldLabel(f.field))}</th><td>${escape(value)}</td></tr>`;
    })
    .join('');
}

const table = (body: string): string => (body === '' ? '' : `<table>${body}</table>`);

const STYLE = `
  body { font: 12px/1.5 system-ui, sans-serif; color: var(--text-primary); margin: 32px; }
  h1 { font-size: 20px; margin: 0 0 16px; }
  h2 { font-size: 14px; margin: 24px 0 8px; text-transform: uppercase; letter-spacing: .04em; }
  h3 { font-size: 13px; margin: 12px 0 4px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; padding: 4px 8px 4px 0; border-bottom: 1px solid var(--border-default); vertical-align: top; }
  th { width: 40%; font-weight: 400; color: var(--text-tertiary); }
  .terms { white-space: pre-wrap; border: 1px solid var(--border-default); border-radius: 8px; padding: 12px; }
`;

/** The design tokens the document uses: copied from the page at print time, never written here. */
const TOKENS = ['--text-primary', '--text-tertiary', '--border-default'] as const;

/** The whole printable document; `root` sets the tokens' values (the page's, when printing). */
export function draftDocument(promotion: ParsedPromotion, root = ''): string {
  const currency = promotion.currency;
  const logic = (c: ParsedPromotion['components'][number]): OrderedField[] =>
    Object.entries(c.logic).map(([q, a]) => ({ field: `logic.${q}`, value: a.value }));
  const parts = promotion.components
    .map((c, i) => {
      const levels = (c.levels ?? [])
        .map(
          (level, l) =>
            `<h3>${escape(levelTitle(l, level.condition))}</h3>${table(
              rows(levelFieldsOf(level as unknown as Readonly<Record<string, unknown>>), currency),
            )}`,
        )
        .join('');
      return `<h2>${escape(`${String(i + 1)}. ${ROW_NAMES[rowOf(c.logic)]}`)}</h2>${table(
        rows([...logic(c), ...componentFieldsOf(c)], currency),
      )}${levels}`;
    })
    .join('');
  return [
    '<!doctype html>',
    `<html><head><meta charset="utf-8"><title>${escape(promotion.name)}</title>`,
    `<style>${root}${STYLE}</style></head><body>`,
    `<h1>${escape(promotion.name)}</h1>`,
    table(rows(offerFieldsOf(promotion), currency)),
    parts,
    `<h2>${escape(DRAFTED_TERMS)}</h2><div class="terms">${escape(promotion.raw_text)}</div>`,
    '</body></html>',
  ].join('');
}

/** Opens the browser's print window on the document, where "Save as PDF" makes the file. */
export function printDraft(promotion: ParsedPromotion): void {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  const page = getComputedStyle(document.documentElement);
  const root = `:root{${TOKENS.map((t) => `${t}:${page.getPropertyValue(t).trim()};`).join('')}}`;
  frame.srcdoc = draftDocument(promotion, root);
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    // Removed once printing is done or cancelled; a minute is longer than any print dialog needs
    // to read the document.
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.append(frame);
}
