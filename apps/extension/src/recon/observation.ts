/**
 * One recorded visit to a competitor's promotions page: what the browser side collects and the
 * pure analysis reads. Every network body is kept with its no-cookie replay (D3).
 */
import type { RequestSpec } from '@betpromo/manifest';

export interface Fetched {
  readonly status: number;
  readonly body: string;
}

export interface NetworkEntry {
  readonly request: RequestSpec;
  readonly status: number;
  readonly mime: string;
  readonly body: string;
  /** The same request repeated with no cookies (D3); absent when it was not repeated. */
  readonly replay?: Fetched;
}

/** The attribute that carries a card's link: cards are often buttons with `data-href`. */
export const LINK_ATTRIBUTES = ['href', 'data-href', 'data-url'] as const;
export type LinkAttribute = (typeof LINK_ATTRIBUTES)[number];

export interface DomLink {
  /** Absolute. */
  readonly href: string;
  readonly attr: LinkAttribute;
  readonly text: string;
  /** Stable tokens of the link's ancestors, nearest first (see dom.ts). */
  readonly chain: readonly string[];
}

/** A promotion's own page, opened during reconnaissance to learn how items are read. */
export interface ItemVisit {
  readonly url: string;
  /** The page re-fetched with no cookies. */
  readonly raw: Fetched;
  /** The longest lines of the rendered text, as the user would read them. */
  readonly text_lines: readonly string[];
  readonly network: readonly NetworkEntry[];
}

export interface Observation {
  readonly start_url: string;
  readonly final_url: string;
  /** The start page re-fetched with no cookies. */
  readonly raw: Fetched;
  /** The page as the browser built it (outerHTML), for a list only a browser can read. */
  readonly rendered?: string;
  readonly dom_links: readonly DomLink[];
  readonly tabs: readonly { readonly label: string; readonly href?: string }[];
  readonly network: readonly NetworkEntry[];
  /** Cards without a link, clicked one by one (D4), and the URL each one opened. */
  readonly opened: readonly { readonly from_card: number; readonly url: string }[];
  readonly item_visits: readonly ItemVisit[];
  readonly signals: {
    readonly login_form: boolean;
    readonly load_more: boolean;
    readonly modal: boolean;
    readonly drawer: boolean;
  };
}
