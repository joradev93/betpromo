/**
 * Scope of a stored manifest (owner decision D15, 2026-11-16, review I4). A manifest is shared per
 * domain (decision 6) but reconnaissance reads only the operator's verticals (decision 18, D7).
 * So the manifest records its scope, and it is "ready to scan" for another operator only when
 * no tab of that operator's verticals was skipped.
 */
import type { SiteManifest, Vertical } from './schema.ts';

export function covers(m: Pick<SiteManifest, 'skipped'>, active: ReadonlySet<Vertical>): boolean {
  return !m.skipped.some((s) => s.reason === 'inactive_vertical' && active.has(s.vertical));
}

/** The verticals of the stored manifest that a new one would drop; empty when it may replace it. */
export function widensScope(stored: SiteManifest | undefined, next: SiteManifest): Vertical[] {
  if (stored === undefined) return [];
  const now = new Set(next.scope);
  return stored.scope.filter((v) => !now.has(v));
}
