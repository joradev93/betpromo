/**
 * A version for a loaded ruleset: the SHA-256 of its rules and category map. A stored compliance
 * result carries it, so a result made under an older ruleset is known to be stale. Pure: no I/O.
 */
import { createHash } from 'node:crypto';
import type { Ruleset } from './load.ts';

/** JSON with object keys sorted at every depth, so equal data always gives equal text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function rulesetVersion(ruleset: Ruleset): string {
  const rules = [...ruleset.rules].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return createHash('sha256')
    .update(canonical({ rules, categories: ruleset.categories }))
    .digest('hex');
}
