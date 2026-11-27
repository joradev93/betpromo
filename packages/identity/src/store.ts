/**
 * Postgres storage of one competitor's identity state (db/migrations/0002_identity.sql).
 * saveState replaces the competitor's rows in one transaction, so a removed promotion is gone
 * (decision 39: no zombie records). Timestamps are ISO strings with milliseconds, in UTC.
 */
import type { Anchor, ParsedPromotion, PromotionRecord, PromotionStatus } from '@betpromo/domain';
import type { ClientBase } from 'pg';
import type { CompetitorState, PageObservation, PageState } from './types.ts';

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

interface PromotionRow {
  id: string;
  competitor_id: string;
  status: PromotionStatus;
  first_seen: string;
  last_seen: string;
  name: string;
  position: number;
  anchors: Anchor[];
  known_fingerprints: string[];
  known_names: string[];
  rejected_matches: string[];
  promotion: ParsedPromotion | null;
  provisional: PromotionRecord['provisional'] | null;
}

interface PageRow {
  url: string;
  text_hash: string;
  observations: PageObservation[];
}

export async function loadState(
  client: ClientBase,
  competitorId: string,
): Promise<CompetitorState> {
  const promotions = await client.query<PromotionRow>(
    `SELECT id, competitor_id, status,
            to_char(first_seen AT TIME ZONE 'UTC', ${ISO}) AS first_seen,
            to_char(last_seen AT TIME ZONE 'UTC', ${ISO}) AS last_seen,
            name, position, anchors, known_fingerprints, known_names, rejected_matches, promotion,
            provisional
       FROM competitor_promotions
      WHERE competitor_id = $1
      ORDER BY position, id COLLATE "C"`,
    [competitorId],
  );
  const pages = await client.query<PageRow>(
    `SELECT url, text_hash, observations FROM competitor_pages
      WHERE competitor_id = $1 ORDER BY position`,
    [competitorId],
  );
  return {
    competitor_id: competitorId,
    promotions: promotions.rows.map(toRecord),
    pages: pages.rows.map((p): PageState => ({ ...p })),
  };
}

/** NULL columns become absent fields: a record never carries null. */
function toRecord(row: PromotionRow): PromotionRecord {
  const { promotion, provisional, ...rest } = row;
  return {
    ...rest,
    ...(promotion === null ? {} : { promotion }),
    ...(provisional === null || provisional === undefined ? {} : { provisional }),
  };
}

/**
 * Runs `work` in one transaction: COMMIT when it succeeds, ROLLBACK when it throws. The error
 * thrown is the one that broke the work, also when the ROLLBACK fails too (a lost connection).
 */
export async function inTransaction<T>(client: ClientBase, work: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  let result: T;
  try {
    result = await work();
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
  await client.query('COMMIT');
  return result;
}

/** Saves a competitor's state in its own transaction. */
export async function saveState(client: ClientBase, state: CompetitorState): Promise<void> {
  await inTransaction(client, () => writeState(client, state));
}

/**
 * The writes of saveState without a transaction: the caller owns it, so the state can be saved
 * together with other rows (the S08 worker saves a scan's state, health and record as one).
 */
export async function writeState(client: ClientBase, state: CompetitorState): Promise<void> {
  const id = state.competitor_id;
  await client.query('DELETE FROM competitor_promotions WHERE competitor_id = $1', [id]);
  await client.query('DELETE FROM competitor_pages WHERE competitor_id = $1', [id]);
  for (const r of state.promotions) {
    await client.query(
      `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
         position, anchors, known_fingerprints, known_names, rejected_matches, promotion,
         provisional)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb,
         $13::jsonb)`,
      [
        r.id,
        r.competitor_id,
        r.status,
        r.first_seen,
        r.last_seen,
        r.name,
        r.position,
        JSON.stringify(r.anchors),
        JSON.stringify(r.known_fingerprints),
        JSON.stringify(r.known_names),
        JSON.stringify(r.rejected_matches),
        r.promotion === undefined ? null : JSON.stringify(r.promotion),
        r.provisional === undefined ? null : JSON.stringify(r.provisional),
      ],
    );
  }
  for (const [position, p] of state.pages.entries()) {
    await client.query(
      `INSERT INTO competitor_pages (competitor_id, url, position, text_hash, observations)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [id, p.url, position, p.text_hash, JSON.stringify(p.observations)],
    );
  }
}
