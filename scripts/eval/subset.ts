/**
 * The active-subset comparison (S03 design 4.6, a finding under D7): the two single-product
 * operators from the taxonomy. Expected promotions are filtered to the profile's verticals plus
 * `multi`; a promotion left with no component is dropped.
 */
import type { ParsedPromotion, Product, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { ZodError } from 'zod';

export const PROFILES = {
  sports: { products: ['sports_betting'], verticals: ['sports', 'virtuals'] },
  casino: { products: ['casino'], verticals: ['casino', 'live_casino'] },
} as const satisfies Record<
  string,
  { products: readonly Product[]; verticals: readonly Vertical[] }
>;

export function filterExpected(
  expected: readonly ParsedPromotion[],
  verticals: readonly Vertical[],
): ParsedPromotion[] {
  const keep = new Set<Vertical>([...verticals, 'multi']);
  const out: ParsedPromotion[] = [];
  for (const p of expected) {
    const components = p.components.filter((c) => keep.has(c.vertical));
    if (components.length === 0) continue;
    const { verticals: _derived, ...input } = p;
    void _derived;
    try {
      out.push(parsePromotion({ ...input, components }));
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      // A choice group can lose a member to the filter; the label then no longer applies.
      const stripped = components.map((c) => {
        const { choice_group: _label, ...rest } = c as typeof c & { choice_group?: string };
        void _label;
        return rest;
      });
      out.push(parsePromotion({ ...input, components: stripped }));
    }
  }
  return out;
}
