import type { ParsedPromotion } from './schema.ts';

/**
 * A stored promotion row wrapping one ParsedPromotion (CLAUDE.md "Naming").
 * S04 extends it with identity fields.
 */
export interface PromotionRecord {
  readonly id: string;
  readonly promotion: ParsedPromotion;
  readonly created_at: string;
  readonly updated_at: string;
}
