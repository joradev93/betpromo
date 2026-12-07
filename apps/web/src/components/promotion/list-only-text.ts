import type { ListOnlyReason } from '@/data/competitors.ts';

/**
 * What a promotion without a parsed detail says instead of it (`ListOnlyReason`): the competitor
 * page's row and the dashboard's activity use the same words.
 */
export const LIST_ONLY_TEXT: Readonly<Record<ListOnlyReason, string>> = {
  other_product: 'Not in your products',
  nothing_found: 'No promotion found on its page',
  not_read: 'Own page not read yet',
};
