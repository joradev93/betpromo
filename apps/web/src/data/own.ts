/**
 * The operator's own promotions (`own_promotions`). Relative imports only in this folder:
 * scripts/compliance/recheck.ts loads compliance-store.ts, which imports this file.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { ClientBase } from 'pg';

export interface OwnPromotion {
  readonly id: string;
  readonly source: 'website' | 'document';
  readonly sourceRef: string;
  readonly promotion: ParsedPromotion;
}

/**
 * A stored `ParsedPromotion` back to a validated one. `verticals` is derived, never stated: drop
 * the stored copy and let parsePromotion derive it again.
 */
export function parseStoredPromotion(stored: unknown): ParsedPromotion {
  if (typeof stored !== 'object' || stored === null)
    throw new Error('stored promotion is not an object');
  const stated: Record<string, unknown> = { ...(stored as Record<string, unknown>) };
  delete stated['verticals'];
  return parsePromotion(stated);
}

export async function loadOwnPromotions(client: ClientBase): Promise<OwnPromotion[]> {
  const { rows } = await client.query<{
    id: string;
    source: 'website' | 'document';
    source_ref: string;
    promotion: unknown;
  }>(`SELECT id, source, source_ref, promotion FROM own_promotions ORDER BY id COLLATE "C"`);
  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    sourceRef: row.source_ref,
    promotion: parseStoredPromotion(row.promotion),
  }));
}
