/**
 * A promotion found on a list page or a list endpoint. A list only finds promotions: from a card
 * the system keeps the name (identity, display), its presence (new / removed) and, where the source
 * gives it, the link to the promotion's own page. Logic answers, amounts and terms come only from
 * that own page, as a ParsedPromotion (list-pages design, 2026-11-15).
 */
import { z } from 'zod';
import { VERTICALS } from './catalogue.ts';
import { fieldSchema } from './field-kinds.ts';

export const listedPromotionSchema = z.strictObject({
  name: fieldSchema('text'),
  /** The promotion's own page. */
  url: fieldSchema('url').exactOptional(),
  /**
   * The product the list files the card under (its tab or category label), only when the list
   * names one. Never `multi`: a list that does not say is left out. A card of a product the
   * operator does not run is not read (decision 18); this is what says why.
   */
  vertical: z.enum(VERTICALS).exclude(['multi']).exactOptional(),
});

export type ListedPromotion = z.infer<typeof listedPromotionSchema>;

export function parseListed(input: unknown): ListedPromotion {
  return listedPromotionSchema.parse(input);
}
