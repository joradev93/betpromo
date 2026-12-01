/**
 * The identity engine's inputs and outputs (docs/promotion-identity.md, decisions 38–40).
 * A scan is one competitor's pages read once; the state is everything stored about that
 * competitor between scans.
 */
import type {
  Anchor,
  ListedPromotion,
  ParsedPromotion,
  PromotionRecord,
  RowId,
  Vertical,
} from '@betpromo/domain';

/**
 * What one page stated: a list card (name, link), a promotion read from its own page, or that a
 * promotion's own page held only offers of other products (`count` of them, none kept, CLAUDE.md
 * rule 8). The last is a page-level marker the engine stores with the page and otherwise ignores:
 * the S10f worker leaves that page's list card out, also while the page is unchanged (D11).
 */
export type PageObservation =
  | { readonly kind: 'listed'; readonly listed: ListedPromotion }
  | { readonly kind: 'parsed'; readonly promotion: ParsedPromotion }
  | { readonly kind: 'other_products'; readonly count: number };

export interface ScanPage {
  readonly url: string;
  readonly kind: 'list' | 'item';
  /**
   * Hash of the page's cleaned text (D11, page-hash.ts). The S08 worker stores, for an item page,
   * a key that also covers the active verticals and the parser version (worker parseKey); the
   * engine only compares it for equality.
   */
  readonly text_hash: string;
  /**
   * What the parser read. Omitted when the text hash equals the stored one and the AI call was
   * skipped: the stored observations of that page are used (D11).
   */
  readonly observations?: readonly PageObservation[];
}

export interface Scan {
  readonly competitor_id: string;
  /** ISO timestamp; the only clock the engine reads. */
  readonly scanned_at: string;
  /** Completed successfully across all active verticals. Only a complete scan removes anything. */
  readonly complete: boolean;
  readonly pages: readonly ScanPage[];
}

/** One promotion of a scan, after a list card and its own page were joined (combine.ts). */
export interface Observation {
  readonly name: string;
  readonly anchors: readonly Anchor[];
  /** Absent when the promotion was seen only on a list. */
  readonly promotion?: ParsedPromotion;
  readonly position: number;
}

export interface PageState {
  readonly url: string;
  readonly text_hash: string;
  readonly observations: readonly PageObservation[];
}

export interface CompetitorState {
  readonly competitor_id: string;
  readonly promotions: readonly PromotionRecord[];
  readonly pages: readonly PageState[];
}

export interface ComponentRef {
  readonly row: RowId;
  readonly vertical: Vertical;
}

/**
 * One diff item is one diff (D6). `from` / `to` are omitted when that side does not state the
 * value. raw_text and evidence never produce an item (D6).
 */
export type DiffItem =
  | { readonly kind: 'new'; readonly promotion_id: string; readonly name: string }
  | { readonly kind: 'expired'; readonly promotion_id: string; readonly name: string }
  | {
      readonly kind: 'changed';
      readonly promotion_id: string;
      readonly field: string;
      readonly component?: ComponentRef & { readonly index: number };
      readonly from?: unknown;
      readonly to?: unknown;
    }
  | {
      readonly kind: 'component_added';
      readonly promotion_id: string;
      readonly component: ComponentRef & { readonly index: number };
    }
  | {
      readonly kind: 'component_removed';
      readonly promotion_id: string;
      /** `index` is the removed part's position in the earlier promotion. */
      readonly component: ComponentRef & { readonly index: number };
    };

/** A match the engine is not sure of: reported as "same, changed", provisional (decision 40). */
export interface ProvisionalMatch {
  readonly promotion_id: string;
  readonly signature: string;
  readonly score: number;
}

export interface ScanResult {
  readonly state: CompetitorState;
  readonly diffs: readonly DiffItem[];
  readonly provisional: readonly ProvisionalMatch[];
}
