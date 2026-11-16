/**
 * One scan's pages → one observation per promotion. A list only finds promotions; a promotion's
 * own page gives its components. A card and its own page are the same promotion: joined by the
 * card's link when it equals the page URL, else by the normalised name (owner decision D4).
 */
import type { Anchor, ParsedPromotion } from '@betpromo/domain';
import { normaliseUrl, promoCodes } from './anchors.ts';
import { normaliseName } from './normalise.ts';
import type { Observation, PageObservation } from './types.ts';

export interface ResolvedPage {
  readonly url: string;
  readonly kind: 'list' | 'item';
  readonly observations: readonly PageObservation[];
}

interface Draft {
  name: string;
  anchors: Anchor[];
  promotion?: ParsedPromotion;
  position: number;
  absorbed: boolean;
}

export function combinePages(pages: readonly ResolvedPage[]): Observation[] {
  const cards: Draft[] = [];
  for (const page of pages) {
    for (const o of page.observations) {
      if (o.kind !== 'listed') continue;
      const anchors: Anchor[] =
        o.listed.url === undefined ? [] : [{ kind: 'page_url', value: normaliseUrl(o.listed.url) }];
      cards.push({ name: o.listed.name, anchors, position: cards.length, absorbed: false });
    }
  }
  const items: Draft[] = [];
  for (const page of pages) {
    const parsed = page.observations.flatMap((o) => (o.kind === 'parsed' ? [o.promotion] : []));
    const pageAnchor: Anchor | undefined =
      parsed.length === 1 ? { kind: 'page_url', value: normaliseUrl(page.url) } : undefined;
    for (const promotion of parsed) {
      const anchors = ownAnchors(promotion);
      if (pageAnchor !== undefined) anchors.push(pageAnchor);
      const card =
        (pageAnchor === undefined
          ? undefined
          : cards.find((c) => !c.absorbed && c.anchors.some((a) => sameAnchor(a, pageAnchor)))) ??
        cards.find((c) => !c.absorbed && normaliseName(c.name) === normaliseName(promotion.name));
      if (card !== undefined) {
        card.absorbed = true;
        items.push({
          name: promotion.name,
          anchors: [...anchors, ...card.anchors],
          promotion,
          position: card.position,
          absorbed: false,
        });
      } else {
        items.push({
          name: promotion.name,
          anchors,
          promotion,
          position: cards.length + items.length,
          absorbed: false,
        });
      }
    }
  }
  const drafts = [...cards.filter((c) => !c.absorbed), ...items];
  const shared = sharedAnchorKeys(drafts.map((d) => uniqueAnchors(d.anchors)));
  return drafts
    .sort((a, b) => a.position - b.position)
    .map((d) => ({
      name: d.name,
      anchors: uniqueAnchors(d.anchors).filter((a) => !shared.has(anchorKey(a))),
      ...(d.promotion === undefined ? {} : { promotion: d.promotion }),
      position: d.position,
    }));
}

function ownAnchors(promotion: ParsedPromotion): Anchor[] {
  const anchors: Anchor[] = promoCodes(promotion.raw_text).map((value) => ({
    kind: 'promo_code',
    value,
  }));
  if (promotion.terms_url !== undefined) {
    anchors.push({ kind: 'terms_url', value: normaliseUrl(promotion.terms_url) });
  }
  return anchors;
}

export const sameAnchor = (a: Anchor, b: Anchor): boolean =>
  a.kind === b.kind && a.value === b.value;

export const anchorKey = (a: Anchor): string => `${a.kind} ${a.value}`;

/**
 * Anchor keys held by two or more owners. An anchor names one promotion only when it is unique: a
 * generic terms page shared by every offer would otherwise pair promotions by page order and mix
 * their records for good (final review, 2026-11-16).
 */
export function sharedAnchorKeys(owners: readonly (readonly Anchor[])[]): Set<string> {
  const counts = new Map<string, number>();
  for (const anchors of owners) {
    for (const key of new Set(anchors.map(anchorKey))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, n]) => n > 1).map(([key]) => key));
}

/** Unique, sorted by kind then value: the same set always has the same order. */
export function uniqueAnchors(anchors: readonly Anchor[]): Anchor[] {
  const byKey = new Map(anchors.map((a) => [anchorKey(a), a]));
  return [...byKey.keys()].sort().map((k) => byKey.get(k) as Anchor);
}
