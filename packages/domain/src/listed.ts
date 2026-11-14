/**
 * A promotion found on a list page or a list endpoint. A list only finds promotions: from a card
 * the system keeps the name (identity, display), its presence (new / removed) and, where the source
 * gives it, the link to the promotion's own page. Logic answers, amounts and terms come only from
 * that own page, as a ParsedPromotion (list-pages design, 2026-11-15).
 */
import { z } from 'zod';
import { fieldSchema } from './field-kinds.ts';

export const listedPromotionSchema = z.strictObject({
  name: fieldSchema('text'),
  /** The promotion's own page. */
  url: fieldSchema('url').exactOptional(),
});

export type ListedPromotion = z.infer<typeof listedPromotionSchema>;

export function parseListed(input: unknown): ListedPromotion {
  return listedPromotionSchema.parse(input);
}
