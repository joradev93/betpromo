import type { Product } from '@betpromo/domain';

const LABEL: Readonly<Record<Product, string>> = {
  sports_betting: 'sports betting',
  casino: 'casino',
  live_casino: 'live casino',
  poker: 'poker',
  bingo: 'bingo',
};

/** The live line under the product checkboxes (spec §5.2, step 1). */
export function productsLine(products: readonly Product[]): string {
  if (products.length === 0) return 'Choose at least one product type.';
  const names = products.map((p) => LABEL[p]);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const noun = products.length === 1 ? 'product type' : 'product types';
  return `${products.length} ${noun} selected — ${list} promotions will be read.`;
}
