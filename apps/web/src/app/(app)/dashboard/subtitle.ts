import type { Product } from '@betpromo/domain';

const PRODUCT_WORDS: Readonly<Record<Product, string>> = {
  sports_betting: 'sports',
  casino: 'casino',
  live_casino: 'live casino',
  poker: 'poker',
  bingo: 'bingo',
};

/** "Sports and casino", "Casino, live casino and poker". */
function productsInWords(products: readonly Product[]): string {
  const words = products.map((p) => PRODUCT_WORDS[p]);
  const last = words.pop();
  if (last === undefined) return 'No products set';
  const list = words.length === 0 ? last : `${words.join(', ')} and ${last}`;
  return list.charAt(0).toUpperCase() + list.slice(1);
}

/** The dashboard subtitle (spec stage 09): "Sports and casino · 3 competitors". */
export function dashboardSubtitle(products: readonly Product[], competitors: number): string {
  const noun = competitors === 1 ? 'competitor' : 'competitors';
  return `${productsInWords(products)} · ${String(competitors)} ${noun}`;
}

/** "3 of 3 used": competitors against the workspace's competitor limit. */
export function limitUsage(competitors: number, limit: number): string {
  return `${String(competitors)} of ${String(limit)} used`;
}
