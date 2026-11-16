import type { ParsedPromotion } from './schema.ts';

/** An operator-assigned identifier of one promotion (docs/promotion-identity.md, tier 1). */
export type AnchorKind = 'terms_url' | 'page_url' | 'promo_code';

export interface Anchor {
  readonly kind: AnchorKind;
  readonly value: string;
}

/** `pending_removal`: absent from one complete scan; a second absence removes it (decision 39). */
export type PromotionStatus = 'active' | 'pending_removal';

/**
 * A stored competitor promotion (CLAUDE.md "Naming"; docs/promotion-identity.md "What to store").
 * The id is assigned once, on first sight, and carried forward; it is never recomputed.
 */
export interface PromotionRecord {
  readonly id: string;
  readonly competitor_id: string;
  /** ISO timestamps, taken from the scans that saw it. */
  readonly first_seen: string;
  readonly last_seen: string;
  readonly status: PromotionStatus;
  /** Every anchor ever seen for it (the spec's `anchor`; one promotion can have several). */
  readonly anchors: readonly Anchor[];
  /** Every tier-2 signature it has ever matched under. */
  readonly known_fingerprints: readonly string[];
  /** Every name it has ever had, verbatim. */
  readonly known_names: readonly string[];
  /** Observation signatures confirmed NOT to be this promotion (anti-anchors, decision 40). */
  readonly rejected_matches: readonly string[];
  readonly name: string;
  /** Absent while the promotion has been seen only on a list (a list only finds promotions). */
  readonly promotion?: ParsedPromotion;
  /** Its order in the last scan that saw it. */
  readonly position: number;
  /**
   * An unanswered provisional match (decision 40): the observation's signature and the record as
   * it was before the match, so a rejection can undo it.
   */
  readonly provisional?: {
    readonly signature: string;
    readonly previous: Omit<PromotionRecord, 'provisional'>;
  };
}
