import type { Product } from '@betpromo/domain';
import { PRODUCT_LABEL } from '../../(onboarding)/onboarding/copy.ts';

export { PRODUCT_LABEL };

export const SETTINGS_TITLE = 'Settings';
export const SETTINGS_SUB = 'What your site offers and the competitors you monitor.';

// Products (spec stage 02, decision 24)
export const PRODUCTS_TITLE = 'Products';
export const PRODUCTS_SUB =
  'Only these product types are read, compared and checked. When you add one, your competitors need a new scan for it.';
export const SAVE = 'Save';
export const SAVING = 'Saving…';
export const SAVED = 'Saved.';
export const PRODUCTS_REQUIRED = 'Choose at least one product type.';
export const PRODUCTS_FAILED = 'The products could not be saved. Try again.';

// Competitors
export const COMPETITORS_TITLE = 'Competitors';
export const COMPETITORS_SUB =
  'The competitor promotion pages you monitor. A new one is learned and read on the next scan.';
export const NO_COMPETITORS = 'No competitors yet.';
export const ADD_COMPETITOR = 'Add competitor';
export const ADD_DIALOG_TITLE = 'Add a competitor';
export const addDialogSub = (count: number, limit: number): string =>
  `Paste the competitor's promotions page. ${String(count)} of ${String(limit)} used.`;
export const usedLine = (count: number, limit: number): string =>
  `${String(count)} of ${String(limit)} used`;
export const COMPETITOR_URL_LABEL = 'Competitor promotions page';
export const URL_PLACEHOLDER = 'https://…';
export const ADD = 'Add';
export const ADDING = 'Adding…';
export const CANCEL = 'Cancel';
export const LIMIT_REACHED = 'The competitor limit is reached.';
export const DUPLICATE_COMPETITOR = 'This competitor is already in the list.';
export const OWN_WEBSITE = 'This is your own website.';
export const ADD_FAILED = 'The competitor could not be added. Try again.';

export const SIGNED_OUT = 'You are signed out. Sign in again.';
export const NO_PROJECT = 'There is no project yet.';

// The re-scan banner (spec stage 02): it names the products that were added.
const names = (products: readonly Product[]): string => {
  const labels = products.map((p) => PRODUCT_LABEL[p]);
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1] ?? ''}`;
};
export const rescanLine = (products: readonly Product[]): string =>
  `You added ${names(products)}. Your competitors haven't been read for ${names(products).toLowerCase()} promotions yet — comparisons will be incomplete until they are.`;
export const RESCAN_ALL = 'Re-scan all';

/** The same warning inline on /compare, above the table of a vertical of an added product. */
export const rescanTableLine = (product: Product): string =>
  `Your competitors haven't been read for ${PRODUCT_LABEL[product].toLowerCase()} promotions yet — this comparison is incomplete until they are.`;
