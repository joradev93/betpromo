/**
 * The change log (`promotion_changes`) as the dashboard reads it. The log keeps every raw diff;
 * the alert's significance filter is applied here, on read, so the dashboard and the overnight
 * email never disagree. Counts are changed promotions, not diff items.
 */
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { isSignificant } from '@betpromo/alert/significance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { DiffItem } from '@betpromo/identity';
import type { ClientBase } from 'pg';
import { CHANGES_WINDOW_DAYS } from './config.ts';

export interface ActivityItem {
  readonly id: number;
  readonly domain: string;
  readonly promotionId: string;
  readonly name: string;
  readonly diff: DiffItem;
  readonly recordedAt: string;
  readonly provisional?: { readonly signature: string; readonly score: number };
  readonly decision?: 'confirmed' | 'rejected';
  /** The promotion as last parsed, when the record still holds one: the panel describes it. */
  readonly current?: ParsedPromotion;
}

interface ChangeRow {
  id: string;
  domain: string;
  promotion_id: string;
  name: string;
  diff: DiffItem;
  recorded_at: Date;
  provisional: { signature: string; score: number } | null;
  decision: 'confirmed' | 'rejected' | null;
  current: ParsedPromotion | null;
}

function windowStart(now: Date): Date {
  return new Date(now.getTime() - CHANGES_WINDOW_DAYS * 24 * 3_600_000);
}

/**
 * A change the dashboard shows: a significant one, or a provisional one even when it
 * is quiet. An ambiguous match is shown, never hidden (decision 40), as in the alert email
 * (`buildChangeSet`), so the operator can confirm or reject it.
 */
const isShown = (row: Pick<ChangeRow, 'diff' | 'provisional'>): boolean =>
  row.provisional !== null || isSignificant(row.diff);

/**
 * A shown change that counts as a changed promotion: a quiet provisional one stops counting once
 * the operator rejected the match (it was not the same promotion, so nothing changed). It stays
 * listed in the panel with its answer.
 */
const isCounted = (row: Pick<ChangeRow, 'diff' | 'provisional' | 'decision'>): boolean =>
  isSignificant(row.diff) || (row.provisional !== null && row.decision !== 'rejected');

/**
 * The shown changes (`isShown`) of the given competitors recorded in the last CHANGES_WINDOW_DAYS
 * before `now`, newest first; the panel groups them by promotion and limits the groups. The
 * caller passes the listed competitors that have history (`hasHistory`), so the panel follows the
 * history rule and agrees with Changes 7d. A promotion in `outside` (not in the operator's products,
 * `promotionScope`) is left out (CLAUDE.md rule 8).
 */
export async function loadActivity(
  client: ClientBase,
  competitorIds: readonly string[],
  now: Date,
  outside: ReadonlySet<string> = new Set(),
): Promise<ActivityItem[]> {
  const { rows } = await client.query<ChangeRow>(
    `SELECT c.id, t.domain, c.promotion_id, c.name, c.diff, c.recorded_at, c.provisional,
            c.decision, p.promotion AS current
       FROM promotion_changes c
       JOIN scan_targets t ON t.competitor_id = c.competitor_id
       LEFT JOIN competitor_promotions p
         ON p.id = c.promotion_id AND p.competitor_id = c.competitor_id
      WHERE c.competitor_id = ANY($1::text[]) AND c.recorded_at > $2 AND c.recorded_at <= $3
      ORDER BY c.recorded_at DESC, c.id DESC`,
    [competitorIds, windowStart(now), now],
  );
  return rows
    .filter((row) => isShown(row) && !outside.has(row.promotion_id))
    .map((row) => ({
      id: Number(row.id),
      domain: row.domain,
      promotionId: row.promotion_id,
      name: row.name,
      diff: row.diff,
      recordedAt: row.recorded_at.toISOString(),
      ...(row.provisional === null ? {} : { provisional: row.provisional }),
      ...(row.decision === null ? {} : { decision: row.decision }),
      ...(row.current === null ? {} : { current: row.current }),
    }));
}

/**
 * Distinct promotions of one competitor with a counted change (`isCounted`) in the window: a
 * change the panel shows, less quiet provisional ones whose match was rejected, and less the
 * promotions in `outside` (not in the operator's products), as the panel leaves them out.
 */
export async function changedPromotions(
  client: ClientBase,
  competitorId: string,
  now: Date,
  outside: ReadonlySet<string> = new Set(),
): Promise<number> {
  const { rows } = await client.query<
    Pick<ChangeRow, 'promotion_id' | 'diff' | 'provisional' | 'decision'>
  >(
    `SELECT promotion_id, diff, provisional, decision FROM promotion_changes
      WHERE competitor_id = $1 AND recorded_at > $2 AND recorded_at <= $3`,
    [competitorId, windowStart(now), now],
  );
  return new Set(
    rows
      .filter((row) => isCounted(row) && !outside.has(row.promotion_id))
      .map((r) => r.promotion_id),
  ).size;
}
