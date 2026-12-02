/**
 * The operator's other promotions, as the chat model can look them up (S10g spec §3a, decision
 * C11): those read from the operator's own website or documents, and the other generated
 * promotions. The list gives a short summary of each; the full promotion, `raw_text` included,
 * comes one at a time on request. Only the active verticals are shown (CLAUDE.md rule 8). Nothing
 * here writes anything.
 */
import type { Component, ParsedPromotion, Vertical } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';

export type LibrarySource = 'own_website' | 'own_document' | 'generated';

/** Which promotions the list tool asks for. */
export type LibraryFilter = 'all' | 'own' | 'generated';

/** One of the operator's other promotions. */
export interface LibraryPromotion {
  /** How the model names it: `own:<id>` or `generated:<id>`. */
  readonly ref: string;
  readonly source: LibrarySource;
  /** The page or document an own promotion was read from. */
  readonly where?: string;
  /**
   * Where the operator can open it: the page a scan read an own website promotion from, or the
   * line page of a generated one (`/compare/<vertical>/<row>/<form>?tab=draft`). Absent when none is known (a document).
   */
  readonly link?: string;
  readonly promotion: ParsedPromotion;
}

/**
 * Where the loop reads the operator's other promotions from. Read at most once a turn, and only
 * when the model asks; the promotions are already limited to the active verticals.
 */
export interface PromotionLibrary {
  load(): Promise<readonly LibraryPromotion[]>;
}

/** At most this many summaries in one list result. */
export const LIST_LIMIT = 60;

export interface ComponentSummary {
  readonly vertical: Vertical;
  /** The comparison line, in words. */
  readonly line: string;
  readonly reward_form?: string;
  /** The values the component states; a value it does not state is absent. */
  readonly values: Readonly<Record<string, unknown>>;
}

export interface PromotionSummary {
  readonly ref: string;
  readonly source: LibrarySource;
  readonly where?: string;
  readonly link?: string;
  readonly name: string;
  /** The promotion-level values it states (currency, minimum deposit, dates…). */
  readonly terms: Readonly<Record<string, unknown>>;
  readonly components: readonly ComponentSummary[];
}

/**
 * The promotion with only the components in `verticals` (a multi-product component stays), or
 * undefined when none is left. `raw_text` stays whole: it is the evidence of every value.
 */
export function inActiveVerticals(
  promotion: ParsedPromotion,
  verticals: readonly Vertical[],
): ParsedPromotion | undefined {
  const components = promotion.components.filter(
    (c) => c.vertical === 'multi' || verticals.includes(c.vertical),
  );
  if (components.length === 0) return undefined;
  return {
    ...promotion,
    components,
    verticals: promotion.verticals.filter((v) => components.some((c) => c.vertical === v)),
  };
}

const NOT_VALUES = new Set(['vertical', 'logic', 'levels']);
const NOT_TERMS = new Set(['name', 'raw_text', 'components', 'verticals']);

function componentSummary(component: Component): ComponentSummary {
  const values = Object.fromEntries(
    Object.entries(component).filter(([key]) => !NOT_VALUES.has(key)),
  );
  const form = component.logic.reward_form?.value;
  return {
    vertical: component.vertical,
    line: ROW_NAMES[rowOf(component.logic)],
    ...(form === undefined ? {} : { reward_form: form }),
    values,
  };
}

/** The short form the list shows: no `raw_text`, nothing that is not stated. */
export function summarise(entry: LibraryPromotion): PromotionSummary {
  const { promotion } = entry;
  return {
    ref: entry.ref,
    source: entry.source,
    ...(entry.where === undefined ? {} : { where: entry.where }),
    ...(entry.link === undefined ? {} : { link: entry.link }),
    name: promotion.name,
    terms: Object.fromEntries(Object.entries(promotion).filter(([key]) => !NOT_TERMS.has(key))),
    components: promotion.components.map(componentSummary),
  };
}

/** Compact JSON with `<` escaped, so promotion text can never write a tag. */
const json = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c');

const matches = (entry: LibraryPromotion, filter: LibraryFilter): boolean =>
  filter === 'all' || (filter === 'generated') === (entry.source === 'generated');

/** What `list_promotions` returns to the model. */
export function listText(entries: readonly LibraryPromotion[], filter: LibraryFilter): string {
  const chosen = entries.filter((e) => matches(e, filter));
  if (chosen.length === 0) return 'The operator has no other promotions of this kind.';
  const shown = chosen.slice(0, LIST_LIMIT);
  return json({
    promotions: shown.map(summarise),
    ...(chosen.length > shown.length ? { not_shown: chosen.length - shown.length } : {}),
  });
}

/** What `get_promotion` returns to the model; undefined for an unknown ref. */
export function promotionText(
  entries: readonly LibraryPromotion[],
  ref: string,
): string | undefined {
  const entry = entries.find((e) => e.ref === ref);
  if (entry === undefined) return undefined;
  return json({
    ref: entry.ref,
    source: entry.source,
    ...(entry.where === undefined ? {} : { where: entry.where }),
    ...(entry.link === undefined ? {} : { link: entry.link }),
    promotion: entry.promotion,
  });
}
