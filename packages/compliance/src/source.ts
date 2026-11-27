/**
 * Whose promotions are checked (docs/decisions.md, "Compliance scope", owner decision
 * 2026-11-27): only the operator's own — their promotions page, the documents they upload and
 * the counter-promotions generated for them. A competitor's promotion is read, parsed, compared
 * and monitored, but never checked: it gets no flag, no pass and no "not assessed" row.
 *
 * The engine does not know whose promotion it is given; this gate is where the caller decides.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import type { CheckInput, ComplianceReport } from './engine.ts';
import { checkPromotion } from './engine.ts';

export type PromotionSource =
  | { readonly kind: 'operator_page' }
  | { readonly kind: 'operator_document' }
  | { readonly kind: 'generated' }
  | { readonly kind: 'competitor'; readonly competitor_id: string };

/** One report per promotion of an own source; `undefined` — no result at all — for a competitor. */
export async function complianceForSource(
  source: PromotionSource,
  promotions: readonly ParsedPromotion[],
  ctx: Omit<CheckInput, 'promotion'>,
): Promise<readonly ComplianceReport[] | undefined> {
  switch (source.kind) {
    case 'competitor':
      return undefined;
    case 'operator_page':
    case 'operator_document':
    case 'generated':
      break;
    default:
      // An allow-list: a kind nobody named is never checked by default.
      throw new Error(
        `unknown promotion source kind: ${String((source as { kind: unknown }).kind)}`,
      );
  }
  const reports: ComplianceReport[] = [];
  for (const promotion of promotions) reports.push(await checkPromotion({ ...ctx, promotion }));
  return reports;
}
