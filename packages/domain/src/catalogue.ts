/**
 * The catalogue: verticals and products (decisions 2, 16, 18). The 43 named types of decision 15
 * were retired by gate G10: components are classified by logic answers (logic.ts, rows.ts).
 */

/**
 * Where a component applies (decision 16). The six taxonomy verticals plus `multi`
 * for a component that applies to more than one product and does not say which
 * (decisions.md worked example; ratified 2026-11-13, S01 Q1).
 */
export const VERTICALS = [
  'sports',
  'casino',
  'live_casino',
  'poker',
  'bingo',
  'virtuals',
  'multi',
] as const;
export type Vertical = (typeof VERTICALS)[number];

/** The operator's product mix (decision 2). */
export const PRODUCTS = ['sports_betting', 'casino', 'live_casino', 'poker', 'bingo'] as const;
export type Product = (typeof PRODUCTS)[number];

/**
 * The products the MVP enables (owner decision 2026-11-27, docs/decisions.md "MVP product scope").
 * The only place that names them: everything scoped to the MVP reads this list. The other products
 * stay in the domain model so they can return without a migration.
 */
export const MVP_PRODUCTS = ['casino', 'live_casino'] as const satisfies readonly Product[];

/** Which verticals each product switches on (decision 18 under gate G10). */
const VERTICALS_BY_PRODUCT: Readonly<Record<Product, readonly Vertical[]>> = {
  sports_betting: ['sports', 'virtuals'],
  casino: ['casino'],
  live_casino: ['live_casino'],
  poker: ['poker'],
  bingo: ['bingo'],
};

/**
 * The verticals read, parsed and compared for this product mix (decision 18), in VERTICALS
 * order. `multi` (a component for several products that does not say which) is always kept.
 */
export function activeVerticals(products: readonly Product[]): ReadonlySet<Vertical> {
  if (products.length === 0) {
    throw new Error('activeVerticals needs at least one product.');
  }
  const on = new Set<Vertical>(['multi']);
  for (const p of products) for (const v of VERTICALS_BY_PRODUCT[p]) on.add(v);
  return new Set(VERTICALS.filter((v) => on.has(v)));
}
