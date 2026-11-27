/**
 * The measurement scope (owner decision 2026-11-27, docs/decisions.md "MVP product scope"): only
 * components in the active verticals are scored. Like the gate (decision 18), a promotion keeps its
 * in-scope components and is left out when none is in scope. What is left out is counted and
 * reported, never hidden.
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { deriveVerticals } from '@betpromo/domain';

export function inScope(
  promotions: readonly ParsedPromotion[],
  verticals: ReadonlySet<Vertical>,
): { kept: ParsedPromotion[]; out: Vertical[] } {
  const kept: ParsedPromotion[] = [];
  const out: Vertical[] = [];
  for (const p of promotions) {
    const components = p.components.filter((c) => verticals.has(c.vertical));
    for (const c of p.components) if (!verticals.has(c.vertical)) out.push(c.vertical);
    if (components.length === 0) continue;
    kept.push({ ...p, components, verticals: deriveVerticals(components) });
  }
  return { kept, out };
}
